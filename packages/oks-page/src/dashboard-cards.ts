// The cards of the approved dashboard (dashboard-simple.html) that need more than counts: visitors, where they come from and
// the most visited pages (the site's own statistics, when they are on), the comments that wait, the drafts to go on with,
// what happened lately, the latest posts and the website itself. Each is read from what the site already keeps; nothing new
// is recorded for the dashboard.
import { loadStatistics, statisticsEnabled } from "@oks-page/core";
import type { SqlRunner } from "@oks-page/db";

const DAY = 86_400_000;

const toMs = (value: unknown): number => (value instanceof Date ? value.getTime() : Number(value));
const toIso = (value: unknown): string => new Date(toMs(value)).toISOString();
const editHref = (type: string, id: string): string =>
  type === "page" || type === "post" ? `/admin/${type}s/${id}` : `/admin/content/${type}/${id}`;

/** One count of the last 30 days beside the 30 days before. */
export interface Trend {
  now: number;
  before: number;
}

export interface VisitorCards {
  /** False while the site's statistics are off: the cards say how to turn them on. */
  on: boolean;
  /** The last 30 days, oldest first; and the 30 days before, in the same order. */
  days: { day: string; visitors: number; before: number }[];
  visitors: Trend;
  views: Trend;
  /** Where the views of the last 30 days came from. */
  sources: { key: "search" | "direct" | "social" | "sites"; label: string; count: number }[];
  /** The five most visited addresses, with the page's title when it is one of the site's entries. */
  popular: { path: string; title: string; count: number }[];
}

const SOCIAL =
  /(^|\.)(facebook\.com|fb\.me|instagram\.com|t\.co|x\.com|twitter\.com|linkedin\.com|lnkd\.in|pinterest\.[a-z.]+|reddit\.com|youtube\.com|tiktok\.com|threads\.net|mastodon\.[a-z.]+|bsky\.app|whatsapp\.com)$/;

const sum = (days: { visitors: number; views: number }[], key: "visitors" | "views"): number =>
  days.reduce((n, d) => n + d[key], 0);

/** Visitors, page views, their sources and the most visited pages, for people who see the site's statistics. */
export async function visitorCards(
  runner: SqlRunner,
  siteId: string,
  now: number,
): Promise<VisitorCards> {
  const off: VisitorCards = {
    on: false,
    days: [],
    visitors: { now: 0, before: 0 },
    views: { now: 0, before: 0 },
    sources: [],
    popular: [],
  };
  if (!(await statisticsEnabled(runner, siteId))) return off;
  const last = await loadStatistics(runner, siteId, 30, now);
  const earlier = await loadStatistics(runner, siteId, 30, now - 30 * DAY);
  const searches = last.searches.reduce((n, r) => n + r.count, 0);
  let social = 0;
  let sites = 0;
  for (const r of last.referrers) {
    if (SOCIAL.test(r.key)) social += r.count;
    else sites += r.count;
  }
  const direct = Math.max(0, last.views - searches - social - sites);
  const top = last.pages.slice(0, 5);
  const titles = new Map<string, string>();
  if (top.length > 0) {
    const slugs = top.map((p) => p.key.replace(/^\/+|\/+$/g, ""));
    const rows = await runner.all(
      `select "slug", "title" from "entries" where "site_id" = ? and "status" = 'published'
         and "slug" in (${slugs.map(() => "?").join(", ")})`,
      [siteId, ...slugs],
    );
    for (const row of rows) titles.set(String(row["slug"]), String(row["title"]));
  }
  return {
    on: true,
    days: last.days.map((d, i) => ({
      day: d.day,
      visitors: d.visitors,
      before: earlier.days[i]?.visitors ?? 0,
    })),
    // The earlier load counts every day from its start up to today, so its own 30 days are added up here.
    visitors: { now: last.visitors, before: sum(earlier.days, "visitors") },
    views: { now: last.views, before: sum(earlier.days, "views") },
    sources: [
      { key: "search" as const, label: "Search engines", count: searches },
      { key: "direct" as const, label: "Typed the address", count: direct },
      { key: "social" as const, label: "Social media", count: social },
      { key: "sites" as const, label: "Other websites", count: sites },
    ].sort((a, b) => b.count - a.count),
    popular: top.map((p) => {
      const slug = p.key.replace(/^\/+|\/+$/g, "");
      return {
        path: p.key,
        title: slug === "" ? "Home" : (titles.get(slug) ?? p.key),
        count: p.count,
      };
    }),
  };
}

