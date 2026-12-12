// The numbers of the Insights screens, in SQLite and PostgreSQL: the range and the same days before it, the days of the
// chart, the pages with their 14-day trend and their page or post, where visitors came from (typed the address included),
// devices, countries, and the words searched on the site.
import { openers, type TestDb } from "@oks-page/db/testing";
import { beforeEach, describe, expect, test } from "vitest";
import { loadInsights, TREND_DAYS } from "./insights.js";
import { statDayOf } from "./statistics.js";

const T = new Date(1_700_000_000_000);
const SITE = "SITE0000000000000000000316";
const OTHER = "SITE0000000000000000000317";
const USER = "USER0000000000000000000316";
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 12, 12, 0, 0);
const day = (back: number) => statDayOf(NOW - back * DAY);

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: the Insights numbers`, () => {
    let db: TestDb;
    const count = async (site: string, back: number, k: string, key: string, n: number) =>
      db.run(`insert into stats_daily (site_id, day, kind, key, count) values (?, ?, ?, ?, ?)`, [
        site,
        day(back),
        k,
        key,
        n,
      ]);
    const entry = async (id: string, type: string, title: string, slug: string, trashed = false) =>
      db.run(
        `insert into entries (id, site_id, type_key, status, title, slug, author_id, fields, body, plain_text, html, seo, meta, created_at, updated_at, trashed_at)
         values (?, ?, ?, 'published', ?, ?, ?, '{}', '{"version":1,"blocks":[]}', '', '', '{}', '{}', ?, ?, ?)`,
        [id, SITE, type, title, slug, USER, T, T, trashed ? T : null],
      );
    const search = async (back: number, term: string, searches: number, none = 0) =>
      db.run(
        `insert into search_terms (site_id, term, day, searches, no_results) values (?, ?, ?, ?, ?)`,
        [SITE, term, day(back), searches, none],
      );

    beforeEach(async () => {
      db = await open();
      for (const id of [SITE, OTHER])
        await db.run("insert into sites (id, name, created_at, updated_at) values (?, 'S', ?, ?)", [
          id,
          T,
          T,
        ]);
      await db.run(
        "insert into users (id, name, email, email_verified, created_at, updated_at) values (?, 'A', 'a@example.com', ?, ?, ?)",
        [USER, true, T, T],
      );
    });

    test("the range and the same days before it; anything older, and another site, is left out", async () => {
      await count(SITE, 0, "visitors", "", 10);
      await count(SITE, 6, "visitors", "", 5);
      await count(SITE, 7, "visitors", "", 4);
      await count(SITE, 13, "visitors", "", 3);
      await count(SITE, 14, "visitors", "", 100);
      await count(OTHER, 0, "visitors", "", 100);
      await count(SITE, 0, "views", "", 30);
      await count(SITE, 8, "views", "", 12);
      const got = await loadInsights(db.runner, SITE, 7, NOW);
      expect(got.days).toBe(7);
      expect(got.visitors).toEqual({ now: 15, before: 7 });
      expect(got.views).toEqual({ now: 30, before: 12 });
      expect(got.series).toHaveLength(7);
      expect(got.series[0]).toEqual({ day: day(6), visitors: 5, views: 0, beforeVisitors: 3 });
      expect(got.series[6]).toEqual({ day: day(0), visitors: 10, views: 30, beforeVisitors: 4 });
      // A range that is not offered is read as 30 days.
      expect((await loadInsights(db.runner, SITE, 12, NOW)).days).toBe(30);
    });

    test("pages: views now and before, a 14-day trend, and the page or post at each address", async () => {
      await entry("ENTRY000000000000000000HOM", "page", "Home", "home");
      await entry("ENTRY000000000000000000MEN", "page", "Menu", "menu");
      await entry("ENTRY000000000000000000PST", "post", "Winter menu", "blog/winter");
      await entry("ENTRY000000000000000000OLD", "page", "Gone", "gone", true);
      await count(SITE, 0, "page", "/", 7);
      await count(SITE, 1, "page", "/menu", 5);
      await count(SITE, 3, "page", "/blog/winter", 9);
      await count(SITE, 10, "page", "/blog/winter", 2);
      await count(SITE, 9, "page", "/gone", 1);
      await count(SITE, 2, "page", "/nothing-here", 1);
      const got = await loadInsights(db.runner, SITE, 7, NOW);
      expect(got.pages.map((p) => [p.path, p.views, p.before, p.entry?.title ?? null])).toEqual([
        ["/blog/winter", 9, 2, "Winter menu"],
        ["/", 7, 0, "Home"],
        ["/menu", 5, 0, "Menu"],
        ["/nothing-here", 1, 0, null],
        ["/gone", 0, 1, null],
      ]);
      const winter = got.pages[0]!;
      expect(winter.entry?.type).toBe("post");
      expect(winter.trend).toHaveLength(TREND_DAYS);
      expect(winter.trend[TREND_DAYS - 1 - 3]).toBe(9);
      expect(winter.trend[TREND_DAYS - 1 - 10]).toBe(2);
      expect(winter.trend.reduce((a, b) => a + b, 0)).toBe(11);
    });

    test("where visitors came from, typed the address included; devices and countries", async () => {
      await count(SITE, 0, "visitors", "", 20);
      await count(SITE, 0, "search", "Google", 9);
      await count(SITE, 9, "search", "Google", 3);
      await count(SITE, 1, "referrer", "instagram.com", 6);
      await count(SITE, 0, "device", "mobile", 14);
      await count(SITE, 0, "device", "desktop", 6);
      await count(SITE, 0, "country", "PT", 12);
      await count(SITE, 0, "country", "GB", 8);
      const got = await loadInsights(db.runner, SITE, 7, NOW);
      expect(got.sources).toEqual([
        { kind: "search", key: "Google", visitors: 9 },
        { kind: "site", key: "instagram.com", visitors: 6 },
        { kind: "direct", key: "", visitors: 5 },
      ]);
      expect(got.fromSearch).toEqual({ now: 9, before: 3 });
      expect(got.devices).toEqual([
        { key: "mobile", visitors: 14 },
        { key: "desktop", visitors: 6 },
      ]);
      expect(got.countries.map((c) => c.key)).toEqual(["PT", "GB"]);
    });

    test("the words searched on the site: the range, the days before, and searches that found nothing", async () => {
      await search(0, "cake", 4);
      await search(2, "cake", 3, 1);
      await search(1, "gluten free", 2, 2);
      await search(8, "cake", 5);
      await search(20, "bread", 9);
      const got = await loadInsights(db.runner, SITE, 7, NOW);
      expect(got.siteSearch.days).toBe(7);
      expect(got.siteSearch.searches).toEqual({ now: 9, before: 5 });
      expect(got.siteSearch.terms).toEqual([
        { term: "cake", searches: 7, noResults: 1 },
        { term: "gluten free", searches: 2, noResults: 2 },
      ]);
    });

    test("a site with nothing counted gives zeros and empty lists", async () => {
      const got = await loadInsights(db.runner, SITE, 30, NOW);
      expect(got.visitors).toEqual({ now: 0, before: 0 });
      expect(got.series).toHaveLength(30);
      expect(got.pages).toEqual([]);
      expect(got.sources).toEqual([]);
      expect(got.siteSearch.terms).toEqual([]);
    });
  });
}
