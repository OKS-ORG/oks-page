// Saved styles (step 332): the site's saved looks are kept in the `saved-styles` setting. The checks and the CSS are in
// @oks-page/content-safety (the builder uses them too); this file reads and writes the setting.
import {
  checkSavedStyles,
  readSavedStyles,
  savedStylesCss,
  type SavedStyle,
} from "@oks-page/content-safety";
import type { SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";
import { loadSiteStylesCss } from "./site-styles-load.js";
import { loadThemeCss } from "./theme-settings.js";

export const SAVED_STYLES_KEY = "saved-styles";

export async function loadSavedStyles(runner: SqlRunner, siteId: string): Promise<SavedStyle[]> {
  const rows = await runner.all(
    `select "value" from "settings" where "site_id" = ? and "key" = ?`,
    [siteId, SAVED_STYLES_KEY],
  );
  const value = rows[0]?.["value"];
  let raw: unknown = value;
  if (typeof value === "string") {
    try {
      raw = JSON.parse(value);
    } catch {
      raw = [];
    }
  }
  return readSavedStyles(raw);
}

/** The CSS every public page carries for the saved styles. */
export async function loadSavedStylesCss(runner: SqlRunner, siteId: string): Promise<string> {
  return savedStylesCss(await loadSavedStyles(runner, siteId));
}

export type SavedStylesResult =
  { ok: true; list: SavedStyle[] } | { ok: false; code: "forbidden" | "invalid"; message: string };

/** Saves the whole list (what is left out is deleted). Needs `settings.manage`: a saved style shows on every page. */
export async function saveSavedStyles(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  input: unknown,
): Promise<SavedStylesResult> {
  if (!actor.can("settings.manage"))
    return { ok: false, code: "forbidden", message: "You may not change the saved styles." };
  const checked = checkSavedStyles(input);
  if (!checked.list) return { ok: false, code: "invalid", message: checked.error };
  await runner.all(
    `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, 1, ?)
     on conflict ("site_id", "key") do update set "value" = excluded."value", "revision" = "settings"."revision" + 1, "updated_at" = excluded."updated_at"`,
    [siteId, SAVED_STYLES_KEY, JSON.stringify(checked.list), new Date()],
  );
  return { ok: true, list: checked.list };
}

/**
 * The site's own style sheet, the same for every public page and the file /site-style/<fingerprint>.css serves: the
 * site styles first, then the saved styles, then the owner's look (colours, fonts, own CSS), which still wins.
 */
export async function loadLookCss(runner: SqlRunner, siteId: string): Promise<string> {
  return [
    await loadSiteStylesCss(runner, siteId),
    await loadSavedStylesCss(runner, siteId),
    await loadThemeCss(runner, siteId),
  ]
    .filter(Boolean)
    .join("\n");
}