export interface WaitingComment {
  id: string;
  author: string;
  text: string;
  at: string;
  entryTitle: string;
}

/** The four newest comments that wait, for people who decide on comments. */
export async function waitingComments(
  runner: SqlRunner,
  siteId: string,
): Promise<WaitingComment[]> {
  const rows = await runner.all(
    `select c."id", c."author_name", c."content", c."created_at", e."title"
       from "comments" c join "entries" e on e."id" = c."entry_id"
      where c."site_id" = ? and c."status" = 'pending'
      order by c."created_at" desc, c."id" limit 4`,
    [siteId],
  );
  return rows.map((row) => ({
    id: String(row["id"]),
    author: String(row["author_name"]),
    text: String(row["content"]).replace(/\s+/g, " ").trim().slice(0, 160),
    at: toIso(row["created_at"]),
    entryTitle: String(row["title"]),
  }));
}

export interface DraftCard {
  id: string;
  title: string;
  type: string;
  status: "draft" | "scheduled";
  href: string;
  updatedAt: string;
  scheduledAt: string | null;
  words: number;
}

/** The three drafts and planned entries edited last: the person's own, or everyone's for those who may edit any. */
export async function draftCards(
  runner: SqlRunner,
  siteId: string,
  userId: string,
  any: boolean,
): Promise<DraftCard[]> {
  const rows = await runner.all(
    `select "id", "title", "type_key", "status", "updated_at", "scheduled_at", "plain_text"
       from "entries" where "site_id" = ? and "status" in ('draft', 'scheduled')
        ${any ? "" : `and "author_id" = ?`}
      order by "updated_at" desc, "id" limit 3`,
    any ? [siteId] : [siteId, userId],
  );
  return rows.map((row) => {
    const text = String(row["plain_text"] ?? "").trim();
    return {
      id: String(row["id"]),
      title: String(row["title"]),
      type: String(row["type_key"]),
      status: row["status"] === "scheduled" ? "scheduled" : "draft",
      href: editHref(String(row["type_key"]), String(row["id"])),
      updatedAt: toIso(row["updated_at"]),
      scheduledAt: row["scheduled_at"] == null ? null : toIso(row["scheduled_at"]),
      words: text === "" ? 0 : text.split(/\s+/).length,
    };
  });
}

export interface ActivityLine {
  key: string;
  kind: "published" | "uploaded" | "joined" | "backup";
  who: string;
  what: string;
  href: string | null;
  where: string;
  at: string;
}

/**
 * What happened lately, for people who manage the site: entries that went live, files uploaded, people who joined and the
 * last good backup. Read from the content, the media library, the people and the backups; theme changes are not kept.
 */
export async function activityLines(
  runner: SqlRunner,
  siteId: string,
  lastBackup: { at: string; size: number } | null,
): Promise<ActivityLine[]> {
  const published = await runner.all(
    `select e."id", e."title", e."type_key", e."published_at", u."name"
       from "entries" e left join "users" u on u."id" = e."author_id"
      where e."site_id" = ? and e."status" = 'published' and e."published_at" is not null
      order by e."published_at" desc limit 5`,
    [siteId],
  );
  const uploads = await runner.all(
    `select m."id", m."filename", m."size_bytes", m."created_at", u."name"
       from "media" m left join "users" u on u."id" = m."uploaded_by"
      where m."site_id" = ? order by m."created_at" desc limit 5`,
    [siteId],
  );
  const joined = await runner.all(
    `select s."user_id", s."created_at", u."name", r."label" as "role"
       from "site_members" s join "users" u on u."id" = s."user_id"
       left join "roles" r on r."id" = s."role_id"
      where s."site_id" = ? order by s."created_at" desc limit 5`,
    [siteId],
  );
  const lines: ActivityLine[] = [
    ...published.map((row) => ({
      key: `p-${String(row["id"])}`,
      kind: "published" as const,
      who: String(row["name"] ?? "Someone"),
      what: String(row["title"]) || "(no title)",
      href: editHref(String(row["type_key"]), String(row["id"])),
      where:
        row["type_key"] === "page" ? "Pages" : row["type_key"] === "post" ? "Posts" : "Content",
      at: toIso(row["published_at"]),
    })),
    ...uploads.map((row) => ({
      key: `m-${String(row["id"])}`,
      kind: "uploaded" as const,
      who: String(row["name"] ?? "Someone"),
      what: String(row["filename"]),
      href: `/admin/media?file=${encodeURIComponent(String(row["id"]))}`,
      where: `Media · ${megabytes(Number(row["size_bytes"]))}`,
      at: toIso(row["created_at"]),
    })),
    ...joined.map((row) => ({
      key: `u-${String(row["user_id"])}`,
      kind: "joined" as const,
      who: String(row["name"]),
      what: String(row["role"] ?? "member").toLowerCase(),
      href: `/admin/users/${encodeURIComponent(String(row["user_id"]))}`,
      where: "Users",
      at: toIso(row["created_at"]),
    })),
    ...(lastBackup
      ? [
          {
            key: "backup",
            kind: "backup" as const,
            who: "",
            what: "Backup finished",
            href: "/admin/tools/backups",
            where: `Automatic · ${megabytes(lastBackup.size)}`,
            at: lastBackup.at,
          },
        ]
      : []),
  ];
  return lines.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);
}

