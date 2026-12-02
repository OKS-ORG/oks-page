// The timer that keeps the site's scheduled work going while the server runs: it publishes entries whose time has come
// (spec 03, EC-39) and empties the trash after 30 days. It starts once, from instrumentation. Every tick asks the
// database, so a server that was off at the time simply catches up when it starts, and two servers on one database
// do not publish an entry twice (the update itself decides who gets it).
import { siteAddressNow } from "./site-address";
import { capabilitiesOf } from "@oks-page/auth";
import {
  alertAdministrators,
  loadGeneralSettings,
  publishDue,
  purgeEditingNotices,
  purgeTrash,
  queueEmail,
  recordHeartbeat,
  runDailyBackup,
  loadUpdateState,
  notifyCoreWarnings,
  runKeeping,
  runUpdateCheck,
  runUrgentCheck,
  sendBackupFailedEmails,
  updateCheckDue,
  urgentCheckDue,
  runDailyDomainCheck,
  type MayPublish,
} from "@oks-page/core";
import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { backupContext, backupDir } from "./backup-context";
import { getRunner, getSiteId } from "./db";
import { expireTags } from "./expire-tags";
import { kickEmailJobs, runEmailJobs, siteSecrets } from "./mail";
import { purgePendingFiles } from "./plugin-files";
import { purgePrivacyRequests, sendPrivacyReminders } from "./privacy-visitor";
import { runPluginJobs } from "./plugin-jobs";
import { pluginHost } from "./plugin-runtime";
import { coreVersion, updateUrl, urgentUpdateUrl, userAgent } from "./updates-context";
import { isStopping, track } from "./stopping";

const SECOND = 1000;
const PURGE_EVERY = 60 * 60 * SECOND;
/** How often what is past its keeping time is deleted: once a day, or OKS_KEEPING_SECONDS when it is set. */
const keepingEvery = (): number =>
  Math.max(1, Number(process.env["OKS_KEEPING_SECONDS"]) || 24 * 60 * 60) * SECOND;

const mayPublish: MayPublish = async ({ siteId, userId, type, authorId }) => {
  const caps = await capabilitiesOf(getRunner(), siteId, userId);
  return (
    caps.can("content.publish_any", type) ||
    (caps.can("content.publish_own", type) && authorId === userId)
  );
};

/** The timer looks whether the daily backup is due every 5 minutes (OKS_BACKUP_LOOK_SECONDS changes it, for tests). */
let lastBackupLook = 0;
let backingUp = false;

/**
 * Every few minutes: is today's backup due? (Every day at 03:00 in the site's time zone; a server that was off then makes it when it
 * starts.) OKS_BACKUP_DAILY=off switches the timer off for the whole server; OKS_BACKUP_HOUR changes the hour (for tests).
 */
async function backupUpkeep(now: () => number): Promise<void> {
  if (process.env["OKS_BACKUP_DAILY"] === "off" || backingUp) return;
  if (
    now() - lastBackupLook < (Number(process.env["OKS_BACKUP_LOOK_SECONDS"]) || 300) * SECOND &&
    lastBackupLook !== 0
  )
    return;
  lastBackupLook = now();
  backingUp = true;
  try {
    const runner = getRunner();
    const siteId = await getSiteId();
    const general = await loadGeneralSettings(runner, siteId);
    const hour = Number(process.env["OKS_BACKUP_HOUR"]);
    await runDailyBackup(runner, backupContext(), siteId, {
      zone: general.timeZone,
      ...(Number.isInteger(hour) && hour >= 0 && hour <= 23 ? { hour } : {}),
      now,
      notify: async (reason) => {
        const sent = await sendBackupFailedEmails(runner, siteId, siteSecrets(), {
          reason,
          siteName: general.siteName,
          link: `${siteAddressNow() ?? ""}/admin/tools/backups`,
        });
        if (sent > 0) kickEmailJobs();
      },
    });
  } catch (error) {
    // A site that is not set up yet has nothing to back up.
    if (!(error instanceof Error && /has no site yet/.test(error.message)))
      console.error("[oks] The daily backup could not run:", error);
  } finally {
    backingUp = false;
  }
}

