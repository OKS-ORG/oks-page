// Where a layout shows (step 337, board builder-site-parts, BUILDER-FLOW sections 2 and 3). A theme's layouts are found
// by name (`layoutCandidates`); on top of that the owner may give a layout rules: "Show on" (whole site, all posts, all
// of a kind, a category, a tag, a writer, chosen pages) and "Except" (the same kinds). When two layouts match, the more
// specific one wins: chosen pages beat a category or tag, which beat a writer, which beats a kind, which beats the whole
// site. A page's own chosen layout still wins over every rule. A part (a header, a footer) may be a variant of another
// ("Header · on the photo" replaces "header" where its rules match), and a header may stick to the top of the screen.
// A popup (step 338, board builder-popup) is a part named "popup-…" that opens over the pages its rules fit; when,
// how often, between which dates and whether on phones is kept with its rules.
// The rules of a theme's layouts are kept in the site setting `layout-rules:<themeId>`, so a theme update never touches
// them and they come back with the theme. The list of rule kinds is open: more kinds can be added here later.
import type { SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";
import { loadThemeVersion } from "./theme-install.js";
import type { DrawNode, PageKind, ThemeLayouts } from "./theme-layouts.js";
import { layoutCandidates, pickLayout } from "./theme-layouts.js";

/** The rule kinds, with how specific each is (a higher number wins). */
export const RULE_KINDS = {
  site: 10,
  posts: 20,
  type: 20,
  author: 30,
  category: 40,
  tag: 40,
  page: 50,
} as const;
export type RuleKind = keyof typeof RULE_KINDS;

export interface LayoutRule {
  kind: RuleKind;
  /** The content type, the category or tag address word, the writer's id or the page's id; none for site and posts. */
  value?: string;
}

export interface LayoutPlace {
  show: LayoutRule[];
  except: LayoutRule[];
  /** For a part made as a variant: the part it takes the place of ("header"). */
  replaces?: string;
  /** For a header: stay at the top of the screen when scrolling, and grow smaller while scrolled. */
  options?: { sticky?: boolean; shrink?: boolean };
  /** For a page layout: listed in the New page window as a template. */
  offer?: boolean;
  /** For a popup (a part named "popup-…"): when, how often and where it opens. */
  popup?: PopupSettings;
}

/** When a popup opens. The list is open: more ways can be added here later. */
export const POPUP_OPENS = ["time", "scroll", "leave", "click"] as const;
export type PopupOpen = (typeof POPUP_OPENS)[number];
export const POPUP_SECONDS = [3, 8, 15, 30] as const;
export const POPUP_OFTEN = ["once", "day", "visit"] as const;
export type PopupOften = (typeof POPUP_OFTEN)[number];

export interface PopupSettings {
  /** Off: never shown, whatever the rules say. */
  on: boolean;
  /** After some time, after scrolling half way down, when the mouse leaves the page (computers), or from a link. */
  open: PopupOpen;
  seconds: number;
  /** Once for each visitor, at most once a day, or on every visit. */
  often: PopupOften;
  /** First and last day (YYYY-MM-DD, the visitor's own calendar), both included. */
  from?: string;
  to?: string;
  /** Shown on phones too, as a bar at the bottom. */
  phone: boolean;
}

/** A new popup: off, after 8 seconds, once, on phones too. */
export const POPUP_START: PopupSettings = {
  on: false,
  open: "time",
  seconds: 8,
  often: "once",
  phone: true,
};

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** A popup's settings, cleaned; anything unknown falls back to the start values. */
export function checkPopup(raw: unknown): PopupSettings {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const open = POPUP_OPENS.find((o) => o === r["open"]) ?? POPUP_START.open;
  const seconds = POPUP_SECONDS.find((n) => n === r["seconds"]) ?? POPUP_START.seconds;
  const often = POPUP_OFTEN.find((o) => o === r["often"]) ?? POPUP_START.often;
  const out: PopupSettings = {
    on: r["on"] === true,
    open,
    seconds,
    often,
    phone: r["phone"] !== false,
  };
  const from = typeof r["from"] === "string" && DAY.test(r["from"]) ? r["from"] : undefined;
  const to = typeof r["to"] === "string" && DAY.test(r["to"]) ? r["to"] : undefined;
  if (from) out.from = from;
  if (to && (!from || to >= from)) out.to = to;
  return out;
}

/** A popup's own name: "popup-christmas-orders". */
export const isPopupName = (name: string) => name.startsWith("popup-");

/** The rules of a theme's layouts, by layout key ("templates/single", "parts/header-photo"). */
export type LayoutRules = Record<string, LayoutPlace>;

/** What is known about the page being drawn, for the rules. */
export interface PageFacts {
  /** The entry's id, for "chosen pages". */
  id?: string;
  /** The entry's categories and tags, as "category/recipes" and "tag/bread". On an archive page: its own term. */
  terms?: string[];
  /** The writer's id. */
  author?: string;
}

export const MAX_RULES = 20;
const KEY = /^(templates|parts)\/[a-z0-9][a-z0-9-]{0,63}$/;
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
const VALUE = /^[A-Za-z0-9][A-Za-z0-9_/-]{0,99}$/;
export const layoutRulesKey = (themeId: string) => `layout-rules:${themeId}`;

const ruleOf = (raw: unknown): LayoutRule | null => {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const kind = r["kind"];
  if (typeof kind !== "string" || !Object.hasOwn(RULE_KINDS, kind)) return null;
  if (kind === "site" || kind === "posts") return { kind };
  const value = r["value"];
  if (typeof value !== "string" || !VALUE.test(value)) return null;
  return { kind: kind as RuleKind, value };
};

const rulesOf = (raw: unknown): LayoutRule[] => {
  if (!Array.isArray(raw)) return [];
  const out: LayoutRule[] = [];
  for (const item of raw) {
    const rule = ruleOf(item);
    if (
      rule &&
      out.length < MAX_RULES &&
      !out.some((o) => o.kind === rule.kind && o.value === rule.value)
    )
      out.push(rule);
  }
  return out;
};

/** One layout's rules, cleaned: unknown kinds and bad values are left out. */
export function checkPlace(raw: unknown): LayoutPlace {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const place: LayoutPlace = { show: rulesOf(r["show"]), except: rulesOf(r["except"]) };
  if (typeof r["replaces"] === "string" && NAME.test(r["replaces"])) place.replaces = r["replaces"];
  const o = r["options"];
  if (o && typeof o === "object") {
    const sticky = (o as Record<string, unknown>)["sticky"] === true;
    const shrink = sticky && (o as Record<string, unknown>)["shrink"] === true;
    if (sticky) place.options = shrink ? { sticky, shrink } : { sticky };
  }
  if (typeof r["offer"] === "boolean") place.offer = r["offer"];
  if (r["popup"] && typeof r["popup"] === "object") place.popup = checkPopup(r["popup"]);
  return place;
}

/** All rules of a theme, cleaned. */
export function checkRules(raw: unknown): LayoutRules {
  const out: LayoutRules = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>))
    if (KEY.test(key)) out[key] = checkPlace(value);
  return out;
}

