// Site styles (step 332, board builder-site-styles.html): the site's named colours, text styles and spacing sizes, set
// once and used by every page. A theme brings the starting values (`siteStyles` in its theme.json); the owner's changes
// are kept in the `site-styles` setting, and only those are written as CSS variables, so a site that changed nothing
// looks exactly as its theme draws it. The theme's own CSS reads the variables with its values as the fallback
// (`var(--oks-c-main, #2b2b2b)`), and a block's style may name them (`color.main`, `gap.m`, a text style).
import { isSafeColor } from "./schemes.js";

/** A colour of the site styles: #hex, rgb() or hsl() (no colour names, so a value always reads as a colour). */
const isColor = (v: unknown): v is string =>
  typeof v === "string" && v.length <= 40 && /^(#|rgb|hsl)/i.test(v.trim()) && isSafeColor(v);

/** The colours every theme names (more may be added by the owner, up to `MAX_OWN_COLORS`). */
export const SITE_COLOR_KEYS = ["main", "accent", "text", "soft", "background"] as const;
/** The text styles, largest first. */
export const SITE_TEXT_KEYS = ["display", "title", "subtitle", "body", "small", "label"] as const;
/** The spacing sizes a block picks from (S, M, L, XL). */
export const SITE_GAP_KEYS = ["s", "m", "l", "xl"] as const;
export const MAX_OWN_COLORS = 8;

export type SiteTextKey = (typeof SITE_TEXT_KEYS)[number];
export type SiteGapKey = (typeof SITE_GAP_KEYS)[number];

export interface SiteColor {
  key: string;
  name: string;
  /** What it is used for, in a few words ("headings, buttons"). */
  note: string;
  light: string;
  /** The colour in dark mode; null: the theme's own dark value stays. */
  dark: string | null;
  /** The theme's CSS variable that holds it, so the builder can show the value in use (`--au-ink`). */
  variable?: string;
  /** Added by the owner (not one of the theme's). */
  own?: boolean;
  /** Which values the owner changed (set by `mergeSiteStyles`). */
  changed?: { light: boolean; dark: boolean };
}

export interface SiteText {
  key: SiteTextKey;
  name: string;
  /** A length: `52px`, or the theme's own `clamp(...)`. */
  size: string;
  weight: string;
  /** Letter spacing in em: `0.12em`. */
  tracking: string;
  /** Line height as a number: `1.25`. */
  leading: string;
  caps: boolean;
}

export interface SiteStyles {
  colors: SiteColor[];
  text: SiteText[];
  gaps: Record<SiteGapKey, string>;
}

const TEXT_NAMES: Record<SiteTextKey, string> = {
  display: "Display",
  title: "Title",
  subtitle: "Subtitle",
  body: "Body",
  small: "Small",
  label: "Label",
};
const COLOR_NAMES: Record<string, [string, string]> = {
  main: ["Main", "headings, buttons"],
  accent: ["Accent", "small labels, links"],
  text: ["Text", "paragraphs"],
  soft: ["Soft background", "grey bands"],
  background: ["Background", "all pages"],
};

/** The values of a site whose theme says nothing (and the shape every theme's list is completed to). */
export const BUILT_IN_SITE_STYLES: SiteStyles = {
  colors: [
    { key: "main", name: "Main", note: "headings, buttons", light: "#1f2937", dark: "#f3f4f6" },
    {
      key: "accent",
      name: "Accent",
      note: "small labels, links",
      light: "#2453e0",
      dark: "#8fb0ff",
    },
    { key: "text", name: "Text", note: "paragraphs", light: "#4b5563", dark: "#d1d5db" },
    { key: "soft", name: "Soft background", note: "grey bands", light: "#f5f5f4", dark: "#1f1f1e" },
    { key: "background", name: "Background", note: "all pages", light: "#ffffff", dark: "#121212" },
  ],
  text: [
    {
      key: "display",
      name: "Display",
      size: "52px",
      weight: "700",
      tracking: "0em",
      leading: "1.15",
      caps: false,
    },
    {
      key: "title",
      name: "Title",
      size: "32px",
      weight: "600",
      tracking: "0em",
      leading: "1.25",
      caps: false,
    },
    {
      key: "subtitle",
      name: "Subtitle",
      size: "20px",
      weight: "600",
      tracking: "0em",
      leading: "1.35",
      caps: false,
    },
    {
      key: "body",
      name: "Body",
      size: "16px",
      weight: "400",
      tracking: "0em",
      leading: "1.7",
      caps: false,
    },
    {
      key: "small",
      name: "Small",
      size: "13px",
      weight: "400",
      tracking: "0em",
      leading: "1.5",
      caps: false,
    },
    {
      key: "label",
      name: "Label",
      size: "12px",
      weight: "600",
      tracking: "0.12em",
      leading: "1.3",
      caps: true,
    },
  ],
  gaps: { s: "12px", m: "24px", l: "48px", xl: "88px" },
};

// ---- checking values ----

const SIZE = /^(?:\d{1,3}(?:\.\d{1,2})?(?:px|rem))$/;
const THEME_SIZE =
  /^(?:\d{1,3}(?:\.\d{1,2})?(?:px|rem)|clamp\(\d{1,3}px, ?\d{1,2}(?:\.\d{1,2})?vw, ?\d{1,3}px\))$/;
const WEIGHT = /^[1-9]00$/;
const TRACKING = /^-?(?:0|0?\.\d{1,3}|1)em$/;
const LEADING = /^(?:0\.[89]\d?|[1-2](?:\.\d{1,2})?|3)$/;
const GAP = /^\d{1,3}px$/;
const KEY = /^[a-z][a-z0-9-]{0,19}$/;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} '&-]{0,29}$/u;
const VARIABLE = /^--[a-z][a-z0-9-]{0,39}$/;

