// The words of the Media screen (its boards): sizes, the line under a file's name, the line under the title. Pure code.
import type { MediaItem, MediaSummary, MediaUse } from "@oks-page/core";

const KB = 1024;

/** "840 KB", "1.2 MB", "48 MB", "2.4 GB". */
export function sizeWords(bytes: number): string {
  if (bytes === 0) return "0 KB";
  if (bytes < KB * KB) return `${Math.max(1, Math.round(bytes / KB))} KB`;
  const gb = bytes >= KB ** 3;
  const n = bytes / (gb ? KB ** 3 : KB ** 2);
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} ${gb ? "GB" : "MB"}`;
}

const TYPES: Record<string, string> = {
  "image/jpeg": "JPG",
  "image/svg+xml": "SVG",
  "audio/mpeg": "MP3",
};

/** "JPG", "PDF", "MP4". */
export const typeName = (mimeType: string): string =>
  TYPES[mimeType] ?? (mimeType.split("/")[1] ?? mimeType).toUpperCase();

const dimensions = (item: Pick<MediaItem, "width" | "height">): string =>
  item.width && item.height ? `${item.width} × ${item.height}` : "";

/** What a file is, in a word or its measures: "2400 × 1600", "Vector", "PDF". */
export function shapeWords(item: Pick<MediaItem, "mimeType" | "width" | "height">): string {
  if (item.mimeType === "image/svg+xml") return "Vector";
  return dimensions(item) || typeName(item.mimeType);
}

/** The kind of a file in one word: "Image", "Video", "Sound", "Document". */
export function kindWord(mimeType: string): string {
  if (mimeType.startsWith("image/")) return "Image";
  if (mimeType.startsWith("video/")) return "Video";
  if (mimeType.startsWith("audio/")) return "Sound";
  return "Document";
}

/** The line under a tile's name: "Image \u00b7 412 KB". */
export const tileLine = (item: Pick<MediaItem, "mimeType" | "sizeBytes">): string =>
  `${kindWord(item.mimeType)} \u00b7 ${sizeWords(item.sizeBytes)}`;

export const isPicture = (item: Pick<MediaItem, "mimeType">): boolean =>
  item.mimeType.startsWith("image/");

/** Whether a picture still says nothing to someone who cannot see it. */
export const lacksDescription = (item: Pick<MediaItem, "mimeType" | "alt">): boolean =>
  isPicture(item) && item.alt.trim() === "";

/** The list's "Description": a picture's alt text; for other files what was written about them. */
export const describedAs = (
  item: Pick<MediaItem, "mimeType" | "alt" | "description" | "title">,
): string => (isPicture(item) ? item.alt.trim() : item.description.trim() || item.title.trim());

/** "About us, Gallery", "About us, Gallery and 3 more", "Not used". */
export function usedWords(uses: Pick<MediaUse, "title">[]): string {
  if (uses.length === 0) return "Not used";
  const first = uses
    .slice(0, 2)
    .map((u) => u.title)
    .join(", ");
  return uses.length > 2 ? `${first} and ${uses.length - 2} more` : first;
}

const count = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

/** "138 files. Drag files here to upload them." */
export const summaryLine = (summary: MediaSummary, canUpload = false): string =>
  `${count(summary.files, "file")}.${canUpload ? " Drag files here to upload them." : ""}`;

export type LibraryView = "all" | "image" | "video" | "audio" | "document" | "nodesc";

export interface ViewChoice {
  key: LibraryView;
  label: string;
  count: number;
}

/** The pills over the library. Sounds and "No description" are shown only when there is something in them. */
export function viewChoices(summary: MediaSummary, chosen: LibraryView): ViewChoice[] {
  const all: (ViewChoice & { optional?: boolean })[] = [
    { key: "all", label: "All", count: summary.files },
    { key: "image", label: "Images", count: summary.images },
    { key: "video", label: "Videos", count: summary.videos },
    { key: "audio", label: "Sounds", count: summary.audio, optional: true },
    { key: "document", label: "Documents", count: summary.documents },
    { key: "nodesc", label: "No description", count: summary.noDescription, optional: true },
  ];
  return all
    .filter((c) => !c.optional || c.count > 0 || c.key === chosen)
    .map(({ key, label, count }) => ({ key, label, count }));
}

export const FOLDERS_SHOWN = 6;

/** The folders on the line under the pills: the first six, and the open one if it is further down. */
export function foldersShown<F extends { id: string }>(
  folders: F[],
  open: string,
  all: boolean,
): F[] {
  if (all || folders.length <= FOLDERS_SHOWN) return folders;
  const first = folders.slice(0, FOLDERS_SHOWN);
  const chosen = folders.find((f) => f.id === open);
  return chosen && !first.includes(chosen) ? [...first, chosen] : first;
}

/** The kinds of file the library takes (the chooser offers these first). */
export const ACCEPT =
  "image/jpeg,image/png,image/gif,image/webp,image/avif,image/svg+xml,application/pdf,video/mp4,audio/mpeg";
