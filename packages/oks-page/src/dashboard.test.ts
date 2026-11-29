import type { HealthResult } from "@oks-page/core";
import { describe, expect, test } from "vitest";
import { needsList, type NeedFacts } from "./dashboard-needs";
import {
  ago,
  chartPoints,
  dayAndTime,
  greeting,
  sizeInWords,
  summaryLine,
} from "./dashboard-words";

const at = (iso: string) => Date.parse(iso);

describe("the words of the dashboard", () => {
  test("the greeting follows the clock of the site's zone", () => {
    expect(greeting(at("2026-11-29T08:00:00Z"), "UTC")).toBe("Good morning");
    expect(greeting(at("2026-11-29T12:00:00Z"), "UTC")).toBe("Good afternoon");
    expect(greeting(at("2026-11-29T18:00:00Z"), "UTC")).toBe("Good evening");
    expect(greeting(at("2026-11-29T08:00:00Z"), "Asia/Tokyo")).toBe("Good afternoon");
    expect(greeting(at("2026-11-29T00:00:00Z"), "UTC")).toBe("Good morning");
  });
  test("the line under it counts what needs you", () => {
    expect(summaryLine(0)).toBe("Everything is running well.");
    expect(summaryLine(1)).toBe("One thing needs you today. Everything else is running well.");
    expect(summaryLine(2)).toBe("Two things need you today. Everything else is running well.");
    expect(summaryLine(12)).toBe("12 things need you today. Everything else is running well.");
  });
  test("how long ago", () => {
    const now = at("2026-11-29T15:00:00Z");
    const was = (iso: string) => ago(at(iso), now, "UTC");
    expect(was("2026-11-29T14:59:30Z")).toBe("just now");
    expect(was("2026-11-29T14:48:00Z")).toBe("12 min ago");
    expect(was("2026-11-29T13:30:00Z")).toBe("1 hour ago");
    expect(was("2026-11-29T02:00:00Z")).toBe("13 hours ago");
    expect(was("2026-11-28T09:00:00Z")).toBe("yesterday");
    expect(was("2026-11-24T15:00:00Z")).toBe("5 days ago");
    expect(was("2026-09-03T15:00:00Z")).toBe("3 Sep");
    // A moment a little ahead (two clocks that differ) is not "-1 min ago".
    expect(was("2026-11-29T15:00:20Z")).toBe("just now");
  });
  test("a day and a time, as the backup lines write it", () => {
    const now = at("2026-11-29T15:00:00Z");
    const was = (iso: string) => dayAndTime(at(iso), now, "UTC");
    expect(was("2026-11-29T03:00:00Z")).toBe("Today, 03:00");
    expect(was("2026-11-28T03:00:00Z")).toBe("Yesterday, 03:00");
    expect(was("2026-11-30T03:00:00Z")).toBe("Tomorrow, 03:00");
    expect(was("2026-10-03T03:00:00Z")).toBe("3 Oct, 03:00");
  });
  test("sizes", () => {
    expect(sizeInWords(0)).toBe("0 bytes");
    expect(sizeInWords(900)).toBe("900 bytes");
    expect(sizeInWords(2048)).toBe("2 KB");
    expect(sizeInWords(1.5 * 1024 * 1024)).toBe("1.5 MB");
    expect(sizeInWords(4.8 * 1024 ** 3)).toBe("4.8 GB");
    expect(sizeInWords(138 * 1024 ** 2)).toBe("138 MB");
  });
  test("the activity line stays inside its drawing, with no edits too", () => {
    expect(chartPoints([0, 0, 0]).line).toBe("0.0,104.0 150.0,104.0 300.0,104.0");
    expect(chartPoints([0, 5, 10]).line).toBe("0.0,104.0 150.0,56.0 300.0,8.0");
    expect(chartPoints([1, 2]).area).toBe("0,106 0.0,56.0 300.0,8.0 300,106");
  });
});

const health = (key: string, level: HealthResult["level"]): HealthResult => ({
  key,
  area: "Security",
  title: `${key} title`,
  level,
  text: `${key} text`,
});

const facts: NeedFacts = {
  canManageSettings: true,
  emailWorks: true,
  emailProblem: null,
  blockedStyles: [],
  health: [],
  comments: null,
  waiting: null,
  oldDraft: null,
};

describe("what needs attention", () => {
  test("a site with nothing to do has an empty list", () => {
    expect(needsList(facts)).toEqual([]);
    expect(needsList({ ...facts, comments: { count: 0, oldest: null } })).toEqual([]);
  });
  test("what is broken comes first, and Site health's email lines are not said twice", () => {
    const list = needsList({
      ...facts,
      emailWorks: false,
      health: [
        health("two-factor", "amber"),
        health("secret", "red"),
        health("email-setup", "amber"),
        health("database", "green"),
        health("jobs", "grey"),
      ],
    });
    expect(list.map((n) => n.key)).toEqual(["health:secret", "email", "health:two-factor"]);
    expect(list[0]).toMatchObject({ kind: "err", href: "/admin/tools/health", action: "Open" });
  });
  test("a person who does not manage the settings sees none of the site's own matters", () => {
    expect(
      needsList({
        ...facts,
        canManageSettings: false,
        emailWorks: false,
        emailProblem: "broken",
        blockedStyles: ["fonts.example.com"],
        health: [health("secret", "red")],
      }),
    ).toEqual([]);
  });
  test("the day's work: comments, entries waiting, and an old draft", () => {
    const list = needsList({
      ...facts,
      comments: { count: 3, oldest: "2026-11-28T10:00:00.000Z" },
      waiting: { count: 2, href: "/admin/pages/abc" },
      oldDraft: { title: "Gallery", days: 9, by: "Maria", href: "/admin/pages/def" },
    });
    expect(list.map((n) => n.title)).toEqual([
      "3 comments to review",
      "2 waiting for review",
      "Gallery draft is 9 days old",
    ]);
    expect(list[0]!.since).toBe("2026-11-28T10:00:00.000Z");
    expect(list[2]!.text).toBe("Last edited by Maria");
  });
});
