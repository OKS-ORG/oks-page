"use client";
// The top bar of the page and post editors (their boards): the way back, the title, the status, when it was saved,
// "Preview" and the two buttons that save. The title is the screen's one h1; "Edit:" is read out before it.
import { Button, Chip, SegmentedControl } from "oks-ui";
import { ago } from "./dashboard-words";
import {
  statusWord,
  type EditorAction,
  type EditorButtons,
  type EntryStatus,
} from "./editor-words";
import { useInBrowser } from "./time-format";

/** How wide the writing is drawn: as on a computer, a tablet or a phone. */
export type PaperSize = "desktop" | "tablet" | "phone";
const SIZES: { value: PaperSize; label: string }[] = [
  { value: "desktop", label: "Desktop" },
  { value: "tablet", label: "Tablet" },
  { value: "phone", label: "Phone" },
];

const COLOURS: Record<EntryStatus, "success" | "warning" | "primary"> = {
  draft: "warning",
  pending: "primary",
  scheduled: "primary",
  published: "success",
  private: "primary",
};

export function EditorBar({
  back,
  previewHref,
  title,
  status,
  savedAt,
  timeZone,
  buttons,
  saving,
  onAction,
  size,
  onSize,
}: {
  back: { href: string; label: string };
  previewHref: string;
  title: string;
  status: EntryStatus;
  /** When it was last saved (milliseconds). */
  savedAt: number;
  timeZone: string | undefined;
  buttons: EditorButtons;
  saving: boolean;
  onAction: (action: EditorAction) => void;
  /** The writing's width; left out where the editor has sizes of its own (the layout editor). */
  size?: PaperSize;
  onSize?: (size: PaperSize) => void;
}) {
  const inBrowser = useInBrowser();
  const { primary, secondary } = buttons;
  return (
    <div className="oks-editbar">
      <a className="oks-editbar-back" href={back.href}>
        <span aria-hidden="true">‹ </span>
        {back.label}
      </a>
      <h1>
        <span className="oks-sr-only">Edit: </span>
        {title}
      </h1>
      <Chip size="sm" variant="soft" color={COLOURS[status]}>
        {statusWord(status)}
      </Chip>
      <span className="oks-editbar-saved">
        {inBrowser ? `Saved ${ago(savedAt, Date.now(), timeZone)}` : ""}
      </span>
      <div className="oks-editbar-end">
        {size && onSize ? (
          <SegmentedControl
            className="oks-editbar-sizes"
            aria-label="Width of the writing"
            options={SIZES}
            value={size}
            onChange={onSize}
          />
        ) : null}
        <Button variant="bordered" href={previewHref} target="_blank">
          Preview
        </Button>
        {secondary ? (
          <Button variant="bordered" isDisabled={saving} onPress={() => onAction(secondary)}>
            {secondary.label}
          </Button>
        ) : null}
        <Button color="primary" isDisabled={saving} onPress={() => onAction(primary)}>
          {primary.label}
        </Button>
      </div>
    </div>
  );
}
