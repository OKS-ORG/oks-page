import { describe, expect, test } from "vitest";
import { changed, inTreeOrder, tagsToSave } from "./entry-extras";

describe("the editors' panel", () => {
  test("what is typed in the tag box is saved with the tags, once each", () => {
    expect(tagsToSave({ tags: ["bread"], draft: " baking, bread ,, rye " })).toEqual([
      "bread",
      "baking",
      "rye",
    ]);
    expect(tagsToSave({ tags: [], draft: "" })).toEqual([]);
  });

  test("categories are listed as a tree; one whose parent is gone stands at the top", () => {
    const all = [
      { id: "b", name: "Bakery", parentId: null },
      { id: "r", name: "Recipes", parentId: "b" },
      { id: "e", name: "Events", parentId: "gone" },
    ];
    expect(inTreeOrder(all).map((x) => [x.category.name, x.depth])).toEqual([
      ["Bakery", 0],
      ["Recipes", 1],
      ["Events", 0],
    ]);
  });

  test("a group counts as changed only while it differs from what is saved", () => {
    expect(changed(null)).toBe(false);
    expect(changed({ now: { a: 1 }, saved: { a: 1 } })).toBe(false);
    expect(changed({ now: { a: 2 }, saved: { a: 1 } })).toBe(true);
  });
});
