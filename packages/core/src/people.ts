// What an administrator can do to one person on their page (Users › a person), besides their role: block and unblock them,
// sign them out everywhere, change their profile (name, email, photo, bio), and read what they did and how they sign in.
// The rules are those of roles (users.manage, AU-40): never yourself (Your account is for that), never someone whose role has
// rights you do not have, and the last administrator who can still sign in cannot be blocked.
import { newId, type SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";
import { loadProfile, saveProfile, type Profile } from "./profile.js";
import { mayHandleRole } from "./roles.js";

const MAY = "users.manage";
const ADMINISTRATOR = "administrator";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_MAX = 254;

export type PeopleErrorCode = "forbidden" | "invalid" | "not_found" | "conflict";
export type PeopleResult<T> =
  ({ ok: true } & T) | { ok: false; code: PeopleErrorCode; message: string; field?: string };
const fail = (code: PeopleErrorCode, message: string, field?: string) =>
  ({ ok: false, code, message, ...(field ? { field } : {}) }) as const;
const toMs = (v: unknown): number => (v instanceof Date ? v.getTime() : Number(v));

async function roleOf(runner: SqlRunner, siteId: string, userId: string): Promise<string | null> {
  const rows = await runner.all(
    `select r."key" from "site_members" m join "roles" r on r."id" = m."role_id" where m."site_id" = ? and m."user_id" = ?`,
    [siteId, userId],
  );
  return rows[0] ? String(rows[0]["key"]) : null;
}

/** Someone the actor may act on: a member of the site, not themself, and no role with more rights than their own. */
async function target(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  userId: string,
  self: string,
): Promise<{ ok: true; role: string } | ReturnType<typeof fail>> {
  if (!actor.can(MAY)) return fail("forbidden", "You may not manage people.");
  if (userId === actor.userId) return fail("conflict", self);
  const role = await roleOf(runner, siteId, userId);
  if (role === null) return fail("not_found", "This person is not a member of the site.");
  if (!(await mayHandleRole(runner, actor, siteId, role)))
    return fail("forbidden", "This person has rights you do not have yourself.");
  return { ok: true, role };
}

async function audit(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  action: string,
  userId: string,
  detail: Record<string, unknown> = {},
) {
  await runner.all(
    `insert into "audit_log" ("id", "site_id", "actor_type", "actor_id", "action", "target_type", "target_id", "detail", "created_at") values (?, ?, 'user', ?, ?, 'user', ?, ?, ?)`,
    [newId(), siteId, actor.userId, action, userId, JSON.stringify(detail), new Date()],
  );
}

/** Ends every session of a person, on every device. Returns how many there were. */
async function endSessions(runner: SqlRunner, userId: string): Promise<number> {
  const rows = await runner.all(`select count(*) as "n" from "auth_sessions" where "user_id" = ?`, [
    userId,
  ]);
  await runner.all(`delete from "auth_sessions" where "user_id" = ?`, [userId]);
  return Number(rows[0]?.["n"] ?? 0);
}

/** A person is blocked on this site: they cannot sign in (any way) until they are unblocked. */
export async function isBlocked(runner: SqlRunner, userId: string): Promise<boolean> {
  const rows = await runner.all(
    `select 1 as "b" from "site_members" where "user_id" = ? and "blocked_at" is not null limit 1`,
    [userId],
  );
  return rows.length > 0;
}

/**
 * Blocks or unblocks a person. Blocking signs them out everywhere at once and refuses every new sign-in; nothing they made is
 * deleted. The last administrator who is not blocked cannot be blocked.
 */
export async function blockMember(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  userId: string,
  block: boolean,
): Promise<PeopleResult<{ blocked: boolean }>> {
  const who = await target(
    runner,
    actor,
    siteId,
    userId,
    "You cannot block yourself. Ask another administrator.",
  );
  if (!who.ok) return who;
  if (block && who.role === ADMINISTRATOR) {
    const others = await runner.all(
      `select count(*) as "n" from "site_members" m join "roles" r on r."id" = m."role_id"
        where m."site_id" = ? and r."key" = ? and m."blocked_at" is null and m."user_id" <> ?`,
      [siteId, ADMINISTRATOR, userId],
    );
    if (Number(others[0]?.["n"] ?? 0) === 0)
      return fail("conflict", "This is the last administrator. It cannot be blocked.");
  }
  await runner.all(
    `update "site_members" set "blocked_at" = ? where "site_id" = ? and "user_id" = ?`,
    [block ? new Date() : null, siteId, userId],
  );
  if (block) await endSessions(runner, userId);
  await audit(runner, actor, siteId, block ? "user.block" : "user.unblock", userId);
  return { ok: true, blocked: block };
}

/** Signs a person out on every device. They can sign in again at once (unless they are blocked). */
export async function signOutEverywhere(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  userId: string,
): Promise<PeopleResult<{ signedOut: number }>> {
  const who = await target(
    runner,
    actor,
    siteId,
    userId,
    "To sign yourself out everywhere, use Your account.",
  );
  if (!who.ok) return who;
  const signedOut = await endSessions(runner, userId);
  await audit(runner, actor, siteId, "user.sign_out_everywhere", userId, { sessions: signedOut });
  return { ok: true, signedOut };
}

/** A person may be sent the link to choose a new password (the email itself is sent by the caller). */
export async function mayResetPassword(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  userId: string,
): Promise<PeopleResult<{ email: string; name: string }>> {
  const who = await target(
    runner,
    actor,
    siteId,
    userId,
    "To change your own password, use Your account.",
  );
  if (!who.ok) return who;
  if (await isBlocked(runner, userId))
    return fail("conflict", "This person is blocked. Unblock them first.");
  const rows = await runner.all(`select "name", "email" from "users" where "id" = ?`, [userId]);
  if (!rows[0]) return fail("not_found", "This person does not exist.");
  await audit(runner, actor, siteId, "user.password_reset_sent", userId);
  return { ok: true, email: String(rows[0]["email"]), name: String(rows[0]["name"]) };
}

/**
 * Changes another person's profile: the name readers see, the photo, the bio, and the email address they sign in with. The
 * new address is taken as it is (the administrator vouches for it) and is no longer counted as confirmed; the caller tells
 * the old address. Fields not given stay. Nothing is saved when one value is refused.
 */
export async function saveMemberProfile(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  userId: string,
  input: unknown,
): Promise<PeopleResult<{ profile: Profile; previousEmail?: string }>> {
  const who = await target(
    runner,
    actor,
    siteId,
    userId,
    "Change your own profile in Your account.",
  );
  if (!who.ok) return who;
  if (input === null || typeof input !== "object" || Array.isArray(input))
    return fail("invalid", "The request was not understood.");
  const given = { ...(input as Record<string, unknown>) };
  const unknown = Object.keys(given).find((k) => !["name", "email", "photo", "bio"].includes(k));
  if (unknown) return fail("invalid", "This is not a profile setting.", unknown);
  const now = await loadProfile(runner, siteId, userId);
  if (!now) return fail("not_found", "This person does not exist.");

  let email: string | null = null;
  if ("email" in given) {
    if (typeof given["email"] !== "string")
      return fail("invalid", "Write an email address.", "email");
    const next = given["email"].trim();
    if (!EMAIL.test(next) || next.length > EMAIL_MAX)
      return fail("invalid", "Write a whole email address, like name@example.com.", "email");
    if (next.toLowerCase() !== now.email.toLowerCase()) {
      const taken = await runner.all(
        `select 1 as "t" from "users" where lower("email") = ? and "id" <> ? limit 1`,
        [next.toLowerCase(), userId],
      );
      if (taken.length > 0)
        return fail("conflict", "Another account already uses this address.", "email");
      email = next;
    }
    delete given["email"];
  }
  const saved = await saveProfile(runner, siteId, userId, given);
  if (!saved.ok) return fail("invalid", saved.message, saved.field);
  if (email !== null) {
    await runner.all(
      `update "users" set "email" = ?, "email_verified" = ?, "updated_at" = ? where "id" = ?`,
      [email, false, new Date(), userId],
    );
  }
  const changed = [
    ...Object.keys(given).filter((k) => k !== "email"),
    ...(email !== null ? ["email"] : []),
  ];
  if (changed.length > 0) await audit(runner, actor, siteId, "user.profile", userId, { changed });
  const profile =
    email !== null ? { ...saved.profile, email, emailVerified: false } : saved.profile;
  return { ok: true, profile, ...(email !== null ? { previousEmail: now.email } : {}) };
}

// ---- what the person page shows -----------------------------------------------------------------------------------

export interface MemberActivityItem {
  kind: "published" | "edited" | "replied" | "uploaded";
  /** The page or post (published, edited), the person replied to (replied), or the number of files (uploaded). */
  title: string;
  /** The entry to open (published, edited), or "". */
  entryId: string;
  entryType: string;
  count: number;
  at: number;
}

export interface MemberActivity {
  posts: number;
  pages: number;
  replies: number;
  items: MemberActivityItem[];
}

/** What a person did lately, newest first: pages and posts they changed, comments they wrote, files they uploaded. */
export async function memberActivity(
  runner: SqlRunner,
  siteId: string,
  userId: string,
  limit = 5,
): Promise<MemberActivity> {
  const counts = await runner.all(
    `select
       (select count(*) from "entries" where "site_id" = ? and "author_id" = ? and "type_key" = 'post' and "status" <> 'trash') as "posts",
       (select count(*) from "entries" where "site_id" = ? and "author_id" = ? and "type_key" = 'page' and "status" <> 'trash') as "pages",
       (select count(*) from "comments" where "site_id" = ? and "author_user_id" = ? and "status" <> 'trash') as "replies"`,
    [siteId, userId, siteId, userId, siteId, userId],
  );
  const entries = await runner.all(
    `select "id", "title", "type_key", "status", "published_at", "updated_at" from "entries"
      where "site_id" = ? and "author_id" = ? and "status" <> 'trash' order by "updated_at" desc limit ?`,
    [siteId, userId, limit],
  );
  const replies = await runner.all(
    `select c."created_at", p."author_name" as "to_name", e."title" as "on_title" from "comments" c
       left join "comments" p on p."id" = c."parent_id" left join "entries" e on e."id" = c."entry_id"
      where c."site_id" = ? and c."author_user_id" = ? and c."status" <> 'trash' order by c."created_at" desc limit ?`,
    [siteId, userId, limit],
  );
  const uploads = await runner.all(
    `select "created_at" from "media" where "site_id" = ? and "uploaded_by" = ? order by "created_at" desc limit 200`,
    [siteId, userId],
  );
  const items: MemberActivityItem[] = [];
  for (const e of entries) {
    const updated = toMs(e["updated_at"]);
    const published = e["published_at"] == null ? null : toMs(e["published_at"]);
    const fresh = e["status"] === "published" && published !== null && updated - published < 60_000;
    items.push({
      kind: fresh ? "published" : "edited",
      title: String(e["title"]),
      entryId: String(e["id"]),
      entryType: String(e["type_key"]),
      count: 1,
      at: fresh && published !== null ? published : updated,
    });
  }
  for (const r of replies)
    items.push({
      kind: "replied",
      title: String(r["to_name"] ?? r["on_title"] ?? ""),
      entryId: "",
      entryType: "",
      count: 1,
      at: toMs(r["created_at"]),
    });
  // Files uploaded on one day are one line ("Uploaded 6 photos").
  let day = "";
  for (const u of uploads) {
    const at = toMs(u["created_at"]);
    const key = new Date(at).toISOString().slice(0, 10);
    const last = items[items.length - 1];
    if (key === day && last?.kind === "uploaded") last.count += 1;
    else items.push({ kind: "uploaded", title: "", entryId: "", entryType: "", count: 1, at });
    day = key;
  }
  items.sort((a, b) => b.at - a.at);
  return {
    posts: Number(counts[0]?.["posts"] ?? 0),
    pages: Number(counts[0]?.["pages"] ?? 0),
    replies: Number(counts[0]?.["replies"] ?? 0),
    items: items.slice(0, limit),
  };
}

export interface MemberSignIn {
  /** Sessions that have not run out: the devices they are signed in on now. */
  sessions: number;
  /** The device they used last, in words ("Chrome on Mac"), or "". */
  lastDevice: string;
  lastSeenAt: number | null;
  blockedAt: number | null;
}

export async function memberSignIn(
  runner: SqlRunner,
  siteId: string,
  userId: string,
): Promise<MemberSignIn> {
  const sessions = await runner.all(
    `select count(*) as "n" from "auth_sessions" where "user_id" = ? and "expires_at" > ?`,
    [userId, new Date()],
  );
  const device = await runner.all(
    `select "description", "last_seen_at" from "known_devices" where "user_id" = ? order by "last_seen_at" desc limit 1`,
    [userId],
  );
  const member = await runner.all(
    `select "blocked_at" from "site_members" where "site_id" = ? and "user_id" = ?`,
    [siteId, userId],
  );
  const blocked = member[0]?.["blocked_at"];
  return {
    sessions: Number(sessions[0]?.["n"] ?? 0),
    lastDevice: String(device[0]?.["description"] ?? ""),
    lastSeenAt: device[0] ? toMs(device[0]["last_seen_at"]) : null,
    blockedAt: blocked == null ? null : toMs(blocked),
  };
}
