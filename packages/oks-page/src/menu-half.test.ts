import { describe, expect, test } from "vitest";
import { splitMenu } from "./menu-half";

describe("a menu split around the site's name", () => {
  test("the first list takes the extra link when the count is odd", () => {
    expect(splitMenu(["Home", "About", "Blog", "Contact"])).toEqual([
      ["Home", "About"],
      ["Blog", "Contact"],
    ]);
    expect(splitMenu(["Home", "About", "Blog"])).toEqual([["Home", "About"], ["Blog"]]);
    expect(splitMenu(["Home"])).toEqual([["Home"], []]);
    expect(splitMenu([])).toEqual([[], []]);
  });
});
