import { describe, expect, test } from "vitest";
import { cellWords, kindName, peopleLine } from "./role-words";

const types = [{ key: "recipe", label: "Recipes" }];

describe("the words of the Roles screens", () => {
  test("who has a role", () => {
    expect(peopleLine(0, true)).toBe("nobody");
    expect(peopleLine(1, true)).toBe("1 person");
    expect(peopleLine(214, true)).toBe("214 people");
    expect(peopleLine(0, false)).toBe("yours · 0");
  });

  test("what a cell says, to the eye and to a screen reader", () => {
    expect(cellWords({ state: "yes", types: [] }, types)).toEqual({ shown: "✓", read: "Yes" });
    expect(cellWords({ state: "no", types: [] }, types)).toEqual({ shown: "–", read: "No" });
    expect(cellWords({ state: "part", types: [] }, types)).toMatchObject({ shown: "Partly" });
    expect(cellWords({ state: "yes", types: ["recipe"] }, types).shown).toBe("Recipes only");
    expect(cellWords({ state: "yes", types: ["page", "post"] }, types).shown).toBe(
      "Pages, Posts only",
    );
    expect(kindName("gone", types)).toBe("gone");
  });
});
