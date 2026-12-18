"use client";
// The top bar of the page and post editors (page-editor.html, approved): the way back, the title with its status and
// when it was saved, undo and redo, who else has it open, the width of the writing, Preview, the buttons that save
// (a split button when there is more to choose) and the switch for the settings panel. On a phone only the way back,
// the title and the main button stay. The title is the screen's one h1; "Edit:" is read out before it.
import { PersonAvatar } from "./person-face";
import {
  Button,
  ButtonGroup,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  SegmentedControl,
} from "oks-ui";
import { useState, type ReactNode } from "react";
import { ago } from "./dashboard-words";
import { EditorIcon } from "./editor-icons";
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

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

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
  onUndo,
  onRedo,
  other,
  panelOpen,
  onPanel,
  slot,
  tips,
  preview,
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
  /** Undo and redo of the writing editor (the layout editor has its own). */
  onUndo?: () => void;
  onRedo?: () => void;
  /** The name of someone else who has this page open, or null. */
  other: string | null;
  /** Whether the settings panel is shown, and its switch (computers and tablets). */
  panelOpen: boolean;
  onPanel: () => void;
  /** A place in the middle of the bar for the page builder's tools (screen sizes, undo, redo, Structure). */
  slot?: (element: HTMLElement | null) => void;
  /** The page builder's "N tips" button, before Preview (step 336). */
  tips?: ReactNode;
  /** The page builder's Preview menu, in place of the Preview button (step 336). */
  preview?: ReactNode;
}) {
  const inBrowser = useInBrowser();
  const { primary, secondary } = buttons;
  // "Switch to draft" asks first and takes the page off the site: it waits behind the main button's arrow.
  const tucked = secondary?.confirm ? secondary : null;
  const beside = secondary && !secondary.confirm ? secondary : null;
  // The menu is drawn inside the admin, so the look's colours and font reach it.
  // (Only read in the browser: the menu is never open in the page the server sends.)
  const [host] = useState<Element | null>(() =>
    typeof document === "undefined" ? null : document.querySelector(".oks-admin"),
  );
  const menu = tucked ?? beside;
  return (
    <header className="oks-editbar">
      <a className="oks-editbar-back" href={back.href} aria-label={`Back to ${back.label}`}>
        <EditorIcon name="back" />
        <span aria-hidden="true">{back.label}</span>
      </a>
      <span className="oks-editbar-line" aria-hidden="true" />
      <div className="oks-editbar-doc">
        <h1>
          <span className="oks-sr-only">Edit: </span>
          {title}
        </h1>
        <span className="oks-editbar-saved" data-status={status}>
          <span className="oks-editbar-dot" aria-hidden="true" />
          <span className="oks-editbar-state">{statusWord(status)}</span>
          {saving
            ? " · Saving…"
            : inBrowser
              ? ` · Saved ${ago(savedAt, Date.now(), timeZone)}`
              : ""}
        </span>
      </div>
      {onUndo && onRedo ? (
        <div className="oks-editbar-history">
          <Button isIconOnly variant="ghost" aria-label="Undo" onPress={onUndo}>
            <EditorIcon name="undo" />
          </Button>
          <Button isIconOnly variant="ghost" aria-label="Redo" onPress={onRedo}>
            <EditorIcon name="redo" />
          </Button>
        </div>
      ) : null}
      <div className="oks-editbar-grow" />
      {slot ? (
        <>
          <div className="oks-editbar-tools" ref={slot} />
          <div className="oks-editbar-grow" />
        </>
      ) : null}
      {other ? (
        <span className="oks-editbar-who" role="status">
          <PersonAvatar size="sm" name={other} fallback={initials(other)} color="success" />
          <small>{`${other} is also editing`}</small>
        </span>
      ) : null}
      {size && onSize ? (
        <SegmentedControl
          className="oks-editbar-sizes"
          aria-label="Width of the writing"
          options={SIZES.map((s) => ({
            value: s.value,
            icon: <EditorIcon name={s.value} />,
            label: <span className="oks-sr-only">{s.label}</span>,
          }))}
          value={size}
          onChange={onSize}
        />
      ) : null}
      {tips}
      {preview ?? (
        <Button
          variant="bordered"
          className="oks-editbar-more"
          href={previewHref}
          target="_blank"
          startContent={<EditorIcon name="eye" />}
        >
          Preview
        </Button>
      )}
      {beside ? (
        <Button
          variant="bordered"
          className="oks-editbar-more"
          isDisabled={saving}
          onPress={() => onAction(beside)}
        >
          {beside.label}
        </Button>
      ) : null}
      {menu ? (
        // The arrow holds the other way to save. With nothing tucked (a draft), it is only drawn on a phone, where the
        // bordered button beside it has no room.
        <span className="oks-editbar-save" data-solo={tucked ? undefined : "true"}>
          <ButtonGroup className="oks-editbar-split" color="primary">
            <Button color="primary" isDisabled={saving} onPress={() => onAction(primary)}>
              {primary.label}
            </Button>
            <Dropdown placement="bottom-end" {...(host ? { portalContainer: host } : {})}>
              <DropdownTrigger>
                <Button
                  isIconOnly
                  color="primary"
                  className="oks-editbar-arrow"
                  aria-label="More ways to save"
                  isDisabled={saving}
                >
                  <EditorIcon name="down" />
                </Button>
              </DropdownTrigger>
              <DropdownMenu aria-label="More ways to save">
                <DropdownItem key="menu" onAction={() => onAction(menu)}>
                  {menu.label}
                </DropdownItem>
              </DropdownMenu>
            </Dropdown>
          </ButtonGroup>
        </span>
      ) : (
        <Button color="primary" isDisabled={saving} onPress={() => onAction(primary)}>
          {primary.label}
        </Button>
      )}
      <Button
        isIconOnly
        variant="ghost"
        className="oks-editbar-panel"
        aria-label={panelOpen ? "Hide settings" : "Show settings"}
        aria-pressed={panelOpen}
        onPress={onPanel}
      >
        <EditorIcon name="panel" />
      </Button>
    </header>
  );
}
