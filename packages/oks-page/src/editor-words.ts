// The words and the buttons of the page and post editors (their boards, and the founder's choices of 30 November 2026):
// a draft has "Save draft" and "Publish"; a page that is live has "Update" and "Switch to draft". Pure code.

export type EntryStatus = "draft" | "pending" | "scheduled" | "published" | "private";

const WORDS: Record<EntryStatus, string> = {
  draft: "Draft",
  pending: "Waiting for review",
  scheduled: "Scheduled",
  published: "Published",
  private: "Private",
};

export const asStatus = (status: string): EntryStatus =>
  status in WORDS ? (status as EntryStatus) : "draft";

export const statusWord = (status: EntryStatus): string => WORDS[status];

export type Visibility = "public" | "private";

export interface EditorAction {
  label: string;
  /** The status the save asks for. */
  target: EntryStatus;
  /** Asks "are you sure?" first, because the page leaves the site or stops being scheduled. */
  confirm?: boolean;
}

export interface EditorButtons {
  primary: EditorAction;
  secondary: EditorAction | null;
}

export function editorButtons(input: {
  saved: EntryStatus;
  /** May publish this entry. */
  canPublish: boolean;
  /** May change this live page and keep it live, without the right to publish or unpublish. */
  liveEdit: boolean;
  visibility: Visibility;
  /** A time to publish at has been chosen. */
  scheduled: boolean;
}): EditorButtons {
  const { saved, canPublish, liveEdit, visibility, scheduled } = input;
  if (liveEdit) return { primary: { label: "Update", target: "published" }, secondary: null };
  if (!canPublish) {
    if (saved === "draft")
      return {
        primary: { label: "Send for review", target: "pending" },
        secondary: { label: "Save draft", target: "draft" },
      };
    if (saved === "pending")
      return {
        primary: { label: "Update", target: "pending" },
        secondary: { label: "Take back to draft", target: "draft" },
      };
    return { primary: { label: "Update", target: saved }, secondary: null };
  }
  const wanted: EntryStatus =
    visibility === "private" ? "private" : scheduled ? "scheduled" : "published";
  if (saved === "draft" || saved === "pending")
    return {
      primary: { label: wanted === "scheduled" ? "Schedule" : "Publish", target: wanted },
      // Saving as it is: a page that waits for review goes on waiting.
      secondary: { label: "Save draft", target: saved },
    };
  const goesPublic = wanted === "published" && saved !== "published";
  const label = goesPublic
    ? "Publish"
    : wanted === "scheduled" && saved !== "scheduled"
      ? "Schedule"
      : "Update";
  return {
    primary: { label, target: wanted },
    secondary: { label: "Switch to draft", target: "draft", confirm: true },
  };
}
