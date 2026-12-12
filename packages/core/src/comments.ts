// Comments on posts (spec 15). A visitor leaves a name and a text, or replies to a comment (three levels). The owner
// chooses when a comment appears: at once, held when it has several links, or always held until someone who may moderate
// approves it (the default). Nothing is stored that identifies a visitor (no email, no address). Comments are off until a
// person who manages the settings turns them on. A comment is plain text: shown with its line breaks, never as HTML.
import type { SqlRunner } from "@oks-page/db";
import { newId } from "@oks-page/db";
import type { Actor } from "./content.js";

export const COMMENTS_KEY = "comments";
export const COMMENT_STATUSES = ["pending", "approved", "spam", "trash"] as const;
export type CommentStatus = (typeof COMMENT_STATUSES)[number];

export const MAX_COMMENT_LENGTH = 2000;
/** A comment with more links than this waits for a person, whatever the rule says (spec 15, section 4). */
const MANY_LINKS = 2;
/** More links than this is not a comment: it is refused. */
const MAX_LINKS = 10;
/** A comment, a reply to it, and a reply to that (spec 15, section 5). */
export const COMMENT_DEPTH = 3;

/** When a visitor's comment appears: at once, held if it has two links or more, or always held. */
export const COMMENT_HOLDS = ["none", "links", "all"] as const;
export type CommentHold = (typeof COMMENT_HOLDS)[number];

export interface CommentSettings {
  enabled: boolean;
  hold: CommentHold;
}

/** How many links a text has. An address that starts "https://www." is one. */
export const countLinks = (content: string): number =>
  content.match(/(?:https?:\/\/|www\.)\S*/gi)?.length ?? 0;

/** Whether a comment waits for a person under this rule. */
export function needsReview(hold: CommentHold, content: string): boolean {
  const links = countLinks(content);
  return hold === "all" || links > MANY_LINKS || (hold === "links" && links >= 2);
}

