import { describe, expect, test } from "vitest";
import { whenSent, whyHeld } from "./comment-words";

const zone = "Europe/Berlin";
const at = (iso: string) => Date.parse(iso);
const now = at("2026-11-30T12:00:00+01:00");

describe("the words of the comments screen", () => {
  test("a comment says its day and time, and the year when it is another one", () => {
    expect(whenSent(at("2026-11-30T08:14:00+01:00"), now, zone)).toBe("Today, 08:14");
    expect(whenSent(at("2026-11-29T19:02:00+01:00"), now, zone)).toBe("Yesterday, 19:02");
    expect(whenSent(at("2026-11-26T10:00:00+01:00"), now, zone)).toBe("26 Nov, 10:00");
    expect(whenSent(at("2025-11-26T10:00:00+01:00"), now, zone)).toBe("26 Nov 2025, 10:00");
  });

  test("why a comment waits follows the rule and the number of links", () => {
    expect(whyHeld("none", 3)).toContain("it has 3 links: a comment with more than two");
    expect(whyHeld("all", 0)).toContain("Hold every comment for review");
    expect(whyHeld("links", 2)).toBe("It waits because it has 2 links (Settings, Writing).");
    expect(whyHeld("links", 0)).toBe("It waits for your review.");
    expect(whyHeld("none", 0)).toBe("It waits for your review.");
  });
});