/**
 * Once a day (spec 14, section 4): the site looks at the list of updates; every hour at the small urgent list. The timer asks every
 * 10 minutes whether a look is due. After that, the people who manage the settings are emailed about a new high or critical
 * warning for the core (once for each).
 */
let lastUpdateLook = 0;
let lookingForUpdates = false;
async function updateUpkeep(now: () => number): Promise<void> {
  const url = updateUrl();
  const urgent = urgentUpdateUrl();
  if ((!url && !urgent) || lookingForUpdates || now() - lastUpdateLook < 10 * 60 * SECOND) return;
  lastUpdateLook = now();
  lookingForUpdates = true;
  try {
    const runner = getRunner();
    const siteId = await getSiteId();
    const state = await loadUpdateState(runner, siteId);
    if (url && updateCheckDue(state, now()))
      await runUpdateCheck(runner, siteId, { url, now, userAgent: userAgent() });
    if (urgent && urgentCheckDue(state, now()))
      await runUrgentCheck(runner, siteId, { url: urgent, now, userAgent: userAgent() });
    const general = await loadGeneralSettings(runner, siteId);
    const sent = await notifyCoreWarnings(
      runner,
      siteId,
      siteSecrets(),
      {
        core: coreVersion(),
        siteName: general.siteName,
        link: `${siteAddressNow() ?? ""}/admin/tools/updates`,
      },
      now,
    );
    if (sent > 0) kickEmailJobs();
  } catch (error) {
    // A site that is not set up yet has nothing to check.
    if (!(error instanceof Error && /has no site yet/.test(error.message)))
      console.error("[oks] The update check could not run:", error);
  } finally {
    lookingForUpdates = false;
  }
}

let lastPurge = 0;
let lastKeeping = 0;
let lastEmailUpkeep = 0;

/**
 * Once an hour: the daily look-up of each site's sender domain (spec 13, section 8), and an email to the
 * administrators when emails keep failing (at most once a day, section 7).
 */
async function emailUpkeep(now: () => number): Promise<void> {
  if (now() - lastEmailUpkeep < PURGE_EVERY) return;
  lastEmailUpkeep = now();
  const runner = getRunner();
  for (const site of await runner.all(`select "id" from "sites"`)) {
    const siteId = String(site["id"]);
    await runDailyDomainCheck(runner, siteId, { now });
    const name = (await loadGeneralSettings(runner, siteId)).siteName;
    const sent = await alertAdministrators(
      runner,
      siteId,
      async (to, subject, text) =>
        (
          await queueEmail(runner, siteId, siteSecrets(), {
            key: "email-trouble",
            to,
            subject: `${subject}: ${name}`,
            text: `${text}\n\n${name}`,
          })
        ).queued,
      now,
    );
    if (sent.length > 0) kickEmailJobs();
  }
}

