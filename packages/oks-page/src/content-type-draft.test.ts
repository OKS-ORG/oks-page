import { describe, expect, test } from "vitest";
import { countChanges, freeKey, keyOf, singularOf, type Draft } from "./content-type-draft";

describe("keys made from names", () => {
  test("latin names give plain keys; accents are dropped", () => {
    expect(keyOf("Cooking time")).toBe("cooking_time");
    expect(keyOf("  2nd Crème brûlée! ")).toBe("nd_creme_brulee");
  });

  test("a new key never takes one that exists, and a name without latin letters gets the fallback", () => {
    expect(freeKey("Recipe", ["page", "post"], "type")).toBe("recipe");
    expect(freeKey("Page", ["page", "post"], "type")).toBe("page_2");
    expect(freeKey("Recipe", ["recipe", "recipe_2"], "type")).toBe("recipe_3");
    expect(freeKey("व्यंजन", [], "type")).toBe("type");
    expect(freeKey("व्यंजन", ["type"], "type")).toBe("type_2");
  });
});

describe("unsaved changes of a content type", () => {
  const field = (key: string, label = key) => ({
    key,
    label,
    type: "text" as const,
    required: false,
    sortable: false,
    filterable: false,
  });
  const saved: Draft = {
    key: "recipe",
    label: "Recipe",
    urlPrefix: "recipes/",
    fields: [field("time"), field("level")],
  };

  test("nothing, a name, and fields added, removed and changed", () => {
    expect(countChanges(saved, saved)).toBe(0);
    expect(countChanges({ ...saved, label: "Dish" }, saved)).toBe(1);
    expect(
      countChanges({ ...saved, fields: [field("time", "Minutes"), field("photo")] }, saved),
    ).toBe(3);
  });

  test("a new type counts as one change and one for each field", () => {
    expect(countChanges({ ...saved, key: "" }, null)).toBe(3);
  });
});

describe("one of a type, from its name for many", () => {
  test("cakes give cake, stories story, boxes box; a word without a plural s stays", () => {
    expect(
      ["Cakes", "Stories", "Boxes", "Recipes", "Glass", "News", "Menu"].map(singularOf),
    ).toEqual(["cake", "story", "box", "recipe", "glass", "news", "menu"]);
  });
});
