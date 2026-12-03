import { describe, expect, test } from "vitest";
import {
  listWhen,
  monthOf,
  monthRange,
  postDate,
  postMoment,
  waitingLine,
  wordsLine,
} from "./list-words";

const zone = "Europe/Berlin";
const at = (iso: string) => Date.parse(iso);
const now = at("2026-11-30T12:00:00+01:00");

describe("the short dates of the lists", () => {
  test("minutes, today with the time, yesterday, then the day; the year only when it is another one", () => {
    expect(listWhen(now - 20_000, now, zone)).toBe("Just now");
    expect(listWhen(now - 2 * 60_000, now, zone)).toBe("2 min ago");
    expect(listWhen(at("2026-11-30T09:12:00+01:00"), now, zone)).toBe("Today, 09:12");
    expect(listWhen(at("2026-11-29T23:59:00+01:00"), now, zone)).toBe("Yesterday");
    expect(listWhen(at("2026-11-24T10:00:00+01:00"), now, zone)).toBe("24 Nov");
    expect(listWhen(at("2025-11-24T10:00:00+01:00"), now, zone)).toBe("24 Nov 2025");
  });

  test("the day is the day of the site's zone", () => {
    // 00:30 in Berlin on the 30th is still the 29th in London.
    const early = at("2026-11-30T00:30:00+01:00");
    expect(listWhen(early, now, zone)).toBe("Today, 00:30");
    expect(listWhen(early, now, "Europe/London")).toBe("Yesterday");
  });

  const post = {
    status: "draft",
    updatedAt: new Date(now - 3_600_000).toISOString(),
    publishedAt: null as string | null,
    scheduledAt: null as string | null,
  };

  test("a post says when it was edited, went live or will go live", () => {
    expect(postDate(post, now, zone)).toBe("Edited 1 hour ago");
    const live = { ...post, status: "published", publishedAt: "2026-10-24T08:00:00.000Z" };
    expect(postDate(live, now, zone)).toBe("24 Oct");
    expect(postMoment(live)).toBe(live.publishedAt);
    const later = { ...post, status: "scheduled", scheduledAt: "2026-12-02T08:00:00.000Z" };
    expect(postDate(later, now, zone)).toBe("2 Dec, 09:00");
    const years = { ...later, scheduledAt: "2091-03-10T08:30:00.000Z" };
    expect(postDate(years, now, zone)).toBe("10 Mar 2091, 09:30");
    // A draft that was live before shows when it was edited.
    expect(postDate({ ...live, status: "draft" }, now, zone)).toBe("Edited 1 hour ago");
  });

  test("months, words and waiting comments", () => {
    expect(monthOf("2026-10-31T23:30:00.000Z", zone)).toEqual({
      value: "2026-11",
      label: "November 2026",
    });
    expect(wordsLine(1)).toBe("1 word");
    expect(wordsLine(1240)).toBe("1,240 words");
    expect(waitingLine(0)).toBe("");
    expect(waitingLine(1)).toBe("1 comment is waiting.");
    expect(waitingLine(3)).toBe("3 comments are waiting.");
  });
});

describe("the months of the list's date filter", () => {
  test("a month begins and ends at midnight in the site's time zone, also across a clock change", () => {
    expect(monthRange("2026-11", "UTC")).toEqual({
      from: new Date("2026-11-01T00:00:00Z"),
      to: new Date("2026-12-01T00:00:00Z"),
    });
    // Kolkata is 5 h 30 ahead; New York changes its clocks in March (the month starts at UTC-5, the next at UTC-4).
    expect(monthRange("2026-12", "Asia/Kolkata")).toEqual({
      from: new Date("2026-11-30T18:30:00Z"),
      to: new Date("2026-12-31T18:30:00Z"),
    });
    expect(monthRange("2026-03", "America/New_York")).toEqual({
      from: new Date("2026-03-01T05:00:00Z"),
      to: new Date("2026-04-01T04:00:00Z"),
    });
    // Every moment of a month is inside its range, as monthOf names it.
    const range = monthRange("2026-03", "America/New_York")!;
    expect(monthOf(range.from.toISOString(), "America/New_York").value).toBe("2026-03");
    expect(monthOf(new Date(range.to.getTime() - 1).toISOString(), "America/New_York").value).toBe(
      "2026-03",
    );
    expect(monthRange("2026-13", "UTC")).toBeNull();
    expect(monthRange("March", "UTC")).toBeNull();
  });
});
