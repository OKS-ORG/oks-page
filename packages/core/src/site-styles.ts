// Site styles (step 332): the owner's changes are kept in the `site-styles` setting. The values, the checks and the CSS
// they become are in @oks-page/content-safety (the builder uses them too); this file reads and writes the setting.
import {
  checkSiteStyleInput,
  readSiteStyleChanges,
  type SiteStyleChanges,
} from "@oks-page/content-safety";
import type { SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";

export const SITE_STYLES_KEY = "site-styles";

/** The owner's changes only. */
export async function loadSiteStyleChanges(
  runner: SqlRunner,
  siteId: string,
): Promise<SiteStyleChanges> {
  const rows = await runner.all(
    `select "value" from "settings" where "site_id" = ? and "key" = ?`,
    [siteId, SITE_STYLES_KEY],
  );
  return readSiteStyleChanges(rows[0]?.["value"]);
}

export type SiteStylesResult =
  | { ok: true; changes: SiteStyleChanges }
  | { ok: false; code: "forbidden" | "invalid"; message: string; field?: string };

/**
 * Saves the owner's changes (the whole set: what is left out goes back to the theme's value). Needs `settings.manage`.
 * Values are checked one by one, and the first wrong one is named in plain words.
 */
export async function saveSiteStyles(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  input: unknown,
): Promise<SiteStylesResult> {
  if (!actor.can("settings.manage"))
    return { ok: false, code: "forbidden", message: "You may not change the site styles." };
  const problem = checkSiteStyleInput(input);
  if (problem) return { ok: false, code: "invalid", ...problem };
  const changes = readSiteStyleChanges(input);
  await runner.all(
    `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, 1, ?)
     on conflict ("site_id", "key") do update set "value" = excluded."value", "revision" = "settings"."revision" + 1, "updated_at" = excluded."updated_at"`,
    [siteId, SITE_STYLES_KEY, JSON.stringify(changes), new Date()],
  );
  return { ok: true, changes };
}
