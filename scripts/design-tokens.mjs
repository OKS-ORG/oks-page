// The admin's design tokens (the Admin Design System, approved 9 Dec 2026) as one stylesheet:
// packages/admin/src/design/tokens.css is written from tokens.json, accents.json and looks.json beside it.
// Run `node scripts/design-tokens.mjs` after changing either file; the test beside this script fails while the stylesheet is
// out of date.
//
// oks-ui 1.7.0 does not have most of these tokens yet (oks-ui-requests.md, rows 30–40). The founder agreed on 9 Dec 2026
// that the admin defines them itself under the same `--oks-*` names until oks-ui ships them. Because the names are the same,
// oks-ui's own parts pick up these values too. `:root:root` is there so these win over oks-ui's own defaults whatever the
// order the stylesheets load in.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DESIGN_DIR = join(ROOT, "packages/admin/src/design");
export const CSS_FILE = join(DESIGN_DIR, "tokens.css");

const read = (name) => JSON.parse(readFileSync(join(DESIGN_DIR, name), "utf8"));

/** `oks-space-1.5` → `--oks-space-1\.5` (a dot is not allowed bare in a custom property name). */
const prop = (name) => `--${name.replace(/\./g, "\\.")}`;
/** `{oks-color-primary-600}` → `var(--oks-color-primary-600)`; anything else is kept as it is. */
const value = (v) => {
  const alias = /^\{([A-Za-z0-9_.-]+)\}$/.exec(String(v));
  return alias ? `var(${prop(alias[1])})` : String(v);
};
const block = (selector, decls) =>
  `${selector} {\n${decls.map(([k, v]) => `  ${k}: ${v};`).join("\n")}\n}`;
const themed = (tokens, theme) =>
  tokens
    .filter((t) => typeof t.value === "object" && t.value !== null && t.value[theme] !== undefined)
    .map((t) => [prop(t.name), value(t.value[theme])]);
const plain = (tokens) =>
  tokens.map((t) => [prop(t.name), value(typeof t.value === "object" ? t.value.light : t.value)]);

// The admin's font choices (AdminFonts card). Geist is the default and comes from tokens.json. The font files are not shipped
// yet: until they are, a browser that lacks a font uses the next one in its list.
export const FONT_CHOICES = {
  inter: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',
  plex: '"IBM Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif',
  source: '"Source Sans 3", system-ui, -apple-system, "Segoe UI", sans-serif',
  system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
};

// The four soft gradients (Gradients card). Made only from the accent scale and the canvas, so they follow the accent and
// the dark theme by themselves. Line charts draw their area fill in SVG from `--oks-chart-1`.
const GRADIENTS = [
  [
    "--oks-gradient-signin",
    "linear-gradient(160deg, var(--oks-color-primary-100) 0%, var(--oks-color-canvas) 50%, var(--oks-color-primary-50) 100%)",
  ],
  [
    "--oks-gradient-icon",
    "linear-gradient(135deg, var(--oks-color-primary-200) 0%, var(--oks-color-primary-50) 100%)",
  ],
  [
    "--oks-gradient-banner",
    "linear-gradient(90deg, var(--oks-color-primary-100) 0%, var(--oks-color-primary-50) 100%)",
  ],
];

/** The type styles as `font` shorthands: `font: var(--oks-type-body)`. */
function typeDecls(type) {
  const out = [
    ["--oks-font-sans", type.families.sans],
    ["--oks-font-mono", type.families.mono],
  ];
  for (const group of type.groups) {
    const family = group.family ?? "sans";
    for (const s of group.styles) {
      const fam = `var(--oks-font-${s.family ?? family})`;
      out.push([`--oks-type-${s.name}`, `${s.fontWeight} ${s.fontSize}/${s.lineHeight} ${fam}`]);
      if (s.letterSpacing) out.push([`--oks-type-${s.name}-tracking`, s.letterSpacing]);
    }
  }
  return out;
}

/** The accent roles and scale of one preset, for one theme. In dark the scale runs the other way (50 is the deepest). */
function accentDecls(steps, preset, theme) {
  const scale = theme === "dark" ? [...preset.scale].reverse() : preset.scale;
  return [
    ...steps.map((step, i) => [`--oks-color-primary-${step}`, scale[i]]),
    ...Object.entries(preset[theme]).map(([role, v]) => [`--oks-color-${role}`, v]),
  ];
}

export function designCss() {
  const t = read("tokens.json");
  const accents = read("accents.json");
  const colours = t.color.tokens;
  const shadows = t.shadow.tokens;
  const parts = [
    "/* Written by scripts/design-tokens.mjs from tokens.json, accents.json and looks.json: do not edit by hand. */",
    block(":root:root", [
      ["color-scheme", "light"],
      ...themed(colours, "light"),
      ...themed(shadows, "light"),
      ...plain(t.spacing.tokens),
      ...plain(t.radius.tokens),
      ...plain(t.size.tokens),
      ...plain(t.zIndex.tokens),
      ...plain(t.duration.tokens),
      ...typeDecls(t.type),
      ...GRADIENTS,
    ]),
    block(':root:root[data-theme="dark"]', [
      ["color-scheme", "dark"],
      ...themed(colours, "dark"),
      ...themed(shadows, "dark"),
    ]),
  ];
  // The owner's accent (AccentColours card): `data-accent` on the admin's frame. Blue is the default above.
  for (const [key, preset] of Object.entries(accents.presets)) {
    if (key === "blue") continue;
    const at = `:has(.oks-admin[data-accent="${key}"])`;
    parts.push(block(`:root:root${at}`, accentDecls(accents.steps, preset, "light")));
    parts.push(
      block(`:root:root[data-theme="dark"]${at}`, accentDecls(accents.steps, preset, "dark")),
    );
  }
  // The admin look (AdminLooks card): `data-look` on the admin's frame. Clear is the default above; a look swaps surfaces,
  // text greys and corners only, so the owner's accent still applies.
  const { looks } = read("looks.json");
  for (const [key, look] of Object.entries(looks)) {
    const at = `:has(.oks-admin[data-look="${key}"])`;
    const decls = (theme) => Object.entries(look[theme]).map(([n, v]) => [prop(n), v]);
    parts.push(
      block(`:root:root${at}`, [
        ...decls("light"),
        ...Object.entries(look.sizes).map(([n, v]) => [prop(n), v]),
      ]),
    );
    parts.push(block(`:root:root[data-theme="dark"]${at}`, decls("dark")));
  }
  // The owner's interface font (AdminFonts card): `data-font` on the admin's frame. Geist is the default above.
  for (const [key, stack] of Object.entries(FONT_CHOICES))
    parts.push(
      block(`:root:root:has(.oks-admin[data-font="${key}"])`, [["--oks-font-sans", stack]]),
    );
  return `${parts.join("\n\n")}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(CSS_FILE, designCss());
  console.log(`wrote ${CSS_FILE}`);
}
