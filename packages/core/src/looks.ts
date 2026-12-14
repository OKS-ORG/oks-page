// The three looks of the admin (docs/20-ui-rules.md): Clear Sky (the default), Pine and Ember, each in light and dark.
// They share the grounds, words, edges, corners and font; a look is its accent colour. This table is the single source: `packages/admin/src/looks.css` is written from it (run
// `UPDATE_LOOKS=1 pnpm vitest run packages/core/src/looks.test.ts`), and that test fails when the file is out of date or a
// colour pair is not readable. No browser code here.
import { accentScale, SCALE_STEPS } from "./accent.js";
import { brandScales } from "./theme.js";

export const LOOK_KEYS = ["clear-sky", "pine", "ember"] as const;
export type LookKey = (typeof LOOK_KEYS)[number];
export const DEFAULT_LOOK: LookKey = "clear-sky";

export const isLook = (v: unknown): v is LookKey =>
  typeof v === "string" && (LOOK_KEYS as readonly string[]).includes(v);

export interface LookColours {
  ground: string;
  card: string;
  accent: string;
  /** Text on the accent. */
  on: string;
  /** The pale fill of a selected item, and the accent-coloured text on it. */
  sel: string;
  selText: string;
  text: string;
  muted: string;
  /** The edge of a field: dark enough to find (3:1). */
  border: string;
  /** The quieter edge of a button, which its words already name. */
  edge: string;
  /** A hairline between rows and around cards. */
  line: string;
  /** A hovered row or menu item. */
  hover: string;
  /** Messages: the same in every look, always shown with words and an icon. */
  okBg: string;
  okFg: string;
  warnBg: string;
  warnFg: string;
  errBg: string;
  errFg: string;
  infoBg: string;
  infoFg: string;
  shadow: string;
}

export interface Look {
  key: LookKey;
  name: string;
  /** Corner of a control (button, field, menu item); a card is this plus 4. */
  radius: number;
  /** Font families the look uses (library keys), headings then text. */
  fonts: { heading: string; text: string };
  /** CSS font-family values. */
  stacks: { heading: string; text: string };
  headingWeight: number;
  light: LookColours;
  dark: LookColours;
}

const MSG_LIGHT = {
  okBg: "#e6f4ea",
  okFg: "#146c2e",
  warnBg: "#fef7e0",
  warnFg: "#7a4f00",
  errBg: "#fce8e6",
  errFg: "#b3261e",
};
const MSG_DARK = {
  okBg: "#1e3a2a",
  okFg: "#8fd6a3",
  warnBg: "#3d3118",
  warnFg: "#f1c76b",
  errBg: "#3c1f1d",
  errFg: "#f2b8b5",
};
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** The same in every look: the grounds, the words and the edges. A look is its accent. */
const NEUTRAL_LIGHT = {
  ground: "#f6f7f8",
  card: "#ffffff",
  text: "#16191d",
  muted: "#5b636e",
  border: "#848c96",
  edge: "#d5d9df",
  line: "#e4e7eb",
  shadow: "none",
  ...MSG_LIGHT,
};
const NEUTRAL_DARK = {
  ground: "#131518",
  card: "#1c1f23",
  text: "#e8eaed",
  muted: "#aeb5be",
  border: "#757d87",
  edge: "#3a4048",
  line: "#2c3137",
  shadow: "none",
  ...MSG_DARK,
};

/** What every look shares: corners and one font (docs/20-ui-rules.md). */
const SHAPE = {
  radius: 8,
  fonts: { heading: "inter", text: "inter" },
  stacks: { heading: `"Inter", ${SANS}`, text: `"Inter", ${SANS}` },
  headingWeight: 700,
};

export const LOOKS: Record<LookKey, Look> = {
  "clear-sky": {
    key: "clear-sky",
    name: "Clear Sky",
    ...SHAPE,
    light: {
      ...NEUTRAL_LIGHT,
      accent: "#1f5fd6",
      on: "#ffffff",
      sel: "#e6edfa",
      selText: "#194eaf",
      hover: "#f3f6fd",
      infoBg: "#e6edfa",
      infoFg: "#194eaf",
    },
    dark: {
      ...NEUTRAL_DARK,
      accent: "#a8c7fa",
      on: "#062e6f",
      sel: "#23324d",
      selText: "#a8c7fa",
      hover: "#232a36",
      infoBg: "#23324d",
      infoFg: "#a8c7fa",
    },
  },
  pine: {
    key: "pine",
    name: "Pine",
    ...SHAPE,
    light: {
      ...NEUTRAL_LIGHT,
      accent: "#0f6b5c",
      on: "#ffffff",
      sel: "#e5efed",
      selText: "#0c584b",
      hover: "#f1f6f5",
      infoBg: "#e5efed",
      infoFg: "#0c584b",
    },
    dark: {
      ...NEUTRAL_DARK,
      accent: "#7fcfbb",
      on: "#0b2e27",
      sel: "#1f3a35",
      selText: "#8fd8c5",
      hover: "#222c2b",
      infoBg: "#1f3a35",
      infoFg: "#8fd8c5",
    },
  },
  ember: {
    key: "ember",
    name: "Ember",
    ...SHAPE,
    light: {
      ...NEUTRAL_LIGHT,
      accent: "#b4372f",
      on: "#ffffff",
      sel: "#f7e9e8",
      selText: "#942d27",
      hover: "#fbf4f3",
      infoBg: "#f7e9e8",
      infoFg: "#942d27",
    },
    dark: {
      ...NEUTRAL_DARK,
      accent: "#ff6b57",
      on: "#14161a",
      sel: "#3a2522",
      selText: "#ff9a8b",
      hover: "#2c2524",
      infoBg: "#3a2522",
      infoFg: "#ff9a8b",
    },
  },
};

