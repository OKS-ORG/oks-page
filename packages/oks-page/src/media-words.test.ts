import type { MediaSummary } from "@oks-page/core";
import { describe, expect, test } from "vitest";
import {
  describedAs,
  foldersShown,
  lacksDescription,
  shapeWords,
  sizeWords,
  summaryLine,
  tileLine,
  typeName,
  usedWords,
  viewChoices,
} from "./media-words";

const summary: MediaSummary = {
  files: 138,
  bytes: Math.round(2.4 * 1024 ** 3),
  images: 120,
  videos: 6,
  audio: 0,
  documents: 12,
  noDescription: 4,
  folders: [],
};
const picture = { mimeType: "image/jpeg", width: 2400, height: 1600, sizeBytes: 1_258_291 };

describe("the words of the Media screen", () => {
  test("sizes are short", () => {
    expect(sizeWords(0)).toBe("0 KB");
    expect(sizeWords(10)).toBe("1 KB");
    expect(sizeWords(840 * 1024)).toBe("840 KB");
    expect(sizeWords(1_258_291)).toBe("1.2 MB");
    expect(sizeWords(48 * 1024 ** 2)).toBe("48 MB");
    expect(sizeWords(summary.bytes)).toBe("2.4 GB");
  });

  test("a file is named by its kind or its measures", () => {
    expect(typeName("image/jpeg")).toBe("JPG");
    expect(typeName("image/webp")).toBe("WEBP");
    expect(typeName("application/pdf")).toBe("PDF");
    expect(typeName("audio/mpeg")).toBe("MP3");
    expect(tileLine(picture)).toBe("1.2 MB · 2400 × 1600");
    expect(shapeWords({ mimeType: "image/svg+xml", width: null, height: null })).toBe("Vector");
    expect(shapeWords({ mimeType: "video/mp4", width: null, height: null })).toBe("MP4");
  });

  test("only a picture can lack a description", () => {
    expect(lacksDescription({ mimeType: "image/png", alt: "  " })).toBe(true);
    expect(lacksDescription({ mimeType: "image/png", alt: "A loaf" })).toBe(false);
    expect(lacksDescription({ mimeType: "application/pdf", alt: "" })).toBe(false);
    const words = { alt: "A loaf", description: "", title: "Price list" };
    expect(describedAs({ mimeType: "image/png", ...words })).toBe("A loaf");
    expect(describedAs({ mimeType: "application/pdf", ...words })).toBe("Price list");
  });

  test("where a file is used names two pages and counts the rest", () => {
    const pages = ["About us", "Gallery", "Home"].map((title) => ({ title }));
    expect(usedWords([])).toBe("Not used");
    expect(usedWords(pages.slice(0, 2))).toBe("About us, Gallery");
    expect(usedWords(pages)).toBe("About us, Gallery and 1 more");
  });

  test("the line under the title counts files, folders and room", () => {
    expect(summaryLine({ ...summary, folders: [{ id: "a", name: "A", files: 1 }] })).toBe(
      "138 files, 1 folder, 2.4 GB used.",
    );
    expect(summaryLine({ ...summary, files: 1, bytes: 0 })).toBe("1 file, 0 folders, 0 KB used.");
  });

  test("sounds and No description are offered only when there is something to see", () => {
    expect(viewChoices(summary, "all").map((c) => `${c.label} ${c.count}`)).toEqual([
      "All 138",
      "Images 120",
      "Videos 6",
      "Documents 12",
      "No description 4",
    ]);
    const done = { ...summary, noDescription: 0, audio: 2 };
    expect(viewChoices(done, "all").map((c) => c.key)).toEqual([
      "all",
      "image",
      "video",
      "audio",
      "document",
    ]);
    // The view you are in stays, so you can leave it.
    expect(viewChoices(done, "nodesc").map((c) => c.key)).toContain("nodesc");
  });

  test("six folders are shown, and the open one", () => {
    const folders = Array.from({ length: 9 }, (_, i) => ({ id: String(i) }));
    expect(foldersShown(folders, "", false)).toHaveLength(6);
    expect(foldersShown(folders, "8", false).map((f) => f.id)).toEqual([..."012345", "8"]);
    expect(foldersShown(folders, "2", false)).toHaveLength(6);
    expect(foldersShown(folders, "", true)).toHaveLength(9);
  });
});
