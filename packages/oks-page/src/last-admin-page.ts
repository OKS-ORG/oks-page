// The admin page that was open last in this tab, kept so "Sign in again" can go back to it after a session ends
// (Batch 9, step 297). Only the path is kept, in this tab's own storage, never anything typed into a page.
export const LAST_PAGE_KEY = "oks:last-admin-page";

/** Notes the page now open; the sign-in screens themselves are left out. */
export function noteAdminPage(path: string) {
  if (/^\/admin\/(login|setup|forgot-password|reset-password|sign-up)/.test(path)) return;
  try {
    window.sessionStorage.setItem(LAST_PAGE_KEY, path);
  } catch {
    // Storage switched off: "Sign in again" then goes to the dashboard.
  }
}

/** Forgets it, when someone signs out on purpose. */
export function forgetAdminPage() {
  try {
    window.sessionStorage.removeItem(LAST_PAGE_KEY);
  } catch {
    // Nothing kept.
  }
}

/** 272 seconds as "4:32". */
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Where to go once signed in: back to the page that was open when the session ended, else the dashboard. */
export function nextPage(again: boolean, stored: string | null): string {
  if (!again || !stored) return "/admin";
  // Only a path inside the admin: no other site, and no "//" that a browser could read as one.
  const url =
    /^\/admin(\/[^?#]*)?(\?[^#]*)?$/.test(stored) && !/\/\/|\\/.test(stored) ? stored : "";
  // The sign-in screens themselves are never a place to come back to.
  if (!url || /^\/admin\/(login|setup|forgot-password|reset-password|sign-up)/.test(url))
    return "/admin";
  return url;
}
