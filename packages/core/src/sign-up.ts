// Who can join the site, and how people sign in (Settings › Users and sign-up; founder, 13 December 2026).
// - Only people you invite: accounts are made by invitation (Users › Add a person), as before.
// - Anyone, after you say yes: a visitor asks to join on the sign-up page; the request waits in Users until someone who
//   manages users approves it (an invitation is then sent) or refuses it.
// - Anyone: a visitor who asks to join gets an invitation at once.
// Either way the account is made only from the emailed link, so the address is proven before it exists, and the person
// chooses their own password there. People who sign up get the role chosen here, never the administrator's.
import { newId, type SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";
import {
  createInvitation,
  INVITE_DEFAULT_DAYS,
  INVITE_MAX_DAYS,
  listRoles,
  type Invitation,
} from "./users.js";

export type JoinMode = "invite" | "approve" | "open";
export const JOIN_MODES: JoinMode[] = ["invite", "approve", "open"];

export interface SignUpSettings {
  join: JoinMode;
  /** The role of people who sign up. */
  roleKey: string;
  /** How long an invitation link works, in days: the starting value in Add a person, and for sign-ups. */
  inviteDays: number;
  /** Passkeys may be used to sign in. */
  passkeys: boolean;
  /** A one-time sign-in link by email may be used. */
  signInLink: boolean;
}

export const SIGN_UP_KEY = "sign-up";
const REQUESTS_KEY = "sign-up-requests";
export const SIGN_UP_DEFAULTS: SignUpSettings = {
  join: "invite",
  roleKey: "subscriber",
  inviteDays: INVITE_DEFAULT_DAYS,
  passkeys: true,
  signInLink: true,
};
/** Requests that may wait at once; more are refused until some are answered. */
export const SIGN_UP_MAX_WAITING = 100;
/** Roles a stranger may never get by signing up. */
const NEVER = new Set(["administrator"]);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Fail = {
  ok: false;
  code: "forbidden" | "invalid" | "not_found" | "conflict";
  message: string;
  field?: string;
};
const fail = (code: Fail["code"], message: string, field?: string): Fail => ({
  ok: false,
  code,
  message,
  ...(field ? { field } : {}),
});

// A setting is JSON text on SQLite and a JSON value on PostgreSQL; an old value may have been saved as text twice.
const decode = (runner: SqlRunner, raw: unknown): unknown => {
  let value = raw;
  if (typeof raw === "string" && runner.dialect !== "postgres") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value;
};
async function readSetting(runner: SqlRunner, siteId: string, key: string) {
  const rows = await runner.all(
    `select "value", "revision" from "settings" where "site_id" = ? and "key" = ?`,
    [siteId, key],
  );
  return rows[0]
    ? { value: decode(runner, rows[0]["value"]), revision: Number(rows[0]["revision"]) }
    : { value: null, revision: null };
}
async function writeSetting(runner: SqlRunner, siteId: string, key: string, value: unknown) {
  await runner.all(
    `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, 1, ?)
     on conflict ("site_id", "key") do update set "value" = excluded."value", "revision" = "settings"."revision" + 1, "updated_at" = excluded."updated_at"`,
    [siteId, key, JSON.stringify(value), new Date()],
  );
}

/** The saved settings; anything missing or damaged is the safe default (invitation only). */
export function readSignUpSettings(raw: unknown): SignUpSettings {
  const saved = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const days = Number(saved["inviteDays"]);
  return {
    join: JOIN_MODES.includes(saved["join"] as JoinMode)
      ? (saved["join"] as JoinMode)
      : SIGN_UP_DEFAULTS.join,
    roleKey:
      typeof saved["roleKey"] === "string" && !NEVER.has(saved["roleKey"])
        ? saved["roleKey"]
        : SIGN_UP_DEFAULTS.roleKey,
    inviteDays:
      Number.isInteger(days) && days >= 1 && days <= INVITE_MAX_DAYS
        ? days
        : SIGN_UP_DEFAULTS.inviteDays,
    passkeys: saved["passkeys"] !== false,
    signInLink: saved["signInLink"] !== false,
  };
}

export async function loadSignUpSettings(
  runner: SqlRunner,
  siteId: string,
): Promise<SignUpSettings> {
  return readSignUpSettings((await readSetting(runner, siteId, SIGN_UP_KEY)).value);
}

/** The roles people who sign up may get: every role but the administrator's. */
export async function signUpRoles(runner: SqlRunner, siteId: string) {
  return (await listRoles(runner, siteId)).filter((r) => !NEVER.has(r.key));
}

export async function saveSignUpSettings(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  input: Partial<SignUpSettings>,
): Promise<{ ok: true; settings: SignUpSettings } | Fail> {
  if (!actor.can("users.manage") || !actor.can("settings.manage"))
    return fail("forbidden", "You may not change who can join.");
  const current = await loadSignUpSettings(runner, siteId);
  const next: SignUpSettings = { ...current, ...input };
  if (!JOIN_MODES.includes(next.join)) return fail("invalid", "Choose who can join.", "join");
  if (!(await signUpRoles(runner, siteId)).some((r) => r.key === next.roleKey))
    return fail("invalid", "Choose a role from the list.", "roleKey");
  if (
    !Number.isInteger(next.inviteDays) ||
    next.inviteDays < 1 ||
    next.inviteDays > INVITE_MAX_DAYS
  )
    return fail("invalid", `A link may last 1 to ${INVITE_MAX_DAYS} days.`, "inviteDays");
  if (typeof next.passkeys !== "boolean" || typeof next.signInLink !== "boolean")
    return fail("invalid", "A way to sign in must be on or off.");
  await writeSetting(runner, siteId, SIGN_UP_KEY, next);
  if (JSON.stringify(next) !== JSON.stringify(current))
    await runner.all(
      `insert into "audit_log" ("id", "site_id", "actor_type", "actor_id", "action", "target_type", "target_id",
        "detail", "created_at") values (?, ?, 'user', ?, 'sign-up.changed', 'settings', ?, ?, ?)`,
      [newId(), siteId, actor.userId, SIGN_UP_KEY, JSON.stringify(next), new Date()],
    );
  return { ok: true, settings: next };
}

// ---- requests to join -------------------------------------------------------------------------------------------

export interface SignUpRequest {
  id: string;
  name: string;
  email: string;
  createdAt: number;
}

async function readRequests(runner: SqlRunner, siteId: string) {
  const { value, revision } = await readSetting(runner, siteId, REQUESTS_KEY);
  const items = (value as { items?: unknown } | null)?.items;
  return { items: Array.isArray(items) ? (items as SignUpRequest[]) : [], revision };
}

/** Changes the list in one safe step (the revision number), tried again a few times if someone wrote in between. */
async function updateRequests<T>(
  runner: SqlRunner,
  siteId: string,
  change: (items: SignUpRequest[]) => { items: SignUpRequest[]; result: T } | null,
): Promise<{ done: true; result: T } | { done: false }> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { items, revision } = await readRequests(runner, siteId);
    const changed = change(items);
    if (!changed) return { done: false };
    const json = JSON.stringify({ items: changed.items });
    const rows =
      revision === null
        ? await runner.all(
            `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, 1, ?)
             on conflict ("site_id", "key") do nothing returning "revision"`,
            [siteId, REQUESTS_KEY, json, new Date()],
          )
        : await runner.all(
            `update "settings" set "value" = ?, "revision" = "revision" + 1, "updated_at" = ?
              where "site_id" = ? and "key" = ? and "revision" = ? returning "revision"`,
            [json, new Date(), siteId, REQUESTS_KEY, revision],
          );
    if (rows.length > 0) return { done: true, result: changed.result };
  }
  return { done: false };
}