/** One round: publish what is due, refresh its pages, and now and then empty the old trash. */
export async function runScheduledWork(now: () => number = Date.now): Promise<void> {
  // Site health reads this note to tell whether the job runner is alive (a site that is not set up yet has nothing to note).
  await getSiteId()
    .then((siteId) => recordHeartbeat(getRunner(), siteId, now()))
    .catch(() => undefined);
  // Queued emails and their retries (spec 13, section 7); it never stops the rest of the round.
  await runEmailJobs().catch((error: unknown) =>
    console.error("[oks] The email queue could not run:", error),
  );
  await emailUpkeep(now).catch((error: unknown) =>
    console.error("[oks] The email checks could not run:", error),
  );
  // The daily backup. It runs apart from the rest of this round, so a long backup never holds the round up. A stop waits
  // for it (stopping.ts).
  void track(backupUpkeep(now));
  void track(updateUpkeep(now));
  const result = await publishDue(getRunner(), mayPublish, now);
  for (const entry of [...result.published, ...result.blocked, ...result.held])
    await expireTags(entry.siteId, entry.id, entry.slug);
  if (now() - lastPurge >= PURGE_EVERY) {
    lastPurge = now();
    await purgeEditingNotices(getRunner(), now);
    const gone = await purgeTrash(getRunner(), now);
    if (gone > 0)
      console.log(`[oks] Deleted ${gone} item(s) that had been in the trash for 30 days.`);
  }
  // Once a day: what is past its keeping time (spec 18, section 6) is deleted, with the times each site chose.
  if (now() - lastKeeping >= keepingEvery()) {
    lastKeeping = now();
    await runKeeping(getRunner(), now).catch((error: unknown) =>
      console.error("[oks] The keeping times could not be applied:", error),
    );
    // The administrators are reminded of privacy requests that are nearly due or overdue.
    await sendPrivacyReminders(getRunner(), {
      origin: siteAddressNow() ?? undefined,
      now,
      queue: async (siteId, to, subject, text) => {
        const queued = await queueEmail(getRunner(), siteId, siteSecrets(), {
          key: "privacy-request-reminder",
          to,
          subject,
          text,
        });
        if (queued.queued) kickEmailJobs();
        return queued.queued;
      },
    }).catch((error: unknown) =>
      console.error("[oks] The privacy request reminders could not be sent:", error),
    );
  }
  // Privacy requests whose link ran out are forgotten, and answered ones after a year.
  await purgePrivacyRequests(getRunner(), now).catch((error: unknown) =>
    console.error("[oks] Old privacy requests could not be cleaned up:", error),
  );
  // Files that visitors sent and no plugin attached to anything are deleted after an hour.
  await purgePendingFiles(getRunner(), now).catch((error: unknown) =>
    console.error("[oks] Old files could not be cleaned up:", error),
  );
  // The tasks plugins run by themselves (spec 04, section 9). Last, because a job may take up to 30 seconds. The
  // sandbox starts only when a job is due.
  try {
    await runPluginJobs({
      runner: getRunner(),
      siteId: await getSiteId(),
      runJob: async (plugin, name, at) => (await pluginHost()).runJob(plugin, name, { at }),
      now,
    });
  } catch (error) {
    // A site that is not set up yet has no plugins and nothing to say.
    if (!(error instanceof Error && /has no site yet/.test(error.message)))
      console.error("[oks] The plugin jobs could not run:", error);
  }
}

/**
 * A backup cut off by a hard stop leaves a half-written "<name>.part" file (the whole file is renamed only when it is done).
 * Ones older than six hours are removed at start; a newer one may belong to another server process still writing it.
 */
export async function removeLeftoverBackupParts(now: () => number = Date.now): Promise<number> {
  const dir = backupDir();
  let removed = 0;
  try {
    for (const name of await readdir(dir)) {
      if (!name.endsWith(".part")) continue;
      const file = path.join(dir, name);
      if (now() - (await stat(file)).mtimeMs < 6 * 60 * 60 * SECOND) continue;
      await rm(file, { force: true });
      removed += 1;
    }
  } catch {
    // No backups folder yet: nothing to remove.
  }
  if (removed > 0) console.log(`[oks] Removed ${removed} unfinished backup file(s).`);
  return removed;
}

/** Starts the timer. OKS_SCHEDULER_SECONDS changes how often it looks (default 30). Calling it twice does nothing. */
export function startScheduler(): void {
  const state = globalThis as { __oksScheduler?: boolean };
  if (state.__oksScheduler) return;
  state.__oksScheduler = true;
  const every = Math.max(1, Number(process.env["OKS_SCHEDULER_SECONDS"]) || 30) * SECOND;
  let running = false;
  const tick = async () => {
    // Once the server is stopping, no new round starts; a round under way is waited for.
    if (running || isStopping()) return;
    running = true;
    try {
      await track(runScheduledWork());
    } catch (error) {
      console.error("[oks] The scheduled work failed, will try again:", error);
    } finally {
      running = false;
    }
  };
  setInterval(() => void tick(), every).unref();
  void removeLeftoverBackupParts();
  void tick();
}