/** True when one rule fits the page. */
function fits(rule: LayoutRule, page: PageKind, facts: PageFacts): boolean {
  const entry = page.kind === "entry" ? page : null;
  switch (rule.kind) {
    case "site":
      return true;
    case "posts":
      return entry?.type === "post";
    case "type":
      return entry?.type === rule.value || (page.kind === "type-list" && page.type === rule.value);
    case "category":
      return (facts.terms ?? []).includes(`category/${rule.value}`);
    case "tag":
      return (facts.terms ?? []).includes(`tag/${rule.value}`);
    case "author":
      return entry !== null && facts.author === rule.value;
    case "page":
      return entry !== null && facts.id === rule.value;
  }
}

/**
 * How well a layout's rules fit the page: 0 when they do not (no "Show on" rule fits, or an "Except" rule does), else
 * the most specific fitting rule's number. A layout without "Show on" rules is not placed by rules: null.
 */
export function ruleScore(
  place: LayoutPlace | undefined,
  page: PageKind,
  facts: PageFacts,
): number | null {
  if (!place || place.show.length === 0) return null;
  if (place.except.some((r) => fits(r, page, facts))) return 0;
  let best = 0;
  for (const rule of place.show)
    if (fits(rule, page, facts)) best = Math.max(best, RULE_KINDS[rule.kind]);
  return best;
}

/** The layout names to try for a page, with the rules: the page's own choice, then the best rule, then by name. */
export function ruledCandidates(
  layouts: ThemeLayouts & { rules?: LayoutRules },
  page: PageKind,
  facts: PageFacts,
): string[] {
  const named = layoutCandidates(page);
  const rules = layouts.rules ?? {};
  const chosen = page.kind === "entry" && page.chosen ? page.chosen : null;
  let winner: string | null = null;
  let best = 0;
  for (const name of Object.keys(layouts.templates).sort()) {
    const score = ruleScore(rules[`templates/${name}`], page, facts) ?? 0;
    if (score > best) {
      best = score;
      winner = name;
    }
  }
  const out: string[] = [];
  const add = (name: string | null) => {
    if (name && !out.includes(name)) out.push(name);
  };
  add(chosen);
  add(winner);
  for (const name of named) {
    // A layout whose rules say "not here" is passed over, unless the page chose it itself.
    if (name !== chosen && ruleScore(rules[`templates/${name}`], page, facts) === 0) continue;
    add(name);
  }
  return out;
}