const text = (v: unknown): v is string => typeof v === "string";

/** The `siteStyles` of a theme.json: what a theme says is in it, completed with the built-in values. */
export function checkSiteStyleDefaults(
  raw: unknown,
): { ok: true; styles: SiteStyles } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (raw === null || typeof raw !== "object" || Array.isArray(raw))
    return { ok: false, errors: ['theme.json: "siteStyles" must be an object.'] };
  const input = raw as Record<string, unknown>;
  const styles: SiteStyles = structuredClone(BUILT_IN_SITE_STYLES);

  if (input["colors"] !== undefined) {
    if (!Array.isArray(input["colors"]) || input["colors"].length > 12)
      errors.push('theme.json: "siteStyles.colors" must be a list of at most 12.');
    else
      for (const c of input["colors"] as unknown[]) {
        const item = (c ?? {}) as Record<string, unknown>;
        const key = item["key"];
        if (!text(key) || !KEY.test(key)) {
          errors.push(
            'theme.json: every colour in "siteStyles" needs a short key of small letters.',
          );
          continue;
        }
        if (!isColor(item["light"])) {
          errors.push(`theme.json: the colour "${key}" needs a "light" colour.`);
          continue;
        }
        if (item["dark"] !== undefined && !isColor(item["dark"])) {
          errors.push(`theme.json: the dark value of "${key}" is not a colour.`);
          continue;
        }
        if (
          item["variable"] !== undefined &&
          !(text(item["variable"]) && VARIABLE.test(item["variable"]))
        ) {
          errors.push(`theme.json: the variable of "${key}" must look like --name.`);
          continue;
        }
        const [defaultName, defaultNote] = COLOR_NAMES[key] ?? [key, ""];
        const color: SiteColor = {
          key,
          name: text(item["name"]) && NAME.test(item["name"]) ? item["name"] : defaultName,
          note: text(item["note"]) ? item["note"].slice(0, 40) : defaultNote,
          light: item["light"] as string,
          dark: (item["dark"] as string | undefined) ?? null,
          ...(item["variable"] ? { variable: item["variable"] as string } : {}),
        };
        const at = styles.colors.findIndex((x) => x.key === key);
        if (at >= 0) styles.colors[at] = color;
        else styles.colors.push(color);
      }
  }
  if (input["text"] !== undefined) {
    if (input["text"] === null || typeof input["text"] !== "object" || Array.isArray(input["text"]))
      errors.push('theme.json: "siteStyles.text" must be an object of text styles.');
    else
      for (const [key, value] of Object.entries(input["text"] as Record<string, unknown>)) {
        const at = styles.text.findIndex((t) => t.key === key);
        if (at < 0) {
          errors.push(`theme.json: "${key}" is not a text style (${SITE_TEXT_KEYS.join(", ")}).`);
          continue;
        }
        const problem = checkTextValues(value, THEME_SIZE);
        if (problem.error !== null)
          errors.push(`theme.json: the text style "${key}": ${problem.error}`);
        else styles.text[at] = { ...styles.text[at]!, ...problem.values };
      }
  }
  if (input["gaps"] !== undefined) {
    const gaps = input["gaps"] as Record<string, unknown>;
    if (gaps === null || typeof gaps !== "object" || Array.isArray(gaps))
      errors.push('theme.json: "siteStyles.gaps" must name s, m, l and xl.');
    else
      for (const [key, value] of Object.entries(gaps)) {
        if (!(SITE_GAP_KEYS as readonly string[]).includes(key) || !text(value) || !GAP.test(value))
          errors.push(`theme.json: the spacing size "${key}" must be one of s, m, l, xl, in px.`);
        else styles.gaps[key as SiteGapKey] = value;
      }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, styles };
}

