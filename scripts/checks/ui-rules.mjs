// The founder's rules for the admin's screens (documentation repository, docs/20-ui-rules.md): controls are oks-ui
// components; gaps, margins and padding are on one scale; so are text sizes and corners; and colours come from the
// look's tokens. Much of the older admin does not follow them yet, so each file has a count that may only go down; a new
// file starts at zero. `node scripts/checks/ui-rules.mjs --update` writes
// the counts down after they have gone down.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const BASELINE = "scripts/checks/ui-baseline.json";
const SCREENS = ["packages/admin/src", "packages/oks-page/src"];
// The admin's own stylesheets were removed on 8 Dec 2026 for the new design; the new ones are added here as they come.
const STYLES = ["packages/admin/src/base.css", "packages/admin/src/shell.css"].filter((file) =>
  existsSync(file),
);
// Pages visitors see are plain HTML that themes style; the rules are for the admin.
const PUBLIC =
  /^(archive-view|block-behaviour|color-mode-switch|comments-section|consent-notice|entry-pictures|page-meta|pager|posts-list|preview-page|public-frame|search-page|site|site-export|site-not-found|theme-layout)\.tsx$/;
const PLAIN = /<(?:button|input|select|textarea|table|details|dialog)(?=[\s/>])/g;
export const SCALE = [0, 1, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64];
export const TEXT_SIZES = [12, 13, 14, 16, 20, 24, 32];
/** A control has 8, a card 12, a small mark 4; a pill is 999. */
export const CORNERS = [0, 4, 8, 12, 999];

/** The plain elements and inline styles of one screen file. */
export const countScreen = (text) =>
  (text.match(PLAIN)?.length ?? 0) + (text.match(/style=\{/g)?.length ?? 0);

/** The gaps, margins and padding of one stylesheet that are not on the scale. */
export function countSpacing(text) {
  let off = 0;
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, value] of bare.matchAll(
    /(?<![\w-])(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?\s*:\s*([^;{}]+)/g,
  ))
    for (const [, number, unit] of value.matchAll(/(-?\d*\.?\d+)(px|rem|em)/g)) {
      const px = Math.abs(Number(number)) * (unit === "px" ? 1 : 16);
      if (!SCALE.includes(px)) off++;
    }
  return off;
}

const noComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "");

/** The numbers of one kind of declaration that are not in the list. */
function countOutside(text, property, allowed) {
  let off = 0;
  for (const [, value] of noComments(text).matchAll(property))
    for (const [, number, unit] of value.matchAll(/(-?\d*\.?\d+)(px|rem|em)/g))
      if (!allowed.includes(Math.abs(Number(number)) * (unit === "px" ? 1 : 16))) off++;
  return off;
}

export const countTextSizes = (text) =>
  countOutside(text, /(?<![\w-])font-size\s*:\s*([^;{}]+)/g, TEXT_SIZES);

export const countCorners = (text) =>
  countOutside(text, /(?<![\w-])border(?:-[a-z]+)*-radius\s*:\s*([^;{}]+)/g, CORNERS);

/** Colours written in a stylesheet instead of taken from the look. */
export const countColours = (text) =>
  noComments(text).match(/#[0-9a-fA-F]{3,8}(?![\w-])|\brgba?\(/g)?.length ?? 0;

const STYLE_COUNTS = [
  ["", countSpacing, "spacing values off the scale"],
  [" (text sizes)", countTextSizes, `text sizes outside ${TEXT_SIZES.join(", ")} px`],
  [" (corners)", countCorners, `corners outside ${CORNERS.join(", ")} px`],
  [" (colours)", countColours, "colours written out instead of the look's tokens"],
];

export function countAll(root) {
  const counts = {};
  for (const dir of SCREENS) {
    const full = join(root, dir);
    if (!existsSync(full)) continue;
    for (const name of readdirSync(full, { recursive: true })) {
      const file = String(name).replaceAll("\\", "/");
      if (!file.endsWith(".tsx") || file.includes(".test.") || PUBLIC.test(basename(file)))
        continue;
      const n = countScreen(readFileSync(join(full, file), "utf8"));
      if (n > 0) counts[`${dir}/${file}`] = n;
    }
  }
  for (const file of STYLES) {
    if (!existsSync(join(root, file))) continue;
    const text = readFileSync(join(root, file), "utf8");
    for (const [suffix, count] of STYLE_COUNTS) {
      const n = count(text);
      if (n > 0) counts[`${file}${suffix}`] = n;
    }
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}

export function compare(counts, baseline) {
  const problems = [];
  const what = (key) =>
    STYLE_COUNTS.find(([suffix]) => key.endsWith(`.css${suffix}`))?.[2] ??
    "plain HTML controls and inline styles (use oks-ui)";
  for (const [file, n] of Object.entries(counts))
    if (n > (baseline[file] ?? 0))
      problems.push(`${file}: ${n} ${what(file)}, at most ${baseline[file] ?? 0} allowed`);
  for (const [file, most] of Object.entries(baseline))
    if ((counts[file] ?? 0) < most)
      problems.push(
        `${file}: fewer than before (${counts[file] ?? 0}, was ${most}). Keep it so: node scripts/checks/ui-rules.mjs --update`,
      );
  return problems;
}

const read = (root) =>
  existsSync(join(root, BASELINE)) ? JSON.parse(readFileSync(join(root, BASELINE), "utf8")) : {};

export async function checkUiRules(root) {
  return compare(countAll(root), read(root));
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--update")) {
  const root = resolve(".");
  const counts = countAll(root);
  const before = read(root);
  const first = Object.keys(before).length === 0;
  const grown = Object.entries(counts).filter(([f, n]) => !first && n > (before[f] ?? 0));
  if (grown.length > 0) {
    console.log("A count went up, so nothing was written:");
    for (const [f, n] of grown) console.log(`  ${f}: ${n}, was ${before[f] ?? 0}`);
    process.exit(1);
  }
  writeFileSync(join(root, BASELINE), JSON.stringify(counts, null, 2) + "\n");
  console.log(`written: ${Object.keys(counts).length} files`);
}