const STICKY = (place: LayoutPlace | undefined) =>
  place?.options?.sticky ? (place.options.shrink ? "sticky-shrink" : "sticky") : null;

/**
 * The parts as this page draws them: each part is replaced by its best-fitting variant; a part whose rules say "not
 * here" (and has no fitting variant) draws nothing; a sticky header is wrapped in a section that stays at the top.
 */
export function partsFor(
  layouts: ThemeLayouts & { rules?: LayoutRules },
  page: PageKind,
  facts: PageFacts,
): Record<string, DrawNode[]> {
  const rules = layouts.rules ?? {};
  const out: Record<string, DrawNode[]> = { ...layouts.parts };
  const wrap = (name: string, nodes: DrawNode[]): DrawNode[] => {
    const sticky = STICKY(rules[`parts/${name}`]);
    return sticky
      ? [{ kind: "site", type: "section", props: { name: sticky, tag: "div" }, children: nodes }]
      : nodes;
  };
  for (const base of Object.keys(layouts.parts)) {
    if (isPopupName(base)) continue;
    if (rules[`parts/${base}`]?.replaces) continue;
    let pick: string | null = null;
    let best = 0;
    const own = ruleScore(rules[`parts/${base}`], page, facts);
    if (own === null) {
      pick = base;
      best = 1;
    } else if (own > 0) {
      pick = base;
      best = own;
    }
    for (const name of Object.keys(layouts.parts).sort()) {
      if (rules[`parts/${name}`]?.replaces !== base) continue;
      const score = ruleScore(rules[`parts/${name}`], page, facts) ?? 0;
      if (score > best) {
        best = score;
        pick = name;
      }
    }
    out[base] = pick ? wrap(pick, layouts.parts[pick]!) : [];
  }
  return out;
}

/** The layout and parts a page is drawn with, or null when the theme has no layout for it. */
export function planLayout(
  layouts: (ThemeLayouts & { rules?: LayoutRules }) | null,
  page: PageKind,
  facts: PageFacts = {},
): { layout: DrawNode[]; parts: Record<string, DrawNode[]> } | null {
  if (!layouts) return null;
  // What the page says about itself: an entry its id, an archive its own category or tag.
  facts = {
    ...(page.kind === "entry" && page.id ? { id: page.id } : {}),
    ...(page.kind === "archive" && page.slug ? { terms: [`${page.termKind}/${page.slug}`] } : {}),
    ...facts,
  };
  const layout = pickLayout(layouts, ruledCandidates(layouts, page, facts));
  return layout
    ? {
        layout: [...layout, ...popupsFor(layouts, page, facts)],
        parts: partsFor(layouts, page, facts),
      }
    : null;
}

/**
 * The popups that may open on a page: each popup that is on and whose rules fit, as a "popup" block holding its own
 * blocks. A popup without rules shows nowhere. The dates and how often are left to the visitor's browser, so a page
 * kept in the cache stays right.
 */
export function popupsFor(
  layouts: ThemeLayouts & { rules?: LayoutRules },
  page: PageKind,
  facts: PageFacts,
): DrawNode[] {
  const rules = layouts.rules ?? {};
  const out: DrawNode[] = [];
  for (const name of Object.keys(layouts.parts).sort()) {
    if (!isPopupName(name)) continue;
    const place = rules[`parts/${name}`];
    if (!place?.popup?.on || (ruleScore(place, page, facts) ?? 0) <= 0) continue;
    const p = place.popup;
    out.push({
      kind: "site",
      type: "popup",
      props: {
        name,
        open: p.open,
        seconds: p.seconds,
        often: p.often,
        phone: p.phone,
        ...(p.from ? { from: p.from } : {}),
        ...(p.to ? { to: p.to } : {}),
      },
      children: layouts.parts[name]!,
    });
  }
  return out;
}

/** True when any rule needs the page's categories, tags or writer (so they are read only when needed). */
export function rulesNeedFacts(rules: LayoutRules | undefined): boolean {
  return Object.values(rules ?? {}).some((p) =>
    [...p.show, ...p.except].some(
      (r) => r.kind !== "site" && r.kind !== "posts" && r.kind !== "type",
    ),
  );
}