export function megabytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / 1_000_000;
  return mb < 0.1
    ? `${Math.max(1, Math.round(bytes / 1000))} KB`
    : `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

// A type, not an interface: the table reads its rows as plain records.
export type PostRow = {
  id: string;
  title: string;
  author: string;
  category: string;
  /** When it went live, or will. */
  date: string | null;
  status: string;
  comments: number;
  /** Views in the last 30 days, or null without statistics or for a post not live. */
  views: number | null;
  href: string;
};

/** The latest posts, newest first, with who wrote them, their first category, comments and views. */
export async function latestPosts(
  runner: SqlRunner,
  siteId: string,
  userId: string,
  readPrivate: boolean,
  /** Count views (the site's statistics are on, and the person sees them). */
  withViews: boolean,
  now: number,
): Promise<PostRow[]> {
  const rows = await runner.all(
    `select e."id", e."title", e."slug", e."status", e."published_at", e."scheduled_at", u."name",
        (select t."name" from "entry_terms" et join "terms" t on t."id" = et."term_id"
           join "taxonomies" x on x."id" = t."taxonomy_id"
          where et."entry_id" = e."id" and x."key" = 'category' order by t."name" limit 1) as "category",
        (select count(*) from "comments" c where c."entry_id" = e."id" and c."status" = 'approved') as "comments"
       from "entries" e left join "users" u on u."id" = e."author_id"
      where e."site_id" = ? and e."type_key" = 'post' and e."status" <> 'trash'
        ${readPrivate ? "" : `and (e."status" <> 'private' or e."author_id" = ?)`}
      order by coalesce(e."published_at", e."scheduled_at", e."updated_at") desc, e."id" limit 8`,
    readPrivate ? [siteId] : [siteId, userId],
  );
  // Views of the last 30 days, by the posts' own addresses.
  const views = new Map<string, number>();
  const live = rows
    .filter((row) => row["status"] === "published")
    .map((row) => `/${String(row["slug"])}`);
  if (withViews && live.length > 0) {
    const first = new Date(now - 29 * DAY).toISOString().slice(0, 10);
    const counted = await runner.all(
      `select "key", sum("count") as "n" from "stats_daily"
        where "site_id" = ? and "kind" = 'page' and "day" >= ? and "key" in (${live.map(() => "?").join(", ")})
        group by "key"`,
      [siteId, first, ...live],
    );
    for (const row of counted) views.set(String(row["key"]), Number(row["n"]));
  }
  return rows.map((row) => {
    const status = String(row["status"]);
    const when = row["published_at"] ?? row["scheduled_at"];
    return {
      id: String(row["id"]),
      title: String(row["title"]),
      author: String(row["name"] ?? ""),
      category: String(row["category"] ?? ""),
      date: when == null ? null : toIso(when),
      status,
      comments: Number(row["comments"]),
      views:
        withViews && status === "published" ? (views.get(`/${String(row["slug"])}`) ?? 0) : null,
      href: `/admin/posts/${String(row["id"])}`,
    };
  });
}