/** The values of one text style that are given and right, or the first thing that is wrong. */
function checkTextValues(
  raw: unknown,
  size: RegExp,
): { values: Partial<SiteText>; error: null } | { values: null; error: string } {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw))
    return { values: null, error: "it must be an object." };
  const v = raw as Record<string, unknown>;
  const values: Partial<SiteText> = {};
  if (v["size"] !== undefined) {
    if (!text(v["size"]) || !size.test(v["size"]))
      return { values: null, error: "the size must be in px, like 52px." };
    values.size = v["size"];
  }
  if (v["weight"] !== undefined) {
    if (!text(v["weight"]) || !WEIGHT.test(v["weight"]))
      return { values: null, error: "the weight must be 100 to 900." };
    values.weight = v["weight"];
  }
  if (v["tracking"] !== undefined) {
    if (!text(v["tracking"]) || !TRACKING.test(v["tracking"]))
      return {
        values: null,
        error: "the letter spacing must be in em, from -1em to 1em, like 0.12em.",
      };
    values.tracking = v["tracking"];
  }
  if (v["leading"] !== undefined) {
    if (!text(v["leading"]) || !LEADING.test(v["leading"]))
      return { values: null, error: "the line height must be a number from 0.8 to 3." };
    values.leading = v["leading"];
  }
  if (v["caps"] !== undefined) {
    if (typeof v["caps"] !== "boolean")
      return { values: null, error: "capitals must be yes or no." };
    values.caps = v["caps"];
  }
  return { values, error: null };
}

// ---- the owner's changes ----

/** What the owner changed; everything else is the theme's. */
export interface SiteStyleChanges {
  /** By colour key: the new light and dark values (either may be left out). */
  colors: Record<string, { light?: string; dark?: string }>;
  /** Colours the owner added. */
  own: { key: string; name: string; light: string; dark?: string }[];
  text: Partial<Record<SiteTextKey, Partial<Omit<SiteText, "key" | "name">>>>;
  gaps: Partial<Record<SiteGapKey, string>>;
}

export const NO_SITE_STYLE_CHANGES: SiteStyleChanges = { colors: {}, own: [], text: {}, gaps: {} };