/** The CSS variables of one look in one mode (what `.oks-admin` and the older oks-ui tokens read). */
export function lookVariables(look: Look, mode: "light" | "dark"): Record<string, string> {
  const c = look[mode];
  const scale = accentScale(c.accent)!;
  const v: Record<string, string> = {
    "--adm-ink": c.text,
    "--adm-ink-2": c.text,
    "--adm-muted": c.muted,
    "--adm-ground": c.ground,
    "--adm-panel": c.ground,
    "--adm-card": c.card,
    "--adm-line": c.line,
    "--adm-line-2": c.line,
    "--adm-control": c.border,
    "--adm-edge": c.edge,
    "--adm-soft": c.sel,
    "--adm-on-soft": c.selText,
    "--adm-link": c.selText,
    "--adm-a1": c.accent,
    "--adm-a2": c.accent,
    "--adm-on-accent": c.on,
    "--adm-ring": `color-mix(in srgb, ${c.accent} 40%, transparent)`,
    "--adm-hover": c.hover,
    "--adm-row-hover": c.hover,
    "--adm-th": c.ground,
    "--adm-cap": c.muted,
    "--adm-shadow": c.shadow,
    "--adm-ok-bg": c.okBg,
    "--adm-ok-fg": c.okFg,
    "--adm-warn-bg": c.warnBg,
    "--adm-warn-fg": c.warnFg,
    "--adm-err-bg": c.errBg,
    "--adm-err-fg": c.errFg,
    "--adm-info-bg": c.infoBg,
    "--adm-info-fg": c.infoFg,
    "--adm-radius": `${look.radius}px`,
    "--adm-radius-card": `${look.radius + 4}px`,
    "--adm-font-heading": look.stacks.heading,
    "--adm-font-text": look.stacks.text,
    "--adm-heading-weight": String(look.headingWeight),
  };
  // oks-ui fills a button with step 700 and writes white on it in light, black in dark: the checked brand scale of the
  // accent keeps that readable (the old scale could put a mid grey under black words).
  const ui = brandScales(c.accent)?.[mode];
  for (const step of SCALE_STEPS)
    v[`--oks-color-primary-${step}`] = ui?.[step as keyof typeof ui] ?? scale[step];
  v["--oks-color-surface"] = c.card;
  v["--oks-color-fg"] = c.text;
  v["--oks-color-fg-muted"] = c.muted;
  // oks-ui has one edge colour, its hairline around cards and between rows (#e5e5e5 by default): the look's line, so a
  // chosen colour keeps the cards as light as the default. The darker edge of a field stays the look's own (--adm-control).
  v["--oks-color-border"] = c.line;
  // oks-ui reads its radius tokens too.
  v["--oks-radius-xs"] = "4px";
  v["--oks-radius-sm"] = `${Math.max(4, look.radius - 4)}px`;
  v["--oks-radius-md"] = `${look.radius}px`;
  v["--oks-radius-lg"] = `${look.radius + 4}px`;
  return v;
}

/** A shell used on its own (tests, embeds) gets the default look; inside `.oks-admin` it inherits that wrapper's look and mode. */
const LONE_SHELL = ".oks-shell:not(.oks-admin .oks-shell)";

const block = (selector: string, vars: Record<string, string>, indent = ""): string =>
  `${indent}${selector} {\n${Object.entries(vars)
    .map(([k, val]) => `${indent}  ${k}: ${val};`)
    .join("\n")}\n${indent}}\n`;

/**
 * The whole of `looks.css`. Zero specificity on the light default (`:where`), so an agency's own colour or the person's
 * accent, set on the same element, always wins. Dark follows the device unless the page says `data-theme="light"`.
 */
export function looksCss(): string {
  const parts: string[] = [
    "/* Written from packages/core/src/looks.ts (UPDATE_LOOKS=1 vitest run packages/core/src/looks.test.ts). Do not edit by hand. */\n",
  ];
  for (const key of LOOK_KEYS) {
    const look = LOOKS[key];
    const sel =
      key === DEFAULT_LOOK ? `:where(.oks-admin, ${LONE_SHELL})` : `.oks-admin[data-look="${key}"]`;
    parts.push(`/* ${look.name}, light */\n` + block(sel, lookVariables(look, "light")));
  }
  for (const key of LOOK_KEYS) {
    const look = LOOKS[key];
    const dark = lookVariables(look, "dark");
    const attr =
      key === DEFAULT_LOOK
        ? `.oks-admin:not([data-look]), .oks-admin[data-look="${key}"], ${LONE_SHELL}`
        : `.oks-admin[data-look="${key}"]`;
    const root = (s: string) =>
      attr
        .split(", ")
        .map((a) => `${s} ${a}`)
        .join(",\n");
    parts.push(
      `/* ${look.name}, dark: follows the device unless the page asks for light */\n@media (prefers-color-scheme: dark) {\n${block(
        root(':root:not([data-theme="light"])'),
        dark,
        "  ",
      )}}\n` +
        `/* ${look.name}, dark: asked for by the page */\n${block(root(':root[data-theme="dark"]'), dark)}`,
    );
  }
  return parts.join("\n");
}