/** The requests waiting for a yes, oldest first. */
export async function listSignUpRequests(
  runner: SqlRunner,
  siteId: string,
): Promise<SignUpRequest[]> {
  return (await readRequests(runner, siteId)).items.sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * The site itself, inviting someone who signed up. It may give any role the checks allow, and the role always comes from
 * the settings, which never hold the administrator's.
 */
const SITE: Actor = { userId: "", can: () => true };

export type SignUpOutcome =
  | { ok: true; kind: "invited"; token: string; invitation: Invitation }
  | { ok: true; kind: "waiting" }
  /** The address has an account or is already invited or waiting: the visitor is told the same as anyone. */
  | { ok: true; kind: "known" };

/**
 * A visitor asks to join. The answer the visitor sees is the same whatever happened (a known address learns nothing);
 * the caller sends the email for an invitation. Refused while the site takes no sign-ups.
 */
export async function requestSignUp(
  runner: SqlRunner,
  siteId: string,
  input: { name: unknown; email: unknown },
  now: number = Date.now(),
): Promise<SignUpOutcome | Fail> {
  const settings = await loadSignUpSettings(runner, siteId);
  if (settings.join === "invite")
    return fail("forbidden", "This site takes new people by invitation only.");
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) return fail("invalid", "Enter your name.", "name");
  if (Array.from(name).length > 100)
    return fail("invalid", "The name can be at most 100 characters.", "name");
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!EMAIL.test(email) || email.length > 200)
    return fail("invalid", "Enter a valid email address.", "email");
  const known = await runner.all(`select 1 as found from "users" where lower("email") = ?`, [
    email,
  ]);
  if (known.length > 0) return { ok: true, kind: "known" };

  if (settings.join === "open") {
    const made = await createInvitation(
      runner,
      SITE,
      siteId,
      { name, email, roleKey: settings.roleKey, days: settings.inviteDays },
      now,
    );
    if (made.ok)
      return { ok: true, kind: "invited", token: made.token, invitation: made.invitation };
    // Already invited: the earlier link still works.
    if (made.code === "conflict" && made.field === "email") return { ok: true, kind: "known" };
    return fail(made.code, made.message);
  }

  const saved = await updateRequests<"added" | "known" | "full">(runner, siteId, (items) => {
    if (items.some((r) => r.email === email)) return { items, result: "known" };
    if (items.length >= SIGN_UP_MAX_WAITING) return { items, result: "full" };
    return {
      items: [...items, { id: newId(), name, email, createdAt: now }],
      result: "added",
    };
  });
  if (!saved.done) return fail("conflict", "Your request could not be saved. Try again.");
  if (saved.result === "full")
    return fail("conflict", "Too many people are waiting to join. Try again later.");
  return saved.result === "known" ? { ok: true, kind: "known" } : { ok: true, kind: "waiting" };
}

