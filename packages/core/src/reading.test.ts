import { describe, expect, test } from "vitest";
import { pageParts, readingMinutes } from "./reading.js";

describe("how long a text takes to read", () => {
  test("200 words a minute, never less than one minute", () => {
    expect(readingMinutes("")).toBe(1);
    expect(readingMinutes("bread ".repeat(90))).toBe(1);
    expect(readingMinutes("bread ".repeat(520))).toBe(3);
    expect(readingMinutes("Salt, water - and time! ".repeat(300))).toBe(6);
  });
  test("a language written without spaces is counted by its words", () => {
    expect(readingMinutes("パンを毎朝焼きます。".repeat(200))).toBeGreaterThan(2);
  });
});

describe("the parts of a page", () => {
  test("each second-level heading gets an anchor made from its words", () => {
    const found = pageParts(
      '<p>Hi</p><h2>Why <em>rye</em>?</h2><h3>Not listed</h3><h2 style="text-align:center">Day 1 &amp; 2</h2>',
    );
    expect(found.parts).toEqual([
      { id: "why-rye", title: "Why rye?" },
      { id: "day-1-2", title: "Day 1 & 2" },
    ]);
    expect(found.html).toBe(
      '<p>Hi</p><h2 id="why-rye">Why <em>rye</em>?</h2><h3>Not listed</h3><h2 id="day-1-2" style="text-align:center">Day 1 &amp; 2</h2>',
    );
  });
  test("two headings with the same words get anchors of their own; an anchor already there is kept", () => {
    const found = pageParts('<h2>Notes</h2><h2>Notes</h2><h2 id="mine">Notes</h2><h2> </h2>');
    expect(found.parts.map((p) => p.id)).toEqual(["notes", "notes-2", "mine"]);
    expect(found.html).toContain('<h2 id="mine">Notes</h2>');
    expect(found.html).toContain("<h2> </h2>");
  });
  test("headings in other scripts keep their letters; marks that could break the page are not in an anchor", () => {
    expect(pageParts("<h2>Über Brot</h2><h2>रोटी</h2><h2>&quot;&lt;&gt;&quot;</h2>").parts).toEqual(
      [
        { id: "über-brot", title: "Über Brot" },
        { id: "रोटी", title: "रोटी" },
        { id: "part", title: '"<>"' },
      ],
    );
    expect(pageParts("<p>none</p>")).toEqual({ html: "<p>none</p>", parts: [] });
  });
});