const decode = (runner: SqlRunner, raw: unknown): unknown => {
  if (typeof raw !== "string" || runner.dialect === "postgres") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

type Fail = {
  ok: false;
  code: "forbidden" | "invalid" | "not_found" | "closed";
  message: string;
  field?: string;
};
const fail = (code: Fail["code"], message: string, field?: string): Fail => ({
  ok: false,
  code,
  message,
  ...(field ? { field } : {}),
});

/** Whether visitors may comment (off for a new site), and when their comments appear (held, until chosen otherwise). */
export async function commentSettings(runner: SqlRunner, siteId: string): Promise<CommentSettings> {
  const rows = await runner.all(
    `select "value" from "settings" where "site_id" = ? and "key" = ?`,
    [siteId, COMMENTS_KEY],
  );
  const value = decode(runner, rows[0]?.["value"]) as {
    enabled?: unknown;
    hold?: unknown;
  } | null;
  const hold = COMMENT_HOLDS.find((h) => h === value?.hold) ?? "all";
  return { enabled: value?.enabled === true, hold };
}

/** True when visitors may comment on posts. */
export async function commentsEnabled(runner: SqlRunner, siteId: string): Promise<boolean> {
  return (await commentSettings(runner, siteId)).enabled;
}

/** Saves the switch, the rule or both; what is not given stays. */
export async function saveCommentSettings(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  input: { enabled?: unknown; hold?: unknown },
): Promise<({ ok: true } & CommentSettings) | Fail> {
  if (!actor.can("settings.manage"))
    return fail("forbidden", "You may not change the site settings.");
  const next = await commentSettings(runner, siteId);
  if (input.enabled === undefined && input.hold === undefined)
    return fail("invalid", "Choose on or off.", "enabled");
  if (input.enabled !== undefined) {
    if (typeof input.enabled !== "boolean") return fail("invalid", "Choose on or off.", "enabled");
    next.enabled = input.enabled;
  }
  if (input.hold !== undefined) {
    const hold = COMMENT_HOLDS.find((h) => h === input.hold);
    if (!hold) return fail("invalid", "Choose when a comment appears.", "hold");
    next.hold = hold;
  }
  await runner.all(
    `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, 1, ?)
     on conflict ("site_id", "key") do update set "value" = excluded."value", "revision" = "settings"."revision" + 1, "updated_at" = excluded."updated_at"`,
    [siteId, COMMENTS_KEY, JSON.stringify(next), new Date()],
  );
  return { ok: true, ...next };
}

export async function saveCommentsEnabled(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  enabled: unknown,
): Promise<{ ok: true; enabled: boolean } | Fail> {
  const saved = await saveCommentSettings(runner, actor, siteId, { enabled });
  return saved.ok ? { ok: true, enabled: saved.enabled } : saved;
}

/** What a visitor sent, checked: a name, a text, not too many links. Returns the cleaned values or a plain message. */
export function checkCommentInput(input: {
  name?: unknown;
  content?: unknown;
}): { ok: true; name: string; content: string } | Fail {
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const content =
    typeof input.content === "string" ? input.content.replace(/\r\n?/g, "\n").trim() : "";
  if (!name) return fail("invalid", "Give your name.", "name");
  if (name.length > 80) return fail("invalid", "The name can be at most 80 characters.", "name");
  if (!content) return fail("invalid", "Write your comment.", "content");
  if (content.length > MAX_COMMENT_LENGTH)
    return fail(
      "invalid",
      `The comment can be at most ${MAX_COMMENT_LENGTH} characters.`,
      "content",
    );
  if (countLinks(content) > MAX_LINKS)
    return fail("invalid", `A comment can have at most ${MAX_LINKS} links.`, "content");
  return { ok: true, name, content };
}

/** How deep a comment sits: 1 for a comment on the post, 2 for a reply to it. */
async function depthOf(runner: SqlRunner, siteId: string, id: string): Promise<number> {
  let depth = 0;
  let next: string | null = id;
  while (next && depth <= COMMENT_DEPTH) {
    const row: Record<string, unknown> | undefined = (
      await runner.all(`select "parent_id" from "comments" where "id" = ? and "site_id" = ?`, [
        next,
        siteId,
      ])
    )[0];
    if (!row) break;
    depth++;
    next = row["parent_id"] == null ? null : String(row["parent_id"]);
  }
  return depth;
}

/**
 * A visitor's comment on a published post, or a reply to one of its approved comments. Whether it appears at once follows
 * the site's rule.
 */
export async function addComment(
  runner: SqlRunner,
  siteId: string,
  input: { entryId: string; name?: unknown; content?: unknown; parentId?: unknown },
  now: () => number = Date.now,
): Promise<{ ok: true; id: string; status: "pending" | "approved" } | Fail> {
  const settings = await commentSettings(runner, siteId);
  if (!settings.enabled) return fail("closed", "Comments are turned off on this site.");
  const entry = (
    await runner.all(
      `select "id" from "entries" where "id" = ? and "site_id" = ? and "type_key" = 'post' and "status" = 'published'`,
      [input.entryId, siteId],
    )
  )[0];
  if (!entry) return fail("not_found", "You can only comment on a published post.");
  const checked = checkCommentInput(input);
  if (!checked.ok) return checked;
  const parentId = typeof input.parentId === "string" && input.parentId ? input.parentId : null;
  if (parentId) {
    const parent = (
      await runner.all(
        `select 1 as "found" from "comments" where "id" = ? and "site_id" = ? and "entry_id" = ? and "status" = 'approved'`,
        [parentId, siteId, input.entryId],
      )
    )[0];
    if (!parent) return fail("invalid", "The comment you reply to is not there any more.");
    if ((await depthOf(runner, siteId, parentId)) >= COMMENT_DEPTH)
      return fail("invalid", "Replies go three levels deep. Write a new comment instead.");
  }
  const status = needsReview(settings.hold, checked.content) ? "pending" : "approved";
  const id = newId();
  await runner.all(
    `insert into "comments" ("id", "site_id", "entry_id", "parent_id", "author_name", "content", "status", "created_at") values (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, siteId, input.entryId, parentId, checked.name, checked.content, status, new Date(now())],
  );
  return { ok: true, id, status };
}

/**
 * A reply from someone who may moderate, under their own name, shown at once. A comment that still waits is approved
 * with it. A reply to the deepest comment sits beside it.
 */
export async function replyToComment(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  id: string,
  content: unknown,
  now: () => number = Date.now,
): Promise<{ ok: true; id: string; entryId: string; entrySlug: string } | Fail> {
  if (!actor.can("comments.moderate")) return fail("forbidden", "You may not moderate comments.");
  const parent = (
    await runner.all(
      `select c."status", c."entry_id", c."parent_id", e."slug" from "comments" c join "entries" e on e."id" = c."entry_id"
        where c."id" = ? and c."site_id" = ?`,
      [id, siteId],
    )
  )[0];
  if (!parent) return fail("not_found", "This comment does not exist.");
  if (parent["status"] !== "pending" && parent["status"] !== "approved")
    return fail("invalid", "Restore the comment before you reply to it.");
  const user = (await runner.all(`select "name" from "users" where "id" = ?`, [actor.userId]))[0];
  const name = String(user?.["name"] ?? "")
    .trim()
    .slice(0, 80);
  const text = typeof content === "string" ? content.replace(/\r\n?/g, "\n").trim() : "";
  if (!text) return fail("invalid", "Write your reply.", "content");
  if (text.length > MAX_COMMENT_LENGTH)
    return fail("invalid", `The reply can be at most ${MAX_COMMENT_LENGTH} characters.`, "content");
  const entryId = String(parent["entry_id"]);
  const under =
    (await depthOf(runner, siteId, id)) >= COMMENT_DEPTH ? String(parent["parent_id"]) : id;
  const reply = newId();
  await runner.transaction(async (tx) => {
    await tx.all(`update "comments" set "status" = 'approved' where "id" = ?`, [id]);
    await tx.all(
      `insert into "comments" ("id", "site_id", "entry_id", "parent_id", "author_user_id", "author_name", "content", "status", "created_at") values (?, ?, ?, ?, ?, ?, ?, 'approved', ?)`,
      [reply, siteId, entryId, under, actor.userId, name || "The site", text, new Date(now())],
    );
  });
  return { ok: true, id: reply, entryId, entrySlug: String(parent["slug"]) };
}

export interface PublicComment {
  id: string;
  /** The comment this one replies to, or null. */
  parentId: string | null;
  name: string;
  content: string;
  createdAt: string;
  /** Written by the person who wrote the post. */
  byAuthor: boolean;
}

const toIso = (value: unknown): string =>
  (value instanceof Date ? value : new Date(Number(value))).toISOString();

/**
 * The approved comments of a post, oldest first, for the public page. A reply shows only while the comment it replies to
 * shows. Empty while comments are off.
 */
export async function approvedComments(
  runner: SqlRunner,
  siteId: string,
  entryId: string,
): Promise<CommentSettings & { comments: PublicComment[] }> {
  const settings = await commentSettings(runner, siteId);
  if (!settings.enabled) return { ...settings, comments: [] };
  const rows = await runner.all(
    `select c."id", c."parent_id", c."author_name", c."author_user_id", c."content", c."created_at", e."author_id" as "post_author"
       from "comments" c join "entries" e on e."id" = c."entry_id"
      where c."site_id" = ? and c."entry_id" = ? and c."status" = 'approved' order by c."created_at", c."id" limit 500`,
    [siteId, entryId],
  );
  const shown = new Set<string>();
  const comments: PublicComment[] = [];
  for (const r of rows) {
    const parentId = r["parent_id"] == null ? null : String(r["parent_id"]);
    if (parentId && !shown.has(parentId)) continue;
    shown.add(String(r["id"]));
    comments.push({
      id: String(r["id"]),
      parentId,
      name: String(r["author_name"]),
      content: String(r["content"]),
      createdAt: toIso(r["created_at"]),
      byAuthor: r["author_user_id"] != null && r["author_user_id"] === r["post_author"],
    });
  }
  return { ...settings, comments };
}

export interface ListedComment {
  id: string;
  name: string;
  content: string;
  createdAt: string;
  status: CommentStatus;
  entryId: string;
  entryTitle: string;
  entrySlug: string;
  /** Whom it replies to, or null. */
  replyTo: string | null;
  /** Written by the person who wrote the post. */
  byAuthor: boolean;
  /** How many links its text has. */
  links: number;
}

/** The comments a page of the moderation screen holds. */
export const COMMENT_PAGE_SIZE = 50;

/** What the Inbox narrows the list to: words in the name or the text, and one post. */
export interface CommentFind {
  q?: string;
  entryId?: string;
}

/** A post that has comments, for the Inbox's "All posts" choice. */
export interface CommentedEntry {
  id: string;
  title: string;
}

/** One page of the comments with one status, newest first, for the moderation screen; a page past the end gives the last.
 *  The counts are of all the comments; `find` narrows only the list (and `found`, how many match). */
export async function listComments(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  status: string,
  page = 1,
  find: CommentFind = {},
): Promise<
  | {
      ok: true;
      comments: ListedComment[];
      counts: Record<CommentStatus, number>;
      /** How many comments with this status match `find`. */
      found: number;
      /** The page given, from 1. */
      page: number;
      /** The posts that have comments, newest comment first (at most 200). */
      entries: CommentedEntry[];
    }
  | Fail
> {
  if (!actor.can("comments.moderate")) return fail("forbidden", "You may not moderate comments.");
  const wanted = (COMMENT_STATUSES as readonly string[]).includes(status) ? status : "pending";
  const counts: Record<CommentStatus, number> = { pending: 0, approved: 0, spam: 0, trash: 0 };
  for (const r of await runner.all(
    `select "status", count(*) as n from "comments" where "site_id" = ? group by "status"`,
    [siteId],
  ))
    counts[String(r["status"]) as CommentStatus] = Number(r["n"]);
  // Narrowed: words (as typed, any case; % and _ are only themselves) and one post.
  const words = typeof find.q === "string" ? find.q.trim().toLowerCase().slice(0, 100) : "";
  const entryId = typeof find.entryId === "string" && find.entryId.length <= 64 ? find.entryId : "";
  let narrow = "";
  const narrowArgs: string[] = [];
  if (words) {
    const like = `%${words.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    narrow += ` and (lower(c."author_name") like ? escape '\\' or lower(c."content") like ? escape '\\')`;
    narrowArgs.push(like, like);
  }
  if (entryId) {
    narrow += ` and c."entry_id" = ?`;
    narrowArgs.push(entryId);
  }
  const found = narrow
    ? Number(
        (
          await runner.all(
            `select count(*) as n from "comments" c where c."site_id" = ? and c."status" = ?${narrow}`,
            [siteId, wanted, ...narrowArgs],
          )
        )[0]?.["n"] ?? 0,
      )
    : counts[wanted as CommentStatus];
  const pages = Math.max(1, Math.ceil(found / COMMENT_PAGE_SIZE));
  const shown = Math.min(Math.max(Math.trunc(page) || 1, 1), pages);
  const rows = await runner.all(
    `select c."id", c."author_name", c."author_user_id", c."content", c."created_at", c."status", c."entry_id", e."title", e."slug", e."author_id" as "post_author", p."author_name" as "parent_name"
       from "comments" c join "entries" e on e."id" = c."entry_id" left join "comments" p on p."id" = c."parent_id"
      where c."site_id" = ? and c."status" = ?${narrow} order by c."created_at" desc, c."id"
      limit ${COMMENT_PAGE_SIZE} offset ${(shown - 1) * COMMENT_PAGE_SIZE}`,
    [siteId, wanted, ...narrowArgs],
  );
  const entries = (
    await runner.all(
      `select e."id", e."title", max(c."created_at") as "last" from "comments" c join "entries" e on e."id" = c."entry_id"
        where c."site_id" = ? group by e."id", e."title" order by "last" desc limit 200`,
      [siteId],
    )
  ).map((r) => ({ id: String(r["id"]), title: String(r["title"]) }));
  return {
    ok: true,
    counts,
    found,
    page: shown,
    entries,
    comments: rows.map((r) => ({
      id: String(r["id"]),
      name: String(r["author_name"]),
      content: String(r["content"]),
      createdAt: toIso(r["created_at"]),
      status: String(r["status"]) as CommentStatus,
      entryId: String(r["entry_id"]),
      entryTitle: String(r["title"]),
      entrySlug: String(r["slug"]),
      replyTo: r["parent_name"] == null ? null : String(r["parent_name"]),
      byAuthor: r["author_user_id"] != null && r["author_user_id"] === r["post_author"],
      links: countLinks(String(r["content"])),
    })),
  };
}

export const COMMENT_ACTIONS = ["approve", "spam", "trash", "restore", "delete"] as const;
export type CommentAction = (typeof COMMENT_ACTIONS)[number];

/** Approve, mark as spam, move to the trash, bring back (to "waiting"), or delete for good (from the trash only). */
export async function moderateComment(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  id: string,
  action: unknown,
): Promise<{ ok: true; entryId: string; entrySlug: string } | Fail> {
  if (!actor.can("comments.moderate")) return fail("forbidden", "You may not moderate comments.");
  if (typeof action !== "string" || !(COMMENT_ACTIONS as readonly string[]).includes(action))
    return fail("invalid", "This action is not known.");
  const row = (
    await runner.all(
      `select c."status", c."entry_id", e."slug" from "comments" c join "entries" e on e."id" = c."entry_id"
        where c."id" = ? and c."site_id" = ?`,
      [id, siteId],
    )
  )[0];
  if (!row) return fail("not_found", "This comment does not exist.");
  const entryId = String(row["entry_id"]);
  const entrySlug = String(row["slug"]);
  if (action === "delete") {
    if (String(row["status"]) !== "trash")
      return fail("invalid", "Move the comment to the trash first.");
    // Replies to it move up to where it was.
    await runner.all(
      `update "comments" set "parent_id" = (select "parent_id" from "comments" where "id" = ?) where "parent_id" = ?`,
      [id, id],
    );
    await runner.all(`delete from "comments" where "id" = ?`, [id]);
    return { ok: true, entryId, entrySlug };
  }
  const to = { approve: "approved", spam: "spam", trash: "trash", restore: "pending" }[action]!;
  await runner.all(`update "comments" set "status" = ? where "id" = ?`, [to, id]);
  return { ok: true, entryId, entrySlug };
}

/** The number of comments waiting for a decision (for the menu and the dashboard). */
export async function pendingCommentCount(runner: SqlRunner, siteId: string): Promise<number> {
  const rows = await runner.all(
    `select count(*) as n from "comments" where "site_id" = ? and "status" = 'pending'`,
    [siteId],
  );
  return Number(rows[0]?.["n"] ?? 0);
}