/** The rules of a theme's layouts. */
export async function loadLayoutRules(
  runner: SqlRunner,
  siteId: string,
  themeId: string,
): Promise<LayoutRules> {
  const rows = await runner.all(
    `select "value" from "settings" where "site_id" = ? and "key" = ?`,
    [siteId, layoutRulesKey(themeId)],
  );
  if (!rows[0]) return {};
  let raw: unknown = rows[0]["value"];
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return checkRules(raw);
}

/** A page's categories, tags and writer, for the rules. */
export async function loadPageFacts(runner: SqlRunner, entryId: string): Promise<PageFacts> {
  const [entry, terms] = await Promise.all([
    runner.all(`select "author_id" from "entries" where "id" = ?`, [entryId]),
    runner.all(
      `select x."key", t."slug" from "entry_terms" et join "terms" t on t."id" = et."term_id"
        join "taxonomies" x on x."id" = t."taxonomy_id" where et."entry_id" = ?`,
      [entryId],
    ),
  ]);
  const author = entry[0]?.["author_id"];
  return {
    id: entryId,
    terms: terms.map((t) => `${String(t["key"])}/${String(t["slug"])}`),
    ...(typeof author === "string" ? { author } : {}),
  };
}

export type LayoutRulesResult =
  { ok: true; rules: LayoutRules } | { ok: false; code: "forbidden" | "invalid"; message: string };

/** Saves one layout's rules (an empty place removes them). Needs `themes.manage`. */
export async function saveLayoutPlace(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  themeId: string,
  key: string,
  raw: unknown,
): Promise<LayoutRulesResult> {
  if (!actor.can("themes.manage"))
    return { ok: false, code: "forbidden", message: "You may not change the site design." };
  if (!KEY.test(key)) return { ok: false, code: "invalid", message: "That layout does not exist." };
  const rules = await loadLayoutRules(runner, siteId, themeId);
  const place = checkPlace(raw);
  if (key.startsWith("templates/")) delete place.options;
  if (key.startsWith("parts/")) delete place.offer;
  if (!key.startsWith("parts/popup-")) delete place.popup;
  else delete place.options;
  if (place.replaces && (!key.startsWith("parts/") || place.replaces === key.slice(6)))
    delete place.replaces;
  if (
    place.show.length + place.except.length === 0 &&
    !place.replaces &&
    !place.options &&
    !place.offer &&
    !place.popup
  )
    delete rules[key];
  else rules[key] = place;
  await runner.all(
    `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, 1, ?)
     on conflict ("site_id", "key") do update set "value" = excluded."value", "revision" = "settings"."revision" + 1, "updated_at" = excluded."updated_at"`,
    [siteId, layoutRulesKey(themeId), JSON.stringify(rules), new Date()],
  );
  return { ok: true, rules };
}

/** The layout names a theme uses for kinds of page by itself; any other page layout is one pages can choose. */
const USUAL =
  /^(index|page|single|archive|home|front-page|search|category|tag|404)$|^(single|list|page)-/;

/** A page template offered in the New page window: made by the owner, or the theme's own. */
export interface OfferedTemplate {
  name: string;
  title: string;
  from: "you" | "theme";
}

/**
 * The page templates offered for new pages (step 337, BUILDER-FLOW section 4): the owner's named layouts and the theme's
 * own choosable page layouts, unless the owner switched "Offer for new pages" off in Site parts.
 */
export async function offeredTemplates(
  runner: SqlRunner,
  siteId: string,
): Promise<OfferedTemplate[]> {
  const active = await runner.all(
    `select "id" from "themes" where "site_id" = ? and "is_active" = ? and "source" = 'runtime'`,
    [siteId, true],
  );
  if (!active[0]) return [];
  const themeId = String(active[0]["id"]);
  const [mine, found, rules] = await Promise.all([
    runner.all(
      `select "template_key", "name" from "theme_overrides"
        where "theme_id" = ? and "kind" = 'owner-made' and "template_key" like 'templates/custom-%'`,
      [themeId],
    ),
    loadThemeVersion(runner, siteId, themeId),
    loadLayoutRules(runner, siteId, themeId),
  ]);
  const out: OfferedTemplate[] = [
    ...mine.map((r) => ({
      name: String(r["template_key"]).slice("templates/".length),
      title: String(r["name"]),
      from: "you" as const,
    })),
    ...(found?.version.templates ?? [])
      .filter((t) => !USUAL.test(t.name))
      .map((t) => ({ name: t.name, title: t.title, from: "theme" as const })),
  ];
  return out
    .filter((t) => rules[`templates/${t.name}`]?.offer !== false)
    .sort((a, b) => a.title.localeCompare(b.title));
}
