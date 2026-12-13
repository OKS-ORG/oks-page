// Settings › Activity log (settings-activity.html): who changed what, and when. Reads the audit log that every change
// already writes, turns each line into a plain sentence, and groups them in kinds for the filter. Only people who manage
// the settings may read it. Lines are kept as long as Settings › Privacy says (keeping.ts removes older ones).
import type { SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";

/** The kinds shown in the "All kinds" filter, in the board's words. */
export const ACTIVITY_KINDS = [
  "Content",
  "People",
  "Security",
  "Plugins",
  "Backups",
  "Emails",
  "Privacy",
  "Settings",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** The time ranges of the date filter, in days (0 = everything that is kept). */
export const ACTIVITY_DAYS = [7, 30, 90, 0] as const;

export interface ActivityLine {
  id: string;
  /** One plain sentence, e.g. `Published "Christmas hours"`. */
  what: string;
  kind: ActivityKind;
  /** The person's name, "The site" for the site itself, or "A visitor". */
  who: string;
  whoId: string;
  at: number;
  /** The raw name of the change and its details, for the details panel and the download. */
  action: string;
  details: { label: string; value: string }[];
}

export interface ActivityQuery {
  who?: string;
  kind?: string;
  days?: number;
  find?: string;
  page?: number;
  perPage?: number;
}

export interface ActivityPage {
  lines: ActivityLine[];
  total: number;
  page: number;
  pages: number;
  people: { id: string; name: string }[];
}

const KIND_OF: [RegExp, ActivityKind][] = [
  [/^(content|entry|layout|saved_section|menus|publish)\./, "Content"],
  [/^(host|runner)\./, "Plugins"],
  [/^(user|sign-up|role|passkey)\./, "People"],
  [/^security\./, "Security"],
  [/^plugin/, "Plugins"],
  [/^(backup|site\.restore|site\.bundle_import)/, "Backups"],
  [/^email_text\./, "Emails"],
  [/^privacy\./, "Privacy"],
];

/** The kind of a change, by the start of its name. Anything else is a settings change. */
export function kindOf(action: string): ActivityKind {
  return KIND_OF.find(([re]) => re.test(action))?.[1] ?? "Settings";
}

const text = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "";
const quoted = (v: unknown, or: string): string => (text(v) ? `"${text(v)}"` : or);

/** One plain sentence for a change. Unknown names still read as words (plugins may write their own). */
export function describe(action: string, d: Record<string, unknown>, target: string): string {
  const title = quoted(d["title"], "a page");
  const person = text(d["name"]) || text(d["email"]) || "a person";
  switch (action) {
    case "content.publish":
      return `Published ${title}`;
    case "content.unpublish":
      return `Took ${title} off the site`;
    case "content.update":
      return `Changed the ${text(d["type"]) || "page"} ${title}`;
    case "content.repaired":
      return `A save of ${title} left out ${text(d["removed"]) || "some"} broken parts`;
    case "content.import":
      return `Imported ${text(d["count"]) || "some"} pages`;
    case "content.client_edit":
      return `A client changed the live page ${title}`;
    case "content.client_edit_restored":
      return `Put back the earlier version of ${title}`;
    case "entry.publish_anyway":
      return `Published ${title} although a check failed`;
    case "layout.delete":
      return `Deleted a page layout`;
    case "saved_section.delete":
      return `Deleted a saved section`;
    case "menus.hidden":
      return `Changed which menus are shown`;
    case "user.role":
      return `Gave ${person} the role ${text(d["role"]) || "another role"}`;
    case "user.remove":
      return `Took ${person} out of the site`;
    case "user.block":
      return `Blocked ${person}`;
    case "user.unblock":
      return `Let ${person} sign in again`;
    case "user.sign_out_everywhere":
      return `Signed ${person} out on every device`;
    case "user.password_reset_sent":
      return `Sent ${person} a link to choose a new password`;
    case "user.password_reset":
      return `Chose a new password`;
    case "user.profile":
      return `Changed a profile`;
    case "sign-up.changed":
      return `Changed who can join the site`;
    case "sign-up.approved":
      return `Let ${text(d["email"]) || "a person"} join the site`;
    case "sign-up.refused":
      return `Refused ${text(d["email"]) || "a person"}'s request to join`;
    case "passkey.add":
      return `Added a passkey ${quoted(d["label"], "")}`.trim();
    case "passkey.remove":
      return `Removed a passkey ${quoted(d["label"], "")}`.trim();
    case "security.changed": {
      const before = (d["before"] ?? {}) as Record<string, unknown>;
      const after = (d["after"] ?? {}) as Record<string, unknown>;
      if (before["passwordMinLength"] !== after["passwordMinLength"])
        return `Shortest password set to ${text(after["passwordMinLength"])}`;
      if (before["lockWhenAway"] !== after["lockWhenAway"])
        return after["lockWhenAway"] ? "Turned on Lock when away" : "Turned off Lock when away";
      if (before["requireTwoFactorForAdmins"] !== after["requireTwoFactorForAdmins"])
        return after["requireTwoFactorForAdmins"]
          ? "Two-factor sign-in required for administrators"
          : "Two-factor sign-in no longer required";
      return "Changed the security settings";
    }
    case "plugin.installed":
      return `Added the plugin ${target}`;
    case "plugin.enabled":
      return `Turned on the plugin ${target}`;
    case "plugin.disabled":
      return `Turned off the plugin ${target}`;
    case "plugin.removed":
      return `Removed the plugin ${target}`;
    case "plugin.settings_changed":
      return `Changed the settings of the plugin ${target}`;
    case "backup.made":
      return d["kind"] === "daily"
        ? "Daily backup made"
        : d["kind"] === "safety"
          ? "Backup made before a restore"
          : "Backup made";
    case "site.restore":
      return "Restored a backup";
    case "site.bundle_import":
      return "Imported a site bundle";
    case "email_text.change":
      return `Changed the email text ${quoted(target, "")}`.trim();
    case "email_text.reset":
      return `Put back the email text ${quoted(target, "")}`.trim();
    case "font.add":
      return "Added a font";
    case "font.remove":
      return "Removed a font";
    case "cache.clear":
      return "Cleared the saved copies of pages";
    case "settings.post_address":
      return "Changed the post addresses";
    case "inbox.reply":
      return "Replied to a message";
    case "privacy.request":
      return "A visitor asked for their data";
    case "privacy.request_confirmed":
      return "A visitor confirmed a data request";
    case "privacy.request_answered":
      return "Answered a data request";
    case "privacy.find":
    case "privacy.export":
      return "Looked up a visitor's data";
    case "privacy.delete":
      return "Deleted a visitor's data";
    case "host.denied":
    case "host.denied_user":
      return `A plugin was refused ${text(d["need"]) ? `the permission ${text(d["need"])}` : text(d["route"]) || "something"}`;
    case "runner.failure":
      return "A plugin stopped with an error";
    case "runner.switched_off":
      return "A plugin was switched off after failing again and again";
    case "runner.integrity_failed":
      return "A plugin's files did not match and it was not started";
    case "publish.refused":
      return "A plugin stopped a page from being published";
    case "publish.check_failed":
      return "A plugin's publish check failed";
    case "content.write_repaired":
      return "A plugin's change to a page left out broken parts";
  }
  if (action.startsWith("host.") && action.includes("/")) return `A plugin used ${action.slice(5)}`;
  const words = action.replace(/[._-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const time = (v: unknown): number =>
  v instanceof Date ? v.getTime() : typeof v === "number" ? v : new Date(String(v)).getTime();

const decode = (raw: unknown): Record<string, unknown> => {
  if (raw && typeof raw === "object") return raw as Record<string, unknown>;
  try {
    const v = JSON.parse(String(raw)) as unknown;
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

const LABELS: Record<string, string> = {
  title: "Title",
  type: "Kind",
  role: "Role",
  from: "Role before",
  email: "Email",
  name: "Name",
  kind: "Kind",
  count: "How many",
  label: "Name",
  removed: "Parts left out",
};

const SECURITY_LABELS: Record<string, string> = {
  passwordMinLength: "Shortest password",
  lockWhenAway: "Lock when away",
  lockMinutes: "Lock after (minutes)",
  requireTwoFactorForAdmins: "Two-factor for administrators",
};

function detailsOf(d: Record<string, unknown>, action: string, target: string, targetType: string) {
  const out: { label: string; value: string }[] = [];
  for (const [key, value] of Object.entries(d)) {
    const v = text(value);
    if (v && LABELS[key]) out.push({ label: LABELS[key], value: v });
  }
  if (action === "security.changed") {
    const before = (d["before"] ?? {}) as Record<string, unknown>;
    const after = (d["after"] ?? {}) as Record<string, unknown>;
    for (const key of Object.keys(after))
      if (JSON.stringify(before[key]) !== JSON.stringify(after[key]))
        out.push({
          label: SECURITY_LABELS[key] ?? key,
          value: `${JSON.stringify(before[key])} → ${JSON.stringify(after[key])}`,
        });
  }
  if (targetType && target && targetType !== "settings")
    out.push({ label: "About", value: `${targetType} ${target}` });
  out.push({ label: "Recorded as", value: action });
  return out;
}

const READ_ONLY = /^host\.[^/]+\/(get|list|read|find|search|query|count|load)\b/;

const mayRead = (actor: Actor) => actor.can("settings.manage");

/** One page of the log, newest first, with the filters applied. Refused (null) for people who may not read it. */
export async function listActivity(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  query: ActivityQuery = {},
  now: () => number = Date.now,
): Promise<ActivityPage | null> {
  if (!mayRead(actor)) return null;
  const days = ACTIVITY_DAYS.includes(query.days as never) ? (query.days as number) : 30;
  const where: string[] = [`a."site_id" = ?`];
  const args: unknown[] = [siteId];
  if (days > 0) {
    where.push(`a."created_at" >= ?`);
    args.push(new Date(now() - days * 86_400_000));
  }
  if (query.who) {
    where.push(`a."actor_id" = ?`);
    args.push(query.who);
  }
  const rows = await runner.all(
    `select a."id", a."actor_type", a."actor_id", a."action", a."target_type", a."target_id", a."detail", a."created_at",
       u."name" as "user_name"
     from "audit_log" a left join "users" u on u."id" = a."actor_id"
     where ${where.join(" and ")} order by a."created_at" desc, a."id" desc limit 5000`,
    args,
  );
  const find = (query.find ?? "").trim().toLowerCase();
  const kind = ACTIVITY_KINDS.includes(query.kind as ActivityKind) ? query.kind : "";
  const all: ActivityLine[] = [];
  for (const r of rows) {
    const action = String(r["action"]);
    // A plugin reading its own data or settings changes nothing: not a line of "who changed what".
    if (READ_ONLY.test(action)) continue;
    const d = decode(r["detail"]);
    const target = text(r["target_id"]);
    const type = String(r["actor_type"]);
    const who =
      type === "system"
        ? "The site"
        : r["user_name"]
          ? String(r["user_name"])
          : type === "plugin"
            ? "A plugin"
            : "A visitor";
    const line: ActivityLine = {
      id: String(r["id"]),
      what: describe(action, d, target),
      kind: kindOf(action),
      who,
      whoId: String(r["actor_id"]),
      at: time(r["created_at"]),
      action,
      details: detailsOf(d, action, target, text(r["target_type"])),
    };
    if (kind && line.kind !== kind) continue;
    if (find && !`${line.what} ${line.who} ${line.kind}`.toLowerCase().includes(find)) continue;
    all.push(line);
  }
  const people = await runner.all(
    `select distinct u."id", u."name" from "audit_log" a join "users" u on u."id" = a."actor_id"
     where a."site_id" = ? and a."actor_type" = 'user' order by u."name"`,
    [siteId],
  );
  const perPage = Math.min(Math.max(query.perPage ?? 8, 1), 200_000);
  const pages = Math.max(1, Math.ceil(all.length / perPage));
  const page = Math.min(Math.max(Math.floor(query.page ?? 1), 1), pages);
  return {
    lines: all.slice((page - 1) * perPage, page * perPage),
    total: all.length,
    page,
    pages,
    people: people.map((p) => ({ id: String(p["id"]), name: String(p["name"]) })),
  };
}

/** The whole filtered log as a CSV file for Download (every page). */
export function activityCsv(lines: ActivityLine[]): string {
  const cell = (v: string) =>
    /[",\n]/.test(v) || /^[=+\-@]/.test(v)
      ? `"${v.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`
      : v;
  const out = ["When,Who,Kind,What"];
  for (const l of lines)
    out.push([new Date(l.at).toISOString(), l.who, l.kind, l.what].map(cell).join(","));
  return out.join("\n") + "\n";
}
