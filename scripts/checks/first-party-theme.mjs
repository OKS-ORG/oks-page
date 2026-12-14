// The theme file kept for the theme that ships with the product must be the one its source makes now. Otherwise a change
// to the theme (packages/theme-default/aurora) would not reach new sites, or the kept file would be one nobody can rebuild.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  THEME_OUT,
  THEME_SOURCE,
  canBuildTheme,
  expectedThemeFile,
} from "../first-party-theme-lib.mjs";

export async function checkFirstPartyTheme(root) {
  // Needs the built packages (`tsc -b`); in a folder that has none (a copy used by a test) there is nothing to compare.
  if (!canBuildTheme(root) || !existsSync(join(root, THEME_SOURCE))) return [];
  const kept = existsSync(join(root, THEME_OUT))
    ? readFileSync(join(root, THEME_OUT), "utf8")
    : null;
  return kept === (await expectedThemeFile(root))
    ? []
    : [
        `${THEME_OUT} is not what ${THEME_SOURCE} makes now; run: node scripts/first-party-theme.mjs`,
      ];
}
