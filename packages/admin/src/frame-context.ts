// What a screen needs from the frame around it (shell.tsx). Kept apart so the screen's head (screen-head.tsx) can read it
// without a circle of imports.
import { createContext, useContext } from "react";
import type { FooterInfo } from "./tabs.js";
import type { SidebarAccount, SidebarSite } from "./sidebar.js";

export interface FrameValue {
  wide: boolean;
  /** A phone: the menu is a drawer and the account shows only its picture. */
  phone: boolean;
  /** Opens the drawer; closing it puts the focus back on this button. */
  openMenu: (button: HTMLButtonElement | null) => void;
  closeMenu: () => void;
  openSearch: () => void;
  footer: FooterInfo | undefined;
  siteLink: { label: string; href: string } | undefined;
  brand: { name: string; logoUrl?: string } | undefined;
  /** The site being looked after: its favicon, name and address start the header (step 348). */
  site: SidebarSite | undefined;
  /** The menu section the current screen sits in ("Content"), the first part of its trail (the approved design). */
  section: string | undefined;
  /** Who is signed in, drawn at the end of the header. */
  account: SidebarAccount | undefined;
  /** The round light/dark button of the header: whether the admin is dark now, and what a press does. */
  colorMode: ColorModeSwitch | undefined;
  /** The header's bell: the things that need the person. */
  bell: HeaderBell | undefined;
}

/** One thing that needs the person, in the bell's list; pressing it opens `href`. */
export interface BellItem {
  key: string;
  title: string;
  text: string;
  href: string;
  /** "err" for something broken, "warn" for something missing, "info" for the day's work. */
  tone: "info" | "warn" | "err";
  /** The mark of the line, as the dashboard draws it. */
  icon: "mail" | "shield" | "refresh" | "comments" | "clock" | "warn";
}

/** The header's bell. `items` is null until the list has been read. */
export interface HeaderBell {
  items: BellItem[] | null;
  /** Called when the list opens, so it can be read again. */
  onOpen?: () => void;
}

/** The header's light/dark button. */
export interface ColorModeSwitch {
  dark: boolean;
  onToggle: () => void;
}

export const FrameContext = createContext<FrameValue | null>(null);

/** The frame around this screen, or null outside one. */
export const useFrame = (): FrameValue | null => useContext(FrameContext);

/** A phone, as the approved design draws the admin on one (below 761 px). */
export const PHONE_QUERY = "(max-width: 760px)";
