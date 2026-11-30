// What the dashboard shows (spec 07, "Home"; the Dashboard board of docs/18-new-look.md): the counts of the site's content,
// what needs attention, the edits of the last 30 days, the latest edits, and the state of updates and backups.
import {
  dailyBackupOn,
  dailySlotStart,
  emailHealth,
  emailWorks,
  healthLine,
  lastGoodBackup,
  listBlockedStyles,
  loadGeneralSettings,
} from "@oks-page/core";
import { backupContext } from "./backup-context";
import { needsList, type NeedItem } from "./dashboard-needs";
import { getRunner } from "./db";
import { currentHealth, knownCertificate } from "./health-context";
import { currentUpdateView } from "./updates-context";

const DAY = 86_400_000;
export const ACTIVITY_DAYS = 30;

export interface DashboardData {
  siteName: string;
  /** The site's time zone, or null when it is automatic (each person's own browser). */
  timeZone: string | null;
  /** Published pages and posts, entries still in draft (any type), and files in the media library. */
  counts: { pages: number; posts: number; drafts: number; media: number };
  /** The line under each count. */
  notes: { pagesThisWeek: number; postsThisWeek: number; oldDrafts: number; mediaBytes: number };
  needs: NeedItem[];
  /** Saved edits for each of the last 30 days, the oldest first; `from` is the start of the first day. */
  activity: { days: number[]; from: string; to: string };
  recent: {
    id: string;
    title: string;
    type: string;
    status: string;
    updatedAt: string;
    author: string;
  }[];
  /** Updates, backups and the certificate, for people who manage the settings. */
  system: {
    /** "Healthy" or "3 things need attention" (Site health), or null when it could not be checked. */
    health: string | null;
    core: "current" | "behind" | "unknown";
    pluginUpdates: number;
    lastBackup: string | null;
    /** Null when the daily backup is off. */
    nextBackup: string | null;
    /** Days left on the certificate of the public address; "none" without an https address. */
    certificate: number | "none" | "unknown";
  } | null;
}

export interface DashboardViewer {
  userId: string;
  canManageSettings: boolean;
  canModerate: boolean;
  /** May open and publish anyone's entries. */
  canEditAny: boolean;
  /** May read other people's private entries. */
  canReadPrivate: boolean;
}

const toDate = (value: unknown): Date => (value instanceof Date ? value : new Date(Number(value)));
const toIso = (value: unknown): string => toDate(value).toISOString();
const editHref = (type: string, id: string): string =>
  type === "page" || type === "post" ? `/admin/${type}s/${id}` : `/admin/content/${type}/${id}`;

/** Never allowed to stop the dashboard from opening. */
const orNull = <T>(work: Promise<T>): Promise<T | null> => work.catch(() => null);

/** The edits of each of the last 30 days. Every saved copy of the last 30 days is kept, so the count is exact. */
async function activityOf(siteId: string, now: number): Promise<DashboardData["activity"]> {
  const from = now - ACTIVITY_DAYS * DAY;
  const rows = await getRunner().all(
    `select r."created_at" as at from "entry_revisions" r join "entries" e on e."id" = r."entry_id"
      where e."site_id" = ? and r."kind" = 'revision' and r."created_at" >= ?`,
    [siteId, new Date(from)],
  );
  const days = new Array<number>(ACTIVITY_DAYS).fill(0);
  for (const row of rows) {
    const i = Math.floor((toDate(row["at"]).getTime() - from) / DAY);
    days[Math.min(Math.max(i, 0), ACTIVITY_DAYS - 1)]!++;
  }
  return { days, from: new Date(from).toISOString(), to: new Date(now).toISOString() };
}

async function systemOf(
  siteId: string,
  timeZone: string | null,
  health: string | null,
  now: number,
): Promise<NonNullable<DashboardData["system"]>> {
  const runner = getRunner();
  const view = await orNull(currentUpdateView(runner, siteId));
  const compared = view?.comparison ?? null;
  const last = await orNull(lastGoodBackup(backupContext()));
  const daily = await dailyBackupOn(runner, siteId);
  const slot = dailySlotStart(now, timeZone);
  return {
    health,
    core: !compared ? "unknown" : compared.core.behind ? "behind" : "current",
    pluginUpdates: compared?.items.filter((i) => i.behind && i.kind === "plugin").length ?? 0,
    lastBackup: last ? new Date(last.createdAt).toISOString() : null,
    nextBackup: daily ? new Date(now < slot ? slot : slot + DAY).toISOString() : null,
    certificate: knownCertificate(),
  };
}

