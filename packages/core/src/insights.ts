// What the Insights screens show (insights.html, insights-pages.html, insights-search.html), from the counts the site keeps
// (statistics.ts: daily totals without cookies; search-stats.ts: the words searched on the site). Every number has the same
// number of days before it to compare with. Nothing here is personal: these are totals per day.
import type { SqlRunner } from "@oks-page/db";
import { loadReadingSettings } from "./reading-settings.js";
import { statDayOf } from "./statistics.js";

const DAY = 24 * 60 * 60 * 1000;
/** The days a report may cover. */
export const INSIGHT_RANGES = [7, 30, 90] as const;
/** The days of each page's trend: the last 14 whole days, then today (which is still going). */
export const TREND_DAYS = 15;
const MOST_PAGES = 500;
const MOST_SOURCES = 8;
const MOST_TERMS = 200;

/** A number now and over the same number of days before. */
export interface Pair {
  now: number;
  before: number;
}

export interface PageInsight {
  /** The address that was visited ("/menu"). */
  path: string;
  views: number;
  /** Views over the days before. */
  before: number;
  /** Views on each of the last 14 days and today, oldest first. */
  trend: number[];
  /** The page or post at that address, when there is one. */
  entry: { id: string; title: string; type: string } | null;
}

export interface SourceInsight {
  /** "search" for a search engine, "site" for another site, "direct" for people who typed the address or used a bookmark. */
  kind: "search" | "site" | "direct";
  /** The engine's name or the site's host; "" for direct. */
  key: string;
  visitors: number;
}

export interface Insights {
  days: number;
  /** Every day of the range, oldest first, with the day the same distance before it. */
  series: { day: string; visitors: number; views: number; beforeVisitors: number }[];
  visitors: Pair;
  views: Pair;
  /** Visitors who came from a search engine. */
  fromSearch: Pair;
  pages: PageInsight[];
  sources: SourceInsight[];
  devices: { key: string; visitors: number }[];
  countries: { key: string; visitors: number }[];
  /** The words searched with the site's own search box (at most the last 90 days: no older ones are kept). */
  siteSearch: {
    days: number;
    searches: Pair;
    terms: { term: string; searches: number; noResults: number }[];
  };
}

const rangeOf = (days: number): number =>
  (INSIGHT_RANGES as readonly number[]).includes(days) ? days : 30;

/** The counts of the last `days` days (7, 30 or 90; else 30), today included, and of the same number of days before. */
export async function loadInsights(
  runner: SqlRunner,
  siteId: string,
  days: number,
  now: number = Date.now(),
): Promise<Insights> {
  const range = rangeOf(days);
  const dayAt = (back: number) => statDayOf(now - back * DAY);
  const start = dayAt(range - 1);
  const first = dayAt(2 * range - 1);
  const trendStart = dayAt(TREND_DAYS - 1);
  const rows = await runner.all(
    `select "day", "kind", "key", "count" from "stats_daily" where "site_id" = ? and "day" >= ?`,
    [siteId, first < trendStart ? first : trendStart],
  );

  const series = new Map<string, { visitors: number; views: number; beforeVisitors: number }>();
  const beforeDay = new Map<string, string>();
  for (let i = range - 1; i >= 0; i--) {
    series.set(dayAt(i), { visitors: 0, views: 0, beforeVisitors: 0 });
    beforeDay.set(dayAt(i + range), dayAt(i));
  }
  const trendIndex = new Map<string, number>();
  for (let i = TREND_DAYS - 1; i >= 0; i--) trendIndex.set(dayAt(i), TREND_DAYS - 1 - i);

  const visitors: Pair = { now: 0, before: 0 };
  const views: Pair = { now: 0, before: 0 };
  const fromSearch: Pair = { now: 0, before: 0 };
  const pages = new Map<string, { views: number; before: number; trend: number[] }>();
  const sources = new Map<string, SourceInsight>();
  const devices = new Map<string, number>();
  const countries = new Map<string, number>();

  for (const r of rows) {
    const day = String(r["day"]);
    const kind = String(r["kind"]);
    const key = String(r["key"]);
    const n = Number(r["count"]);
    const inNow = day >= start;
    const inBefore = !inNow && day >= first;
    if (kind === "page") {
      const page = pages.get(key) ?? { views: 0, before: 0, trend: Array(TREND_DAYS).fill(0) };
      if (inNow) page.views += n;
      if (inBefore) page.before += n;
      const at = trendIndex.get(day);
      if (at !== undefined) page.trend[at] = (page.trend[at] ?? 0) + n;
      pages.set(key, page);
      continue;
    }
    if (!inNow && !inBefore) continue;
    const pair = (p: Pair) => {
      if (inNow) p.now += n;
      else p.before += n;
    };
    if (kind === "visitors") {
      pair(visitors);
      const d = inNow ? series.get(day) : series.get(beforeDay.get(day) ?? "");
      if (d) {
        if (inNow) d.visitors += n;
        else d.beforeVisitors += n;
      }
    } else if (kind === "views") {
      pair(views);
      const d = inNow ? series.get(day) : undefined;
      if (d) d.views += n;
    } else if (kind === "search") {
      pair(fromSearch);
      if (inNow) {
        const s = sources.get(`search:${key}`) ?? { kind: "search", key, visitors: 0 };
        s.visitors += n;
        sources.set(`search:${key}`, s);
      }
    } else if (kind === "referrer" && inNow) {
      const s = sources.get(`site:${key}`) ?? { kind: "site", key, visitors: 0 };
      s.visitors += n;
      sources.set(`site:${key}`, s);
    } else if (kind === "device" && inNow) devices.set(key, (devices.get(key) ?? 0) + n);
    else if (kind === "country" && inNow) countries.set(key, (countries.get(key) ?? 0) + n);
  }

  // People who came from no other site and no search engine typed the address or used a bookmark.
  const counted = [...sources.values()].reduce((s, x) => s + x.visitors, 0);
  const direct = Math.max(0, visitors.now - counted);
  const sourceList = [
    ...sources.values(),
    ...(direct > 0 ? [{ kind: "direct" as const, key: "", visitors: direct }] : []),
  ]
    .sort((a, b) => b.visitors - a.visitors || a.key.localeCompare(b.key))
    .slice(0, MOST_SOURCES);

  const pageList = [...pages]
    .filter(([, p]) => p.views > 0 || p.before > 0)
    .map(([path, p]) => ({ path, ...p }))
    .sort((a, b) => b.views - a.views || b.before - a.before || a.path.localeCompare(b.path))
    .slice(0, MOST_PAGES);
  const entries = await entriesAt(
    runner,
    siteId,
    pageList.map((p) => p.path),
  );

  const byCount = (m: Map<string, number>) =>
    [...m]
      .map(([key, n]) => ({ key, visitors: n }))
      .sort((a, b) => b.visitors - a.visitors || a.key.localeCompare(b.key));

  return {
    days: range,
    series: [...series].map(([day, v]) => ({ day, ...v })),
    visitors,
    views,
    fromSearch,
    pages: pageList.map((p) => ({ ...p, entry: entries.get(p.path) ?? null })),
    sources: sourceList,
    devices: byCount(devices),
    countries: byCount(countries).slice(0, MOST_SOURCES),
    siteSearch: await siteSearchOf(runner, siteId, range, now),
  };
}