/** What a stored value means; anything damaged is left out, value by value. */
export function readSiteStyleChanges(raw: unknown): SiteStyleChanges {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      value = null;
    }
  }
  const out: SiteStyleChanges = structuredClone(NO_SITE_STYLE_CHANGES);
  if (!value || typeof value !== "object") return out;
  const v = value as Record<string, unknown>;
  for (const [key, c] of Object.entries((v["colors"] ?? {}) as Record<string, unknown>)) {
    if (!KEY.test(key) || !c || typeof c !== "object") continue;
    const item = c as Record<string, unknown>;
    const kept: { light?: string; dark?: string } = {};
    if (isColor(item["light"])) kept.light = item["light"];
    if (isColor(item["dark"])) kept.dark = item["dark"];
    if (kept.light || kept.dark) out.colors[key] = kept;
  }
  if (Array.isArray(v["own"]))
    for (const c of (v["own"] as unknown[]).slice(0, MAX_OWN_COLORS)) {
      const item = (c ?? {}) as Record<string, unknown>;
      if (
        text(item["key"]) &&
        KEY.test(item["key"]) &&
        text(item["name"]) &&
        NAME.test(item["name"]) &&
        isColor(item["light"])
      )
        out.own.push({
          key: item["key"],
          name: item["name"],
          light: item["light"],
          ...(isColor(item["dark"]) ? { dark: item["dark"] } : {}),
        });
    }
  for (const [key, t] of Object.entries((v["text"] ?? {}) as Record<string, unknown>)) {
    if (!(SITE_TEXT_KEYS as readonly string[]).includes(key)) continue;
    const checked = checkTextValues(t, SIZE);
    if (checked.error === null && Object.keys(checked.values).length > 0)
      out.text[key as SiteTextKey] = checked.values;
  }
  for (const [key, g] of Object.entries((v["gaps"] ?? {}) as Record<string, unknown>))
    if ((SITE_GAP_KEYS as readonly string[]).includes(key) && text(g) && GAP.test(g))
      out.gaps[key as SiteGapKey] = g;
  return out;
}

/** The site styles in use: the theme's, with the owner's changes over them. */
export function mergeSiteStyles(defaults: SiteStyles, changes: SiteStyleChanges): SiteStyles {
  const colors = defaults.colors.map((c) => {
    const change = changes.colors[c.key];
    return change
      ? {
          ...c,
          light: change.light ?? c.light,
          dark: change.dark ?? c.dark,
          changed: { light: Boolean(change.light), dark: Boolean(change.dark) },
        }
      : c;
  });
  for (const own of changes.own)
    if (!colors.some((c) => c.key === own.key))
      colors.push({
        key: own.key,
        name: own.name,
        note: "",
        light: own.light,
        dark: own.dark ?? null,
        own: true,
      });
  return {
    colors,
    text: defaults.text.map((t) => ({ ...t, ...(changes.text[t.key] ?? {}) })),
    gaps: { ...defaults.gaps, ...changes.gaps },
  };
}

/** A px size as it grows with the screen: large sizes shrink on phones the way a theme's own `clamp()` does. */
export function fluidSize(size: string): string {
  const px = /^(\d{1,3}(?:\.\d{1,2})?)px$/.exec(size);
  if (!px) return size;
  const n = Number(px[1]);
  if (n < 24) return size;
  const least = Math.max(16, Math.round(n * 0.56));
  return `clamp(${least}px, ${Math.round((n / 11.7) * 100) / 100}vw, ${n}px)`;
}

/**
 * The CSS of the site styles in use: every colour, text style and spacing size as a variable on :root, and the dark
 * colours under dark mode. The theme's CSS and block styles read these, so a change shows on every page at once.
 */
export function siteStylesToCss(styles: SiteStyles): string {
  const light: string[] = [];
  const dark: string[] = [];
  for (const c of styles.colors) {
    if (c.variable && !c.own) {
      // A theme colour lives in the theme's own variable (it may follow the owner's main colour, or change in dark
      // mode by the theme's rules): the site name points at it, and only what the owner changed is written over it.
      light.push(`--oks-c-${c.key}:var(${c.variable})`);
      if (c.changed?.light) light.push(`${c.variable}:${c.light}`);
      if (c.changed?.dark && c.dark) dark.push(`${c.variable}:${c.dark}`);
    } else {
      light.push(`--oks-c-${c.key}:${c.light}`);
      dark.push(`--oks-c-${c.key}:${c.dark ?? c.light}`);
    }
  }
  for (const t of styles.text) {
    light.push(`--oks-t-${t.key}-size:${fluidSize(t.size)}`);
    light.push(`--oks-t-${t.key}-weight:${t.weight}`);
    light.push(`--oks-t-${t.key}-tracking:${t.tracking}`);
    light.push(`--oks-t-${t.key}-leading:${t.leading}`);
    light.push(`--oks-t-${t.key}-case:${t.caps ? "uppercase" : "none"}`);
  }
  for (const key of SITE_GAP_KEYS) light.push(`--oks-gap-${key}:${styles.gaps[key]}`);
  const rules = [`:root{${light.join(";")}}`];
  if (dark.length > 0) rules.push(`:root[data-theme="dark"]{${dark.join(";")}}`);
  return rules.join("\n");
}

