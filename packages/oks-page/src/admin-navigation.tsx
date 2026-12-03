"use client";
// Moving around the admin without loading the whole page again (audit Q1). One click handler in the admin layout takes every
// plain link to an /admin address (the menu, buttons, breadcrumbs and the links in a screen, all drawn by oks-ui) and hands it
// to Next.js, which fetches only the new screen: the scripts and styles already loaded stay, and nothing is drawn twice.
// The whole page is still loaded, as before, when:
// - the person has changes that are not saved (a screen holds the page with `useLeaveGuard`, and the browser asks first);
// - something was saved since the last move: the menu's counts, the site's name and the admin's look come with the layout,
//   which a move inside the app does not fetch again;
// - the link opens elsewhere (a new tab, a download, a modifier key, another site, or the public site).
// While the next screen loads, a thin bar shows across the top (audit Q2). Next.js keeps the screens left behind in the page,
// hidden, ready for the Back button, so "the screen" here is always the main area that is shown.
import { usePathname, useRouter } from "next/navigation";
import { Progress } from "oks-ui";
import { useCallback, useEffect, useRef, useTransition, type RefObject } from "react";

const holds = new Set<symbol>();
let changedSinceMove = false;
/** The event `useAdminMove` sends to the one handler in the layout, which shows the bar while the screen loads. */
const MOVE = "oks:admin-move";

/** The main area of the screen shown (the hidden ones Next.js keeps have their own). */
const shownMain = (): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>("main#main")].find((m) => m.checkVisibility());

/** Whether the next move may stay inside the app. */
function softMoveAllowed(): boolean {
  return holds.size === 0 && !changedSinceMove;
}

const isAdminPath = (path: string) => path === "/admin" || path.startsWith("/admin/");

/**
 * While `active`, leaving asks first: the browser's own question when the page is closed or reloaded, and a full page load
 * (so the same question) for a link inside the admin. `unless` is read at the moment of leaving: true lets it go.
 */
export function useLeaveGuard(active: boolean, unless?: RefObject<boolean>) {
  useEffect(() => {
    if (!active) return;
    const token = Symbol("unsaved");
    holds.add(token);
    const ask = (event: BeforeUnloadEvent) => {
      if (!unless?.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => {
      holds.delete(token);
      window.removeEventListener("beforeunload", ask);
    };
  }, [active, unless]);
}

/** Goes to an admin address: inside the app when it can, with a full page load when it must (see the top of this file). */
export function useAdminMove(): (href: string) => void {
  return useCallback((href: string) => {
    const url = new URL(href, window.location.href);
    if (url.origin === window.location.origin && isAdminPath(url.pathname) && softMoveAllowed())
      window.dispatchEvent(new CustomEvent(MOVE, { detail: url.pathname + url.search + url.hash }));
    else window.location.assign(href);
  }, []);
}

/** Notes every request that may change something, so the move after it loads the whole page with fresh counts and looks. */
function watchChanges(): () => void {
  const original = window.fetch;
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    if (method !== "GET" && method !== "HEAD") changedSinceMove = true;
    return original(input, init);
  };
  return () => {
    window.fetch = original;
  };
}

/** The click handler, placed once in the admin layout. */
export function AdminLinks() {
  const router = useRouter();
  const path = usePathname();
  const first = useRef(true);
  const [moving, startMoving] = useTransition();
  const go = useCallback((to: string) => startMoving(() => router.push(to)), [router]);
  useEffect(() => watchChanges(), []);
  // After a move inside the app, the keyboard and a screen reader start at the new screen, as after a page load.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    shownMain()?.focus({ preventScroll: true });
  }, [path]);
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || !isAdminPath(url.pathname)) return;
      // A jump within the same screen ("#main") is the browser's own.
      if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search &&
        url.hash
      )
        return;
      if (!softMoveAllowed()) return;
      event.preventDefault();
      go(url.pathname + url.search + url.hash);
    };
    const onMove = (event: Event) => go((event as CustomEvent<string>).detail);
    document.addEventListener("click", onClick);
    window.addEventListener(MOVE, onMove);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener(MOVE, onMove);
    };
  }, [go]);
  // While the next screen loads: a thin bar across the top, and the screen shown is marked busy for screen readers.
  useEffect(() => {
    const shown = moving ? shownMain() : undefined;
    if (!shown) return;
    shown.setAttribute("aria-busy", "true");
    return () => shown.removeAttribute("aria-busy");
  }, [moving]);
  return moving ? (
    <Progress className="oks-moving" size="sm" color="primary" aria-label="Opening the screen" />
  ) : null;
}
