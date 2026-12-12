// The Inbox's Form replies (inbox-forms.html): the messages the Forms plugin keeps, read straight from its storage (no
// plugin code runs), with every field the visitor filled in. Like the plugin's own page, only people who manage plugins
// may read them, because what visitors send may be private; the plugin must be installed, switched on and allowed to add
// admin pages. A reply is New, Done ("read" in the plugin's storage) or Spam; Delete takes it away with its files.
import type { Actor } from "@oks-page/core";
import { newId, type SqlRunner } from "@oks-page/db";
import { actOnPluginPage, findPage, readItems, type PageResult } from "./plugin-pages";

const FORMS = "forms";
const PAGE = "messages";
/** The newest replies the Inbox reads at most to count and narrow them. */
const READ_MOST = 2000;
const SHOW = 50;

export const REPLY_STATUSES = ["new", "read", "spam"] as const;
export type ReplyStatus = (typeof REPLY_STATUSES)[number];

export interface FormReply {
  key: string;
  /** The form's id and its title, as the visitor saw it. */
  form: string;
  title: string;
  status: ReplyStatus;
  /** When it came, in ms. */
  at: number;
  /** The fields the visitor filled in, in the form's order. */
  values: { label: string; value: string; type: string }[];
  /** The email addresses the visitor gave. */
  emails: string[];
  files: { id: string; name: string; size: number }[];
  /** Why it was put in Spam, in words. */
  why: string | null;
}

export interface FormReplies {
  replies: FormReply[];
  counts: Record<ReplyStatus, number>;
  /** How many match the status, the words and the form. */
  found: number;
  /** The forms that have replies (id and title). */
  forms: { id: string; title: string }[];
  /** The key to pass as `after` for the next replies, or null. */
  next: string | null;
  /** True when there were more replies than the Inbox reads at once (the oldest are left out). */
  cut: boolean;
}

const text = (v: unknown, most = 4000) => (typeof v === "string" ? v.slice(0, most) : "");

/** What a field holds, for showing it: the plugin keeps only the label and the value, so an address the visitor gave
 *  (it is in `emails`) is an email, and a number under a label like "Phone" is a phone number. */
function kindOf(label: string, value: string, emails: string[], stored: string): string {
  if (stored) return stored;
  if (emails.includes(value.trim().toLowerCase())) return "email";
  if (/phone|tel|mobile/i.test(label) && /^\+?[\d\s().-]{6,30}$/.test(value.trim())) return "tel";
  return value.length > 60 || value.includes("\n") ? "textarea" : "text";
}

function replyOf(key: string, value: unknown): FormReply | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const status = (REPLY_STATUSES as readonly string[]).includes(String(v["status"]))
    ? (String(v["status"]) as ReplyStatus)
    : "new";
  const emails = Array.isArray(v["emails"])
    ? (v["emails"] as unknown[]).filter((e): e is string => typeof e === "string").slice(0, 5)
    : [];
  const values = Array.isArray(v["values"])
    ? (v["values"] as unknown[]).flatMap((x) => {
        const f = x !== null && typeof x === "object" ? (x as Record<string, unknown>) : null;
        if (!f || !text(f["label"]) || !text(f["value"])) return [];
        const label = text(f["label"], 200);
        const value = text(f["value"]);
        return [{ label, value, type: kindOf(label, value, emails, text(f["type"], 20)) }];
      })
    : [];
  const files = Array.isArray(v["files"])
    ? (v["files"] as unknown[]).flatMap((x) => {
        const f = x !== null && typeof x === "object" ? (x as Record<string, unknown>) : null;
        return f && typeof f["id"] === "string" && f["id"].length === 26 && text(f["name"])
          ? [
              {
                id: f["id"],
                name: text(f["name"], 200),
                size: typeof f["size"] === "number" ? f["size"] : 0,
              },
            ]
          : [];
      })
    : [];
  const at = typeof v["at"] === "number" ? v["at"] : Number(v["at"]) || 0;
  return {
    key,
    form: text(v["form"], 100),
    title: text(v["title"], 200) || "Form",
    status,
    at,
    values,
    emails,
    files,
    why: status === "spam" && text(v["why"]) ? text(v["why"], 300) : null,
  };
}

/** Whether this member may read form replies, and whether the Forms plugin can give them now. */
export async function formRepliesOpen(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
): Promise<"yes" | "not_allowed" | "no_forms"> {
  if (!actor.can("plugins.manage")) return "not_allowed";
  return (await findPage(runner, siteId, FORMS, PAGE)).ok ? "yes" : "no_forms";
}

