// Settings › Turn features on or off: menus the owner hides because they do not use them (founder, 13 December 2026).
// Hiding takes the line out of the side menu for everyone; nothing is deleted, and the screens still open from their
// links, so turning a menu back on brings everything back as it was.
import { newId, type SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";

/** The menus that may be hidden, by their menu key. */
export const HIDEABLE_MENUS = ["statistics", "comments"] as const;
export type HideableMenu = (typeof HIDEABLE_MENUS)[number];
const KEY = "hidden-menus";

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

/** The hidden menus; anything unknown in the saved value is left out. */
export async function loadHiddenMenus(runner: SqlRunner, siteId: string): Promise<HideableMenu[]> {
  const rows = await runner.all(
    `select "value" from "settings" where "site_id" = ? and "key" = ?`,
    [siteId, KEY],
  );
  const saved = decode(runner, rows[0]?.["value"]);
  const list = Array.isArray((saved as { hidden?: unknown } | null)?.hidden)
    ? ((saved as { hidden: unknown[] }).hidden as unknown[])
    : [];
  return HIDEABLE_MENUS.filter((m) => list.includes(m));
}

export async function saveHiddenMenus(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  hidden: unknown,
): Promise<
  | { ok: true; hidden: HideableMenu[] }
  | { ok: false; code: "forbidden" | "invalid"; message: string }
> {
  if (!actor.can("settings.manage"))
    return { ok: false, code: "forbidden", message: "You may not change the settings." };
  if (!Array.isArray(hidden) || hidden.some((h) => !HIDEABLE_MENUS.includes(h as HideableMenu)))
    return { ok: false, code: "invalid", message: "Choose menus from the list." };
  const next = HIDEABLE_MENUS.filter((m) => hidden.includes(m));
  const before = await loadHiddenMenus(runner, siteId);
  await runner.all(
    `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, 1, ?)
     on conflict ("site_id", "key") do update set "value" = excluded."value", "revision" = "settings"."revision" + 1, "updated_at" = excluded."updated_at"`,
    [siteId, KEY, JSON.stringify({ hidden: next }), new Date()],
  );
  if (JSON.stringify(before) !== JSON.stringify(next))
    await runner.all(
      `insert into "audit_log" ("id", "site_id", "actor_type", "actor_id", "action", "target_type", "target_id",
        "detail", "created_at") values (?, ?, 'user', ?, 'menus.hidden', 'settings', ?, ?, ?)`,
      [newId(), siteId, actor.userId, KEY, JSON.stringify({ hidden: next }), new Date()],
    );
  return { ok: true, hidden: next };
}
