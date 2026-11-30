import { describe, expect, test } from "vitest";
import { asStatus, editorButtons, statusWord, type EntryStatus } from "./editor-words";

const buttons = (saved: EntryStatus, extra: Partial<Parameters<typeof editorButtons>[0]> = {}) => {
  const { primary, secondary } = editorButtons({
    saved,
    canPublish: true,
    liveEdit: false,
    visibility: saved === "private" ? "private" : "public",
    scheduled: saved === "scheduled",
    ...extra,
  });
  return [
    `${primary.label} > ${primary.target}`,
    secondary ? `${secondary.label} > ${secondary.target}` : "",
  ];
};

describe("the editors' buttons", () => {
  test("a draft is saved or published, scheduled or published privately", () => {
    expect(buttons("draft")).toEqual(["Publish > published", "Save draft > draft"]);
    expect(buttons("draft", { scheduled: true })[0]).toBe("Schedule > scheduled");
    expect(buttons("draft", { visibility: "private" })[0]).toBe("Publish > private");
    // Private wins over a chosen time: a private page is not published later.
    expect(buttons("draft", { visibility: "private", scheduled: true })[0]).toBe(
      "Publish > private",
    );
  });

  test("a page that waits for review goes on waiting when it is only saved", () => {
    expect(buttons("pending")).toEqual(["Publish > published", "Save draft > pending"]);
  });

  test("a live page is updated or switched to a draft, which asks first", () => {
    expect(buttons("published")).toEqual(["Update > published", "Switch to draft > draft"]);
    expect(buttons("published", { visibility: "private" })[0]).toBe("Update > private");
    const { secondary } = editorButtons({
      saved: "published",
      canPublish: true,
      liveEdit: false,
      visibility: "public",
      scheduled: false,
    });
    expect(secondary?.confirm).toBe(true);
  });

  test("a private or scheduled page can be published", () => {
    expect(buttons("private")).toEqual(["Update > private", "Switch to draft > draft"]);
    expect(buttons("private", { visibility: "public" })[0]).toBe("Publish > published");
    expect(buttons("scheduled")[0]).toBe("Update > scheduled");
    expect(buttons("scheduled", { scheduled: false })[0]).toBe("Publish > published");
  });

  test("someone who may not publish hands it in for review and takes it back", () => {
    const writer = { canPublish: false };
    expect(buttons("draft", writer)).toEqual(["Send for review > pending", "Save draft > draft"]);
    expect(buttons("pending", writer)).toEqual(["Update > pending", "Take back to draft > draft"]);
    expect(buttons("private", writer)).toEqual(["Update > private", ""]);
  });

  test("a client changes a live page and keeps it live", () => {
    expect(buttons("published", { canPublish: false, liveEdit: true })).toEqual([
      "Update > published",
      "",
    ]);
  });

  test("a status has a word, and an unknown one reads as a draft", () => {
    expect(statusWord("pending")).toBe("Waiting for review");
    expect(asStatus("published")).toBe("published");
    expect(asStatus("trash")).toBe("draft");
  });
});