/**
 * Someone who manages users answers a request. A yes makes an invitation with the role from the settings (the caller
 * emails it); a no removes the request. Either way it leaves the list.
 */
export async function answerSignUpRequest(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  id: string,
  yes: boolean,
  now: number = Date.now(),
): Promise<
  | { ok: true; kind: "refused"; request: SignUpRequest }
  | { ok: true; kind: "invited"; request: SignUpRequest; token: string; invitation: Invitation }
  | Fail
> {
  if (!actor.can("users.manage")) return fail("forbidden", "You may not answer requests to join.");
  const taken = await updateRequests<SignUpRequest | null>(runner, siteId, (items) => {
    const found = items.find((r) => r.id === id) ?? null;
    return found ? { items: items.filter((r) => r !== found), result: found } : null;
  });
  if (!taken.done || !taken.result)
    return fail("not_found", "This request has already been answered.");
  const request = taken.result;
  await runner.all(
    `insert into "audit_log" ("id", "site_id", "actor_type", "actor_id", "action", "target_type", "target_id",
      "detail", "created_at") values (?, ?, 'user', ?, ?, 'sign-up', ?, ?, ?)`,
    [
      newId(),
      siteId,
      actor.userId,
      yes ? "sign-up.approved" : "sign-up.refused",
      request.id,
      JSON.stringify({ email: request.email }),
      new Date(now),
    ],
  );
  if (!yes) return { ok: true, kind: "refused", request };
  const settings = await loadSignUpSettings(runner, siteId);
  const made = await createInvitation(
    runner,
    SITE,
    siteId,
    {
      name: request.name,
      email: request.email,
      roleKey: settings.roleKey,
      days: settings.inviteDays,
    },
    now,
  );
  if (!made.ok) {
    // Nothing is lost: the request goes back to the list.
    await updateRequests<true>(runner, siteId, (items) => ({
      items: [...items, request],
      result: true,
    }));
    return fail(made.code, made.message);
  }
  return { ok: true, kind: "invited", request, token: made.token, invitation: made.invitation };
}
