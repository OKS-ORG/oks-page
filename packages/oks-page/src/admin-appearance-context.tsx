"use client";
// How the admin looks for the signed-in person, and what the menu shows (the site, comments waiting, an update waiting),
// put once around every admin page by the admin layout (like the brand), so each screen does not have to ask.
import { DEFAULT_APPEARANCE, type Appearance } from "@oks-page/core/appearance";
import { createContext, useContext, type ReactNode } from "react";

/**
 * What the menu shows beside its items (the comments waiting, the plugins with a newer version), whether an update is
 * waiting, and the person's role, written under their name.
 */
export interface MenuHints {
  commentsWaiting: number;
  updateWaiting: boolean;
  pluginUpdates: number;
  roleLabel: string;
  /** The site being looked after, shown above the menu: its name and the address it is opened at. */
  site: { name: string; address: string } | null;
}

export const NO_HINTS: MenuHints = {
  commentsWaiting: 0,
  updateWaiting: false,
  pluginUpdates: 0,
  roleLabel: "",
  site: null,
};

const Context = createContext<{ appearance: Appearance; hints: MenuHints }>({
  appearance: DEFAULT_APPEARANCE,
  hints: NO_HINTS,
});

export function AdminAppearanceProvider({
  appearance,
  hints = NO_HINTS,
  children,
}: {
  appearance: Appearance;
  hints?: MenuHints;
  children: ReactNode;
}) {
  return <Context.Provider value={{ appearance, hints }}>{children}</Context.Provider>;
}

export const useAdminAppearance = (): Appearance => useContext(Context).appearance;
export const useMenuHints = (): MenuHints => useContext(Context).hints;