export async function loadDashboard(
  siteId: string,
  viewer: DashboardViewer,
  now: number = Date.now(),
): Promise<DashboardData> {
  const runner = getRunner();
  const general = await loadGeneralSettings(runner, siteId);
  const weekAgo = new Date(now - 7 * DAY);

  const groups = await runner.all(
    `select "type_key", "status", count(*) as n,
        sum(case when "published_at" >= ? then 1 else 0 end) as fresh,
        sum(case when "updated_at" < ? then 1 else 0 end) as old
      from "entries" where "site_id" = ? and "status" <> 'trash' group by "type_key", "status"`,
    [weekAgo, weekAgo, siteId],
  );
  const counts = { pages: 0, posts: 0, drafts: 0, media: 0 };
  const notes = { pagesThisWeek: 0, postsThisWeek: 0, oldDrafts: 0, mediaBytes: 0 };
  let waiting = 0;
  for (const row of groups) {
    const n = Number(row["n"]); // PostgreSQL returns a count as text
    if (row["status"] === "draft") {
      counts.drafts += n;
      notes.oldDrafts += Number(row["old"]);
    } else if (row["status"] === "pending") waiting += n;
    else if (row["status"] === "published" && row["type_key"] === "page") {
      counts.pages += n;
      notes.pagesThisWeek += Number(row["fresh"]);
    } else if (row["status"] === "published" && row["type_key"] === "post") {
      counts.posts += n;
      notes.postsThisWeek += Number(row["fresh"]);
    }
  }
  const files = (
    await runner.all(
      `select count(*) as n, coalesce(sum("size_bytes"), 0) as bytes from "media" where "site_id" = ?`,
      [siteId],
    )
  )[0]!;
  counts.media = Number(files["n"]);
  notes.mediaBytes = Number(files["bytes"]);

  // The person who saved the latest copy, or else the one who made the entry.
  const editor = `coalesce(
      (select u2."name" from "entry_revisions" r join "users" u2 on u2."id" = r."author_id"
        where r."entry_id" = e."id" and r."kind" = 'revision'
        order by r."created_at" desc, r."id" desc limit 1),
      (select u."name" from "users" u where u."id" = e."author_id"))`;
  const recent = await runner.all(
    `select e."id", e."title", e."type_key", e."status", e."updated_at", ${editor} as editor
       from "entries" e where e."site_id" = ? and e."status" <> 'trash'
        ${viewer.canReadPrivate ? "" : `and (e."status" <> 'private' or e."author_id" = ?)`}
      order by e."updated_at" desc, e."id" limit 4`,
    viewer.canReadPrivate ? [siteId] : [siteId, viewer.userId],
  );

  const draft = (
    await runner.all(
      `select e."id", e."title", e."type_key", e."updated_at", ${editor} as editor
         from "entries" e where e."site_id" = ? and e."status" = 'draft' and e."updated_at" < ?
          ${viewer.canEditAny ? "" : `and e."author_id" = ?`}
        order by e."updated_at", e."id" limit 1`,
      viewer.canEditAny ? [siteId, weekAgo] : [siteId, weekAgo, viewer.userId],
    )
  )[0];

  let comments: { count: number; oldest: string | null } | null = null;
  if (viewer.canModerate) {
    const row = (
      await runner.all(
        `select count(*) as n, min("created_at") as oldest from "comments"
          where "site_id" = ? and "status" = 'pending'`,
        [siteId],
      )
    )[0]!;
    const count = Number(row["n"]);
    comments = { count, oldest: count > 0 ? toIso(row["oldest"]) : null };
  }

  let firstWaiting: string | null = null;
  if (viewer.canEditAny && waiting > 0) {
    const row = (
      await runner.all(
        `select "id", "type_key" from "entries" where "site_id" = ? and "status" = 'pending'
          order by "updated_at", "id" limit 1`,
        [siteId],
      )
    )[0];
    if (row) firstWaiting = editHref(String(row["type_key"]), String(row["id"]));
  }

  const manages = viewer.canManageSettings;
  const report = manages ? await orNull(currentHealth(runner, siteId, { probe: false })) : null;
  const email = manages ? await emailHealth(runner, siteId) : null;

  return {
    siteName: general.siteName,
    timeZone: general.timeZone,
    counts,
    notes,
    needs: needsList({
      canManageSettings: manages,
      emailWorks: manages ? await emailWorks(runner, siteId) : true,
      emailProblem: email?.problem ? email.message : null,
      blockedStyles: manages ? (await listBlockedStyles(runner, siteId)).map((b) => b.host) : [],
      health: report?.results ?? [],
      comments,
      waiting: firstWaiting ? { count: waiting, href: firstWaiting } : null,
      oldDraft: draft
        ? {
            title: String(draft["title"]),
            days: Math.floor((now - toDate(draft["updated_at"]).getTime()) / DAY),
            by: String(draft["editor"] ?? ""),
            href: editHref(String(draft["type_key"]), String(draft["id"])),
          }
        : null,
    }),
    activity: await activityOf(siteId, now),
    recent: recent.map((row) => ({
      id: String(row["id"]),
      title: String(row["title"]),
      type: String(row["type_key"]),
      status: String(row["status"]),
      updatedAt: toIso(row["updated_at"]),
      author: String(row["editor"] ?? ""),
    })),
    system: manages
      ? await systemOf(siteId, general.timeZone, report ? healthLine(report.summary) : null, now)
      : null,
  };
}
