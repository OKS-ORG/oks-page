import { describe, expect, test } from "vitest";
import {
  cellWords,
  kindName,
  ownRoleLine,
  peopleLine,
  RIGHT_WORDS,
  rightWords,
  startLine,
} from "./role-words";
import { ROLE_RIGHTS } from "@oks-page/core";

const types = [{ key: "recipe", label: "Recipes" }];

describe("the words of the Roles screens", () => {
  test("who has a role", () => {
    expect(peopleLine(0)).toBe("No one yet");
    expect(peopleLine(1)).toBe("1 person");
    expect(peopleLine(214)).toBe("214 people");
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

  test("every right of the code has the board's words, and an unknown one still shows", () => {
    for (const right of ROLE_RIGHTS) expect(RIGHT_WORDS[right.id], right.id).toBeDefined();
    expect(Object.keys(RIGHT_WORDS)).toHaveLength(ROLE_RIGHTS.length);
    expect(rightWords({ id: "later", label: "Something new" })).toMatchObject({
      label: "Something new",
      group: "website",
    });
  });

  test("a role of the site's own in one line, and the line under Start from", () => {
    expect(ownRoleLine([])).toBe("Signs in on the website only.");
    expect(ownRoleLine(["Review comments"])).toBe("Review comments only.");
    expect(ownRoleLine(["Review comments", "Edit menus"])).toBe("Review comments and edit menus.");
    expect(ownRoleLine(["Write pages and posts", "Publish their own", "Edit menus"])).toBe(
      "Write pages and posts, publish their own and 1 more.",
    );
    expect(startLine("Author", 0, 0)).toBe("Author's rights.");
    expect(startLine("Author", 2, 0)).toBe("Author's rights, plus 2 you turned on.");
    expect(startLine("Editor", 1, 3)).toBe(
      "Editor's rights, plus 1 you turned on, less 3 you turned off.",
    );
    expect(startLine(null, 0, 0)).toBe("Turn on what they need below.");
    expect(startLine(null, 1, 0)).toBe("1 right turned on.");
  });
});
