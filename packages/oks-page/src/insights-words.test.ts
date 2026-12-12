// The words of the Insights screens: changes, names, and the three pages worth a look.
import type { PageInsight } from "@oks-page/core";
import { describe, expect, test } from "vitest";
import {
  change,
  countryName,
  deviceName,
  highlights,
  kindWord,
  pageChange,
  pageName,
  rangeWords,
  sourceName,
} from "./insights-words";

const page = (path: string, views: number, before: number, type?: string): PageInsight => ({
  path,
  views,
  before,
  trend: [],
  entry: type ? { id: path, title: `T${path}`, type } : null,
});

describe("Insights words", () => {
  test("a change reads up, down, the same, new, or nothing", () => {
    expect(change({ now: 123, before: 100 })).toMatchObject({ trend: "up", words: "↑ 23%" });
    expect(change({ now: 97, before: 100 })).toMatchObject({ trend: "down", words: "↓ 3%" });
    expect(change({ now: 100, before: 100 })).toMatchObject({ trend: "same", words: "Same" });
    expect(change({ now: 5, before: 0 })).toMatchObject({ trend: "new", words: "New" });
    expect(change({ now: 0, before: 0 })).toMatchObject({ trend: "none", words: "" });
    // A page that moved less than 5% is steady.
    expect(pageChange(page("/a", 103, 100)).words).toBe("Steady");
    expect(pageChange(page("/a", 150, 100)).words).toBe("↑ 50%");
  });

  test("names of pages, kinds, sources, devices, countries and ranges", () => {
    expect(pageName(page("/", 1, 0))).toBe("Home page");
    expect(pageName(page("/old", 1, 0))).toBe("/old");
    expect(pageName(page("/menu", 1, 0, "page"))).toBe("T/menu");
    expect(kindWord(page("/b", 1, 0, "post"))).toBe("Post");
    expect(kindWord(page("/c", 1, 0, "cake"))).toBe("Content");
    expect(kindWord(page("/d", 1, 0))).toBe("Address");
    expect(sourceName({ kind: "direct", key: "", visitors: 1 })).toBe("Typed the address");
    expect(sourceName({ kind: "search", key: "Google", visitors: 1 })).toBe("Google");
    expect(deviceName("mobile")).toBe("Phone");
    expect(countryName("PT")).toBe("Portugal");
    expect(rangeWords("2026-11-10", "2026-12-09")).toBe("10 Nov to 9 Dec");
  });

  test("the three pages worth a look are different pages, or none", () => {
    const got = highlights([
      page("/", 900, 800),
      page("/new", 300, 20),
      page("/old", 50, 400),
      page("/same", 100, 100),
    ]);
    expect(got.rising?.path).toBe("/new");
    expect(got.top?.path).toBe("/");
    expect(got.falling?.path).toBe("/old");
    expect(highlights([])).toEqual({ rising: null, top: null, falling: null });
  });
});
