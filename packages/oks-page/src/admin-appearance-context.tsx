"use client";
// How the admin looks for the signed-in person, and what the menu shows (the site, comments waiting, an update waiting),
// put once around every admin page by the admin layout (like the brand), so each screen does not have to ask.
import { DEFAULT_APPEARANCE, type Appearance } from "@oks-page/core/appearance";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { LOOK_COOKIE } from "./admin-look-cookie";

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
  site: { name: string; address: string; icon?: string } | null;
  /** The site can use passkeys (a real host name): the lock card offers "Unlock with a passkey". */
  passkeys: boolean;
  /** Lock when away (Settings › Security): the minutes without use before the admin locks itself, or null when off. */
  lockAfterMinutes: number | null;
  /** The team's photos (person-photo.ts teamPhotos): "id:<user id>", and "name:<name>" when the name is the only one. */
  photos: Record<string, string>;
}

export const NO_HINTS: MenuHints = {
  commentsWaiting: 0,
  updateWaiting: false,
  pluginUpdates: 0,
  passkeys: false,
  lockAfterMinutes: null,
  photos: {},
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

/**
 * Keeps the signed-in person's look (look, light or dark, accent) in this browser, so the sign-in page looks the same after
 * they sign out (step 293). Only these three choices are kept; the server checks them again before using them.
 */
export function RememberLook({ look, mode, accent }: Pick<Appearance, "look" | "mode" | "accent">) {
  useEffect(() => {
    const value = encodeURIComponent(JSON.stringify({ look, mode, accent }));
    document.cookie = `${LOOK_COOKIE}=${value}; Path=/admin; Max-Age=31536000; SameSite=Lax`;
  }, [look, mode, accent]);
  return null;
}

export const useAdminAppearance = (): Appearance => useContext(Context).appearance;
export const useMenuHints = (): MenuHints => useContext(Context).hints;