/** The replies with one status, newest first, narrowed by words and one form; 50 at a time from `after`. */
export async function loadFormReplies(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  options: { status?: string; q?: string; form?: string; after?: string | null } = {},
): Promise<PageResult<FormReplies>> {
  if (!actor.can("plugins.manage"))
    return { ok: false, code: "forbidden", message: "You may not read form replies." };
  const got = await findPage(runner, siteId, FORMS, PAGE);
  if (!got.ok) return got;
  const read = await readItems(runner, got.found, null, null, READ_MOST, READ_MOST);
  const all = read.items.flatMap((i) => {
    const r = replyOf(i.key, i.value);
    return r ? [r] : [];
  });
  const counts: Record<ReplyStatus, number> = { new: 0, read: 0, spam: 0 };
  const forms = new Map<string, string>();
  for (const r of all) {
    counts[r.status] += 1;
    if (!forms.has(r.form)) forms.set(r.form, r.title);
  }
  const status = (REPLY_STATUSES as readonly string[]).includes(options.status ?? "")
    ? (options.status as ReplyStatus)
    : "new";
  const words = (options.q ?? "").trim().toLowerCase().slice(0, 100);
  const matching = all.filter(
    (r) =>
      r.status === status &&
      (!options.form || r.form === options.form) &&
      (!words ||
        r.values.some((f) => f.value.toLowerCase().includes(words)) ||
        r.title.toLowerCase().includes(words)),
  );
  const from = options.after ? matching.findIndex((r) => r.key < options.after!) : 0;
  const start = from < 0 ? matching.length : from;
  const replies = matching.slice(start, start + SHOW);
  return {
    ok: true,
    replies,
    counts,
    found: matching.length,
    forms: [...forms].map(([id, title]) => ({ id, title })),
    next: start + SHOW < matching.length ? (replies[replies.length - 1]?.key ?? null) : null,
    cut: read.next !== null,
  };
}

/** How many replies are New, for the Inbox tab (0 when this member may not read them or Forms is off). */
export async function newFormReplies(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
): Promise<number> {
  const listed = await loadFormReplies(runner, actor, siteId, { status: "new" });
  return listed.ok ? listed.counts.new : 0;
}

export const REPLY_ACTIONS = ["done", "new", "spam", "delete"] as const;

/** Mark a reply done, new again or spam, or delete it with its files. The audit log gets the key, never the values. */
export async function actOnFormReply(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  key: string,
  action: string,
): Promise<PageResult<object>> {
  if (!actor.can("plugins.manage"))
    return { ok: false, code: "forbidden", message: "You may not change form replies." };
  if (!(REPLY_ACTIONS as readonly string[]).includes(action))
    return { ok: false, code: "invalid", message: "This action is not known." };
  if (action === "delete")
    return actOnPluginPage(runner, actor, siteId, FORMS, PAGE, "delete", key);
  const got = await findPage(runner, siteId, FORMS, PAGE);
  if (!got.ok) return got;
  const { extensionId, collection } = got.found;
  const rows = await runner.all(
    `select "value" from "extension_storage" where "extension_id" = ? and "collection" = ? and "key" = ?`,
    [extensionId, collection, key],
  );
  if (rows.length === 0)
    return { ok: false, code: "not_found", message: "This reply is gone already." };
  let value: unknown = rows[0]!["value"];
  if (typeof value === "string") value = JSON.parse(value) as unknown;
  if (value === null || typeof value !== "object" || Array.isArray(value))
    return { ok: false, code: "invalid", message: "This reply cannot be changed." };
  const next = JSON.stringify({
    ...(value as Record<string, unknown>),
    status: action === "done" ? "read" : action,
  });
  await runner.all(
    `update "extension_storage" set "value" = ?, "size_bytes" = ?, "updated_at" = ? where "extension_id" = ? and "collection" = ? and "key" = ?`,
    [next, Buffer.byteLength(next), new Date(), extensionId, collection, key],
  );
  await runner.all(
    `insert into "audit_log" ("id", "site_id", "actor_type", "actor_id", "action", "target_type", "target_id", "detail", "created_at") values (?, ?, 'user', ?, 'inbox.reply', 'plugin', ?, ?, ?)`,
    [newId(), siteId, actor.userId, FORMS, JSON.stringify({ action, key }), new Date()],
  );
  return { ok: true };
}
