// The theme that ships with the product (step 329): Aurora, kept as plain files in packages/theme-default/aurora and
// packed here into the file the site installs (packages/oks-page/src/aurora-theme-file.json), like the bundled plugins.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const THEME_SOURCE = "packages/theme-default/aurora";
export const THEME_OUT = "packages/oks-page/src/aurora-theme-file.json";

/** The core package's tar writer is needed, so the packages must be built first. */
export const canBuildTheme = (root) => existsSync(join(root, "packages/core/dist/tar.js"));

const filesOf = (dir, base = dir) =>
  readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const full = join(dir, name);
      return statSync(full).isDirectory()
        ? filesOf(full, base)
        : [{ path: relative(base, full).split("\\").join("/"), data: readFileSync(full) }];
    });

/** The kept file's text for the theme's source as it is now. Always the same bytes for the same files. */
export async function expectedThemeFile(root) {
  const { writeTarGz } = await import(join(root, "packages/core/dist/tar.js"));
  const archive = writeTarGz(filesOf(join(root, THEME_SOURCE)));
  return `${JSON.stringify({ name: "aurora", base64: archive.toString("base64") })}\n`;
}
