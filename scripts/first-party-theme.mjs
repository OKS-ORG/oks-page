// Writes the theme file of the theme that ships with the product (see first-party-theme-lib.mjs):
//
//   node scripts/first-party-theme.mjs
//
// Run it after `tsc -b` whenever a file in packages/theme-default/aurora changes. The repository check fails until the
// kept file matches the source, so a change to the theme cannot reach a site without its file.
import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { THEME_OUT, canBuildTheme, expectedThemeFile } from "./first-party-theme-lib.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (!canBuildTheme(root)) {
  console.error("Build the packages first: pnpm build (tsc -b).");
  process.exit(1);
}
writeFileSync(join(root, THEME_OUT), await expectedThemeFile(root));
console.log(`Wrote ${THEME_OUT}`);
