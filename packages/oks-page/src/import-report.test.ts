import { describe, expect, test } from "vitest";
import { bundleCard, filesCard, filesWords, reportText } from "./import-report";

describe("an import's report card", () => {
  const item = (row: number, title: string, more: object = {}) => ({
    row,
    title,
    outcome: "created" as const,
    ...more,
  });

  test("the files named shortly", () => {
    expect(filesWords([])).toBe("");
    expect(filesWords(["a.html"])).toBe("a.html");
    expect(filesWords(["a.html", "b.html", "c.html"])).toBe("a.html and 2 more");
  });

  test("each line is said once, with the pages it is about; skipped files need a person", () => {
    const script = { fixed: ["Removed a script."] };
    const card = filesCard(
      "HTML",
      "page",
      {
        created: 5,
        published: 1,
        keptAsDrafts: 0,
        skipped: 1,
        items: [
          item(1, "A", script),
          item(2, "B", script),
          item(3, "C", script),
          item(4, "D", script),
          item(5, "E", { needs: ["A form cannot be brought over."] }),
          item(6, "big.html", { outcome: "skipped", note: "The file is too big." }),
        ],
      },
      ["a.html", "b.html"],
      "today, 10:12",
    );
    expect(card.from).toBe("a.html and 1 more · today, 10:12");
    expect(card.figures).toEqual([
      { value: 5, label: "Pages" },
      { value: 1, label: "Published" },
      { value: 4, label: "Drafts" },
      { value: 1, label: "Skipped" },
    ]);
    expect(card.fixed).toEqual(["Removed a script. (A, B, C and 1 more)"]);
    expect(card.needs).toEqual([
      "A form cannot be brought over. (E)",
      "The file is too big. (big.html)",
    ]);
    expect(reportText(card)).toContain("Needs you\n- A form cannot be brought over. (E)");
  });

  test("an oks.page file says what it put on the site", () => {
    const card = bundleCard(
      {
        counts: { entries: 12, media: 3, menus: 1, settings: 6 },
        skippedThemes: ["acme"],
      },
      "site.tgz",
      "today",
    );
    expect(card.figures[0]).toEqual({ value: 12, label: "Pages and posts" });
    expect(card.needs).toEqual([
      "The look of acme was not taken: this site does not have that theme.",
    ]);
    expect(reportText({ ...card, needs: [] })).not.toContain("Needs you");
  });
});
