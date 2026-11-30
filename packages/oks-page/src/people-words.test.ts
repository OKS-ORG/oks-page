import { DEFAULT_ROLES } from "@oks-page/core";
import { describe, expect, test } from "vitest";
import { lastSignedIn, roleLine } from "./people-words";

const now = Date.parse("2026-11-30T12:00:00+01:00");

describe("the words of the Users screens", () => {
  test("every built-in role says what it may do; a role of the site's own says nothing", () => {
    for (const role of DEFAULT_ROLES) expect(roleLine(role.key), role.key).not.toBe("");
    expect(roleLine("recipe-editor")).toBe("");
  });

  test("when someone last signed in", () => {
    expect(lastSignedIn(null, now, "Europe/Berlin", false)).toBe("Not yet");
    expect(lastSignedIn(null, now, "Europe/Berlin", true)).toBe("Active now");
    expect(lastSignedIn(now - 2 * 3_600_000, now, "Europe/Berlin", false)).toBe("2 hours ago");
    expect(lastSignedIn(now - 20_000, now, "Europe/Berlin", false)).toBe("Just now");
  });
});
