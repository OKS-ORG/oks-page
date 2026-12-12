// The words of the Insights screens: how a number changed, the names of devices and countries, where visitors came from,
// and the three pages worth a look. Kept apart from the screen so they can be tested on their own.
import type { PageInsight, Pair, SourceInsight } from "@oks-page/core";

export const number = (n: number): string => n.toLocaleString("en-GB");

export type Trend = "up" | "down" | "same" | "new" | "none";

/** How a number changed against the days before: up or down by a whole percent, the same, new, or nothing at all. */
export function change(p: Pair): { trend: Trend; words: string; pct: number } {
  if (p.now === 0 && p.before === 0) return { trend: "none", words: "", pct: 0 };
  if (p.before === 0) return { trend: "new", words: "New", pct: 100 };
  const pct = Math.round(((p.now - p.before) / p.before) * 100);
  if (pct === 0) return { trend: "same", words: "Same", pct: 0 };
  return {
    trend: pct > 0 ? "up" : "down",
    words: `${pct > 0 ? "↑" : "↓"} ${Math.abs(pct)}%`,
    pct,
  };
}

/** A page's change for its trend line: small moves (under 5%) read "Steady". */
export function pageChange(p: PageInsight): { trend: Trend; words: string } {
  const c = change({ now: p.views, before: p.before });
  if ((c.trend === "up" || c.trend === "down") && Math.abs(c.pct) < 5)
    return { trend: "same", words: "Steady" };
  if (c.trend === "same") return { trend: "same", words: "Steady" };
  if (c.trend === "new") return { trend: "new", words: "New" };
  return c;
}

const DEVICE_WORDS: Record<string, string> = {
  mobile: "Phone",
  desktop: "Computer",
  tablet: "Tablet",
};
export const deviceName = (key: string): string => DEVICE_WORDS[key] ?? key;

const regions = (() => {
  try {
    return new Intl.DisplayNames(["en-GB"], { type: "region" });
  } catch {
    return null;
  }
})();
/** "PT" → "Portugal"; an unknown code stays as it is. */
export function countryName(code: string): string {
  try {
    return regions?.of(code) ?? code;
  } catch {
    return code;
  }
}

/** What a source is called in the lists. */
export function sourceName(s: SourceInsight): string {
  if (s.kind === "direct") return "Typed the address";
  return s.key;
}

/** The page's own name: its page or post's title, "Home page" for "/", else the address. */
export function pageName(p: PageInsight): string {
  if (p.entry?.title) return p.entry.title;
  return p.path === "/" ? "Home page" : p.path;
}

export const kindWord = (p: PageInsight): string =>
  p.entry?.type === "post"
    ? "Post"
    : p.entry?.type === "page"
      ? "Page"
      : p.entry
        ? "Content"
        : "Address";

/**
 * The three pages the Pages and posts tab points at: the one that rose the most, the most visited, and the one that
 * fell the most. Each is null when no page fits (a page is shown once at most).
 */
export function highlights(pages: PageInsight[]): {
  rising: PageInsight | null;
  top: PageInsight | null;
  falling: PageInsight | null;
} {
  const rising =
    [...pages]
      .filter((p) => p.views > p.before && p.views >= 2)
      .sort((a, b) => b.views - b.before - (a.views - a.before))[0] ?? null;
  const top = pages.find((p) => p !== rising && p.views > 0) ?? null;
  const falling =
    [...pages]
      .filter((p) => p !== rising && p !== top && p.before > p.views && p.before >= 2)
      .sort((a, b) => b.before - b.views - (a.before - a.views))[0] ?? null;
  return { rising, top, falling };
}

/** "10 Nov to 9 Dec" for the days of a range (UTC). */
export function rangeWords(first: string, last: string): string {
  const f = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${f.format(Date.parse(`${first}T12:00:00Z`))} to ${f.format(Date.parse(`${last}T12:00:00Z`))}`;
}
