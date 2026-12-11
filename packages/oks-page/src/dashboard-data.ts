// What the dashboard shows (spec 07, "Home"; the approved design, docs/20-ui-rules.md): what is left of setting the site
// up and what needs attention, the counts of the site's content, the latest edits, and the state of the site.
import {
  dailyBackupOn,
  dailySlotStart,
  emailHealth,
  emailWorks,
  healthLine,
  lastGoodBackup,
  listBlockedStyles,
  loadActiveThemeVersion,
  loadDashboardLayout,
  loadGeneralSettings,
  loadPrivacySettings,
  type DashboardLayout,
} from "@oks-page/core";
import { backupContext } from "./backup-context";
import {
  activityLines,
  draftCards,
  latestPosts,
  visitorCards,
  waitingComments,
  type ActivityLine,
  type DraftCard,
  type PostRow,
  type VisitorCards,
  type WaitingComment,
} from "./dashboard-cards";
import { needsList, type NeedItem } from "./dashboard-needs";
import { setupOf, type SetupState } from "./dashboard-setup";
import { getRunner } from "./db";
import { currentHealth, knownCertificate } from "./health-context";
import { currentUpdateView } from "./updates-context";

const DAY = 86_400_000;

export interface DashboardData {
  siteName: string;
  /** The person's own order, widths and hidden cards (Edit dashboard); empty when they never changed it. */
  layout: DashboardLayout;
  /** The site's time zone, or null when it is automatic (each person's own browser). */
  timeZone: string | null;
  /** Every page and post that is not in the trash, entries still in draft (any type), and files in the media library. */
  counts: { pages: number; posts: number; drafts: number; media: number };
  /** What the line under each count is made from. */
  notes: {
    pagesPublished: number;
    pagesDraft: number;
    postsPublished: number;
    postsDraft: number;
    postsScheduled: number;
    /** When the next scheduled post goes live. */
    nextPost: string | null;
    oldDrafts: number;
    /** Pictures that have no description. */
    undescribed: number;
  };
  /** How far the setting up has come, while something of it is left; for people who manage the settings. */
  setup: SetupState | null;
  needs: NeedItem[];
  /** The comments that wait, for those who may decide on them. */
  comments: { count: number; oldest: string | null } | null;
  /** The moment the page was made, so the server and the browser count from the same one. */
  at: string;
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
    /** Size of the last good backup, in bytes. */
    lastBackupSize: number;
  } | null;
  /** Visitors, sources and the most visited pages, for people who see the statistics; null for others. */
  visitors: VisitorCards | null;
  /** The newest comments that wait, for people who decide on comments. */
  waitingList: WaitingComment[];
  /** Drafts and planned entries to go on with. */
  drafts: DraftCard[];
  /** What happened lately, for people who manage the site. */
  activity: ActivityLine[];
  /** The latest posts, for people who may open posts. */
  posts: PostRow[];
  /** The website card, for people who manage the site. */
  website: { theme: string; lastChange: string | null } | null;
}

export interface DashboardViewer {
  userId: string;
  /** May open the post list. */
  canSeePosts?: boolean;
  /** Read the cards of the dashboard screen too (the bell reads only what needs the person). */
  cards?: boolean;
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
    lastBackupSize: last?.size ?? 0,
  };
}

/** The theme in use, or the built-in design when the site has none of its own. */
async function themeName(siteId: string): Promise<string> {
  return (await loadActiveThemeVersion(getRunner(), siteId))?.name ?? "Built-in design";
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
        sum(case when "updated_at" < ? then 1 else 0 end) as old,
        min("scheduled_at") as next
      from "entries" where "site_id" = ? and "status" <> 'trash' group by "type_key", "status"`,
    [weekAgo, siteId],
  );
  const counts = { pages: 0, posts: 0, drafts: 0, media: 0 };
  const notes: DashboardData["notes"] = {
    pagesPublished: 0,
    pagesDraft: 0,
    postsPublished: 0,
    postsDraft: 0,
    postsScheduled: 0,
    nextPost: null,
    oldDrafts: 0,
    undescribed: 0,
  };
  let waiting = 0;
  for (const row of groups) {
    const n = Number(row["n"]); // PostgreSQL returns a count as text
    const type = row["type_key"];
    const status = row["status"];
    if (type === "page") counts.pages += n;
    if (type === "post") counts.posts += n;
    if (status === "draft") {
      counts.drafts += n;
      notes.oldDrafts += Number(row["old"]);
      if (type === "page") notes.pagesDraft += n;
      if (type === "post") notes.postsDraft += n;
    } else if (status === "pending") waiting += n;
    else if (status === "published") {
      if (type === "page") notes.pagesPublished += n;
      if (type === "post") notes.postsPublished += n;
    } else if (status === "scheduled" && type === "post") {
      notes.postsScheduled += n;
      notes.nextPost = row["next"] == null ? null : toIso(row["next"]);
    }
  }
  const files = (
    await runner.all(
      `select count(*) as n,
          coalesce(sum(case when "mime_type" like 'image/%' and trim("alt") = '' then 1 else 0 end), 0) as bare
        from "media" where "site_id" = ?`,
      [siteId],
    )
  )[0]!;
  counts.media = Number(files["n"]);
  notes.undescribed = Number(files["bare"]);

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

  const needs = needsList({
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
  });
  const system = manages
    ? await systemOf(siteId, general.timeZone, report ? healthLine(report.summary) : null, now)
    : null;
  const setup = system
    ? setupOf(needs, {
        emailWorks: await emailWorks(runner, siteId),
        twoFactor: !(report?.results ?? []).some(
          (r) => r.key === "two-factor" && r.level === "amber",
        ),
        backup: system.lastBackup !== null,
        privacyPage: (await loadPrivacySettings(runner, siteId)).pageId !== null,
        secure: system.certificate !== "none",
      })
    : null;

  const cards = viewer.cards === true;
  const visitors = cards && manages ? await orNull(visitorCards(runner, siteId, now)) : null;
  const lastChange = !cards
    ? null
    : (
        await runner.all(
          `select max("updated_at") as "at" from "entries" where "site_id" = ? and "status" = 'published'`,
          [siteId],
        )
      )[0]?.["at"];
  return {
    layout: await loadDashboardLayout(runner, siteId, viewer.userId),
    visitors,
    waitingList: cards && viewer.canModerate ? await waitingComments(runner, siteId) : [],
    drafts: cards ? await draftCards(runner, siteId, viewer.userId, viewer.canEditAny) : [],
    activity:
      cards && manages
        ? await activityLines(
            runner,
            siteId,
            system?.lastBackup ? { at: system.lastBackup, size: system.lastBackupSize } : null,
          )
        : [],
    posts:
      cards && viewer.canSeePosts
        ? await latestPosts(
            runner,
            siteId,
            viewer.userId,
            viewer.canReadPrivate,
            visitors?.on === true,
            now,
          )
        : [],
    website:
      cards && manages
        ? {
            theme: await themeName(siteId),
            lastChange: lastChange == null ? null : toIso(lastChange),
          }
        : null,
    comments,
    siteName: general.siteName,
    timeZone: general.timeZone,
    counts,
    notes,
    needs: setup ? setup.needs : needs,
    setup: setup?.state ?? null,
    at: new Date(now).toISOString(),
    recent: recent.map((row) => ({
      id: String(row["id"]),
      title: String(row["title"]),
      type: String(row["type_key"]),
      status: String(row["status"]),
      updatedAt: toIso(row["updated_at"]),
      author: String(row["editor"] ?? ""),
    })),
    system,
  };
}
