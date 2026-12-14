"use client";
// The admin is one page (founder, 7 December 2026: no click anywhere in the admin loads the whole page again). One click
// handler in the admin layout takes every plain link to an /admin address (the menu, buttons, breadcrumbs and the links in a
// screen, all drawn by oks-ui) and hands it to Next.js, which fetches only the new screen: the scripts and styles already
// loaded stay, and nothing is drawn twice (audit Q1). Code that moves after an action calls `adminMove`, and code that wants
// the screen's data again calls `adminReload`; neither loads the whole page (step 292).
// - After something was saved, the move also fetches the layout again (the menu's counts, the site's name and the admin's
//   look come with it) and draws the new screen afresh, so nothing shown is older than the save.
// - With changes that are not saved (a screen holds the page with `useLeaveGuard`), a move asks first, in the admin's own
//   window; closing or reloading the tab gets the browser's own question.
// - A link that opens elsewhere (a new tab, a download, a modifier key, another site, or the public site) is the browser's.
// No loading screen, ever (founder, 14 Dec 2026: "every page and section, no loading; one page"): a move keeps the screen
// in view until the next one is ready and then swaps it in one step. The pressed item of the menu (or of a screen's own
// list, such as Settings) is marked at once, so the click answers straight away; and the next screen is fetched while the
// pointer rests on its link (or a finger touches it), so it is usually there by the time of the click. Next.js keeps the
// screens left behind in the page, hidden, ready for the Back button, so "the screen" here is always the main area shown.
import { Modal } from "@oks-page/admin";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "oks-ui";
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
  type RefObject,
} from "react";

/** Screens with unsaved changes; the value, when true at the moment of leaving, lets it go without asking. */
const holds = new Map<symbol, RefObject<boolean> | undefined>();
let changedSinceMove = false;
/** Whether the handler is in the page (the admin layout draws it); without it a move falls back to the browser. */
let linksReady = false;
/** The events `adminMove` and `adminReload` send to the one handler in the layout. */
const MOVE = "oks:admin-move";
const RELOAD = "oks:admin-reload";

/** The number the screen is drawn under: raising it draws the screen afresh from what the server sent last. */
let screenKey = 0;
const screenWatchers = new Set<() => void>();
function redrawScreen() {
  screenKey += 1;
  for (const watcher of screenWatchers) watcher();
}

/** The address being opened, while it loads: the menu marks it at once (`usePendingPath`). */
let pendingPath: string | null = null;
const pendingWatchers = new Set<() => void>();
function setPending(path: string | null) {
  if (pendingPath === path) return;
  pendingPath = path;
  for (const watcher of pendingWatchers) watcher();
}
/** The address the person just chose, until its screen is shown; null otherwise. The menu marks it as the current one. */
export function usePendingPath(): string | null {
  return useSyncExternalStore(
    (watch) => {
      pendingWatchers.add(watch);
      return () => pendingWatchers.delete(watch);
    },
    () => pendingPath,
    () => null,
  );
}

/**
 * A screen's own list of places (the Settings list, a row of tabs drawn as links) marks the chosen one at once: the link
 * pressed becomes the current one of its list. The new screen draws its list again when it arrives; the screen left
 * behind is kept, hidden, for the Back button, so its marks are put back as they were (`unmarkChosen`).
 */
let unmark: (() => void) | null = null;
function markChosen(path: string) {
  unmarkChosen();
  const main = shownMain();
  if (!main) return;
  const changed: [Element, string | null][] = [];
  for (const link of main.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    if (new URL(link.href, window.location.href).pathname !== path) continue;
    const list = link.closest("nav, ul, ol");
    if (!list) continue;
    for (const other of list.querySelectorAll("a[href]"))
      changed.push([other, other.getAttribute("aria-current")]);
    for (const other of list.querySelectorAll('a[aria-current="page"]'))
      other.removeAttribute("aria-current");
    link.setAttribute("aria-current", "page");
  }
  unmark = () => {
    for (const [link, was] of changed)
      if (was === null) link.removeAttribute("aria-current");
      else link.setAttribute("aria-current", was);
  };
}
function unmarkChosen() {
  unmark?.();
  unmark = null;
}