/**
 * Checks the owner's changes as sent (the whole set). Returns null when all is right, or the first wrong value named in
 * plain words, with the field it belongs to.
 */
export function checkSiteStyleInput(input: unknown): { field: string; message: string } | null {
  if (input === null || typeof input !== "object" || Array.isArray(input))
    return { field: "", message: "The site styles were not understood." };
  const v = input as Record<string, unknown>;
  for (const [key, c] of Object.entries((v["colors"] ?? {}) as Record<string, unknown>)) {
    const item = (c ?? {}) as Record<string, unknown>;
    if (!KEY.test(key))
      return { field: "colors", message: `"${key}" is not a colour of the site.` };
    for (const side of ["light", "dark"] as const)
      if (item[side] !== undefined && !isColor(item[side]))
        return { field: `colors.${key}.${side}`, message: "Choose a colour as #, like #2a6f4f." };
  }
  if (v["own"] !== undefined) {
    if (!Array.isArray(v["own"]) || v["own"].length > MAX_OWN_COLORS)
      return {
        field: "own",
        message: `A site may add at most ${MAX_OWN_COLORS} colours of its own.`,
      };
    const keys = new Set<string>();
    for (const c of v["own"] as unknown[]) {
      const item = (c ?? {}) as Record<string, unknown>;
      if (!text(item["name"]) || !NAME.test(item["name"]))
        return { field: "own", message: "Give the colour a short name of letters and digits." };
      if (
        !text(item["key"]) ||
        !KEY.test(item["key"]) ||
        keys.has(item["key"]) ||
        (SITE_COLOR_KEYS as readonly string[]).includes(item["key"])
      )
        return { field: "own", message: `The colour "${item["name"]}" needs its own short key.` };
      keys.add(item["key"]);
      if (!isColor(item["light"]))
        return { field: "own", message: `Choose a colour for "${item["name"]}".` };
      if (item["dark"] !== undefined && !isColor(item["dark"]))
        return { field: "own", message: `The dark value of "${item["name"]}" is not a colour.` };
    }
  }
  for (const [key, t] of Object.entries((v["text"] ?? {}) as Record<string, unknown>)) {
    if (!(SITE_TEXT_KEYS as readonly string[]).includes(key))
      return { field: "text", message: `"${key}" is not a text style.` };
    const checked = checkTextValues(t, SIZE);
    if (checked.error !== null)
      return {
        field: `text.${key}`,
        message: `${TEXT_NAMES[key as SiteTextKey]}: ${checked.error}`,
      };
  }
  for (const [key, g] of Object.entries((v["gaps"] ?? {}) as Record<string, unknown>))
    if (!(SITE_GAP_KEYS as readonly string[]).includes(key) || !text(g) || !GAP.test(g))
      return { field: `gaps.${key}`, message: "A spacing size is a number of px, like 24px." };
  return null;
}

/** The colour as #rrggbb when it is one (for the colour picker), else null. */
export function hexOf(value: string): string | null {
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  const m = /^rgba?\(\s*(\d{1,3})[, ]\s*(\d{1,3})[, ]\s*(\d{1,3})/.exec(v);
  return m
    ? `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`
    : null;
}

/** The contrast of two #rrggbb colours (WCAG), from 1 to 21. */
export function contrastOf(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const [r, g, bl] = n.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [
      number,
      number,
      number,
    ];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
