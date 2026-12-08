// What a screen needs from the frame around it (shell.tsx). Kept apart so the screen's head (screen-head.tsx) can read it
// without a circle of imports.
import { createContext, useContext } from "react";
import type { FooterInfo } from "./tabs.js";

export interface FrameValue {
  wide: boolean;
  /** A phone (board 7): the screen's head is the top bar, and a bar of places sits at the bottom. */
  phone: boolean;
  /** Opens the drawer; closing it puts the focus back on this button. */
  openMenu: (button: HTMLButtonElement | null) => void;
  closeMenu: () => void;
  openSearch: () => void;
  footer: FooterInfo | undefined;
  siteLink: { label: string; href: string } | undefined;
  brand: { name: string; logoUrl?: string } | undefined;
  /** The menu section the current screen sits in ("Content"), the first part of its trail (the approved design). */
  section: string | undefined;
}

export const FrameContext = createContext<FrameValue | null>(null);

/** The frame around this screen, or null outside one. */
export const useFrame = (): FrameValue | null => useContext(FrameContext);

/** A phone, as board 7 draws the admin on one. */
export const PHONE_QUERY = "(max-width: 600px)";