/** The page or post at each address: "/" is the home page, any other address is "/" and the entry's slug. */
async function entriesAt(
  runner: SqlRunner,
  siteId: string,
  paths: string[],
): Promise<Map<string, { id: string; title: string; type: string }>> {
  const found = new Map<string, { id: string; title: string; type: string }>();
  if (paths.length === 0) return found;
  const slugs = paths.filter((p) => p !== "/").map((p) => p.replace(/^\//, ""));
  const reading = await loadReadingSettings(runner, siteId);
  const rows = await runner.all(
    `select "id", "title", "type_key", "slug" from "entries"
      where "site_id" = ? and "trashed_at" is null and ("slug" in (${["home", ...slugs].map(() => "?").join(", ")}) or "id" = ?)`,
    [siteId, "home", ...slugs, reading.homePageId ?? ""],
  );
  for (const r of rows) {
    const entry = { id: String(r["id"]), title: String(r["title"]), type: String(r["type_key"]) };
    const slug = String(r["slug"]);
    const home =
      reading.homeShows === "page" &&
      (reading.homePageId ? reading.homePageId === entry.id : slug === "home");
    if (home) found.set("/", entry);
    if (slug && paths.includes(`/${slug}`) && !found.has(`/${slug}`)) found.set(`/${slug}`, entry);
  }
  return found;
}

/** The words searched on the site over the range (at most 90 days), and the searches of the days before. */
async function siteSearchOf(
  runner: SqlRunner,
  siteId: string,
  range: number,
  now: number,
): Promise<Insights["siteSearch"]> {
  const days = Math.min(range, 90);
  const start = statDayOf(now - (days - 1) * DAY);
  const first = statDayOf(now - (2 * days - 1) * DAY);
  const terms = await runner.all(
    `select "term", sum("searches") as "s", sum("no_results") as "z" from "search_terms"
      where "site_id" = ? and "day" >= ? group by "term" order by sum("searches") desc, "term" limit ?`,
    [siteId, start, MOST_TERMS],
  );
  const totals = await runner.all(
    `select sum(case when "day" >= ? then "searches" else 0 end) as "now",
            sum(case when "day" < ? then "searches" else 0 end) as "before"
       from "search_terms" where "site_id" = ? and "day" >= ?`,
    [start, start, siteId, first],
  );
  return {
    days,
    searches: { now: Number(totals[0]?.["now"] ?? 0), before: Number(totals[0]?.["before"] ?? 0) },
    terms: terms.map((r) => ({
      term: String(r["term"]),
      searches: Number(r["s"]),
      noResults: Number(r["z"]),
    })),
  };
}