/** Addresses fetched ahead (when the pointer rested on their link), with the time: not again within 20 seconds. */
const fetchedAhead = new Map<string, number>();

/** The main area of the screen shown (the hidden ones Next.js keeps have their own). */
const shownMain = (): HTMLElement | undefined =>
  [...document.querySelectorAll<HTMLElement>("main#main")].find((m) => m.checkVisibility());

/** Whether leaving now would lose changes, so the person is asked first. */
const mustAsk = () => [...holds.values()].some((unless) => !unless?.current);

const isAdminPath = (path: string) => path === "/admin" || path.startsWith("/admin/");

/** Whether moves stay inside the page (for a note that would otherwise wait for the next page load). */
export const softMovesReady = () => linksReady;

/**
 * While `active`, leaving asks first: in the admin's own window for a move inside the admin, and the browser's own question
 * when the tab is closed or reloaded. `unless` is read at the moment of leaving: true lets it go.
 */
export function useLeaveGuard(active: boolean, unless?: RefObject<boolean>) {
  useEffect(() => {
    if (!active) return;
    const token = Symbol("unsaved");
    holds.set(token, unless);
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

/** Goes to an admin address inside the page. Anything else (or a page without the admin layout) is the browser's. */
export function adminMove(href: string) {
  const url = new URL(href, window.location.href);
  if (linksReady && url.origin === window.location.origin && isAdminPath(url.pathname))
    window.dispatchEvent(new CustomEvent(MOVE, { detail: url.pathname + url.search + url.hash }));
  else window.location.assign(href);
}

/** Fetches the screen shown again and draws it afresh, as a page load would, without loading the page. */
export function adminReload() {
  if (linksReady) window.dispatchEvent(new CustomEvent(RELOAD));
  else window.location.reload();
}

/** `adminMove` for components (kept for the screens that already use it). */
export function useAdminMove(): (href: string) => void {
  return useCallback((href: string) => adminMove(href), []);
}

/**
 * Notes every request to the site's own server that may change something, so the move after it fetches the layout again
 * with fresh counts and looks. Next.js's own requests (its development tools, its scripts) change nothing and are left out.
 */
function watchChanges(): () => void {
  const original = window.fetch;
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      const url = new URL(
        input instanceof Request ? input.url : String(input),
        window.location.href,
      );
      if (
        url.origin === window.location.origin &&
        !url.pathname.startsWith("/__nextjs") &&
        !url.pathname.startsWith("/_next/")
      )
        changedSinceMove = true;
    }
    return original(input, init);
  };
  return () => {
    window.fetch = original;
  };
}

/**
 * Draws the screen under the current number, so `adminReload` and a move after a save draw it afresh. The number is plain
 * state, raised inside the same transition as the router's fetch: the fresh screen and the server's answer are drawn in
 * one step, never the answer first and a redraw a moment later (which wiped what was typed in between; step 292).
 * There is no loading outline (founder, 14 Dec 2026): while the next screen loads, the one shown stays.
 */
export function AdminScreen({ children }: { children: ReactNode }) {
  const [key, setKey] = useState(screenKey);
  useEffect(() => {
    const watch = () => setKey(screenKey);
    screenWatchers.add(watch);
    return () => {
      screenWatchers.delete(watch);
    };
  }, []);
  return <Fragment key={key}>{children}</Fragment>;
}

/** The click handler, placed once in the admin layout. */
export function AdminLinks() {
  const router = useRouter();
  const path = usePathname();
  const first = useRef(true);
  const [moving, startMoving] = useTransition();
  const [asking, setAsking] = useState<string | null>(null);
  const go = useCallback(
    (to: string) => {
      const saved = changedSinceMove;
      changedSinceMove = false;
      const target = new URL(to, window.location.href).pathname;
      if (target !== window.location.pathname) {
        setPending(target);
        markChosen(target);
      }
      startMoving(() => {
        router.push(to);
        // Something was saved: the layout (menu counts, site name, look) is fetched again, and the screen drawn afresh
        // from it, in the same step.
        if (saved) {
          router.refresh();
          redrawScreen();
        }
      });
    },
    [router],
  );
  const reload = useCallback(() => {
    changedSinceMove = false;
    // The same screen, fetched again: it stays in view.
    startMoving(() => {
      router.refresh();
      redrawScreen();
    });
  }, [router]);
  /** A move that first asks when there are unsaved changes. */
  const moveOrAsk = useCallback(
    (to: string) => {
      if (mustAsk()) setAsking(to);
      else go(to);
    },
    [go],
  );
  useEffect(() => {
    linksReady = true;
    const stop = watchChanges();
    return () => {
      linksReady = false;
      stop();
    };
  }, []);
  // After a move inside the app, the keyboard and a screen reader start at the new screen, as after a page load; the
  // address chosen is no longer waiting.
  useEffect(() => {
    setPending(null);
    unmarkChosen();
    if (first.current) {
      first.current = false;
      return;
    }
    shownMain()?.focus({ preventScroll: true });
  }, [path]);
  // A move that ended without a new address (the same one, or one the server sent elsewhere) waits no more either.
  useEffect(() => {
    if (!moving) {
      setPending(null);
      unmarkChosen();
    }
  }, [moving]);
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
      event.preventDefault();
      moveOrAsk(url.pathname + url.search + url.hash);
    };
    // The pointer resting on an admin link, or a finger on it: its screen is fetched ahead, all of it, so the click shows it
    // at once. Kept for 20 seconds, so what is shown is never older than that (a save fetches everything again).
    const ahead = (event: Event) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || !isAdminPath(url.pathname)) return;
      if (url.pathname === window.location.pathname) return;
      const href = url.pathname + url.search;
      const now = Date.now();
      if (now - (fetchedAhead.get(href) ?? 0) < 20_000) return;
      fetchedAhead.set(href, now);
      router.prefetch(href, { kind: "full" } as unknown as Parameters<typeof router.prefetch>[1]);
    };
    const onMove = (event: Event) => moveOrAsk((event as CustomEvent<string>).detail);
    document.addEventListener("pointerover", ahead);
    document.addEventListener("pointerdown", ahead);
    document.addEventListener("focusin", ahead);
    document.addEventListener("click", onClick);
    window.addEventListener(MOVE, onMove);
    window.addEventListener(RELOAD, reload);
    return () => {
      document.removeEventListener("pointerover", ahead);
      document.removeEventListener("pointerdown", ahead);
      document.removeEventListener("focusin", ahead);
      document.removeEventListener("click", onClick);
      window.removeEventListener(MOVE, onMove);
      window.removeEventListener(RELOAD, reload);
    };
  }, [moveOrAsk, reload, router]);
  // While the next screen loads (or a saved screen is fetched again), the screen shown is marked busy for screen readers.
  useEffect(() => {
    const shown = moving ? shownMain() : undefined;
    if (!shown) return;
    shown.setAttribute("aria-busy", "true");
    return () => shown.removeAttribute("aria-busy");
  }, [moving]);
  return (
    <>
      <Modal
        isOpen={asking !== null}
        onClose={() => setAsking(null)}
        role="alertdialog"
        title="Leave without saving?"
        actions={
          <>
            <Button onPress={() => setAsking(null)}>Stay</Button>
            <Button
              color="danger"
              onPress={() => {
                const to = asking;
                setAsking(null);
                if (to) go(to);
              }}
            >
              Leave
            </Button>
          </>
        }
      >
        <p>The changes on this screen are not saved. If you leave now, they are lost.</p>
      </Modal>
    </>
  );
}
