"use client";
// The admin shell: the menu with the account menu and Sign out (`AdminMenu`, drawn once by the layout), and one screen inside
// it with its top bar, title and footer (`AdminFrame`, drawn by each screen).
import {
  ShellFrame,
  ShellScreen,
  useInShellFrame,
  type BellItem,
  type HeaderBell,
} from "@oks-page/admin";
import { usePathname, useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { useMediaQuery, type CommandPaletteItem } from "oks-ui";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useAdminAppearance, useMenuHints } from "./admin-appearance-context";
import { request } from "./admin-request";
import { useAdminBrand } from "./admin-brand-context";
import { navHas, navLeaves, placeOf, withoutMenu, type NavItem } from "./admin-nav";
import { adminMove, useAdminMove, usePendingPath } from "./admin-navigation";
import type { NeedItem } from "./dashboard-needs";
import { LockCard } from "./lock-screen";
import { navIcon } from "./nav-icons";
import { forgetAdminPage, noteAdminPage } from "./last-admin-page";

async function signOut() {
  await request("/api/auth/sign-out", { json: {} });
  forgetAdminPage();
  adminMove("/admin/login");
}

/** What Ctrl+K can jump to without a lookup: every menu item, and the settings screens for those who may open settings. */
export function paletteItems(nav: NavItem[]): CommandPaletteItem[] {
  const items: (CommandPaletteItem & { href: string })[] = navLeaves(nav)
    // The settings screens are listed on their own below.
    .filter((n) => !n.href.startsWith("/admin/settings/"))
    .map((n) => ({
      id: `go:${n.key}`,
      label: n.label,
      group: "Go to",
      href: n.href,
    }));
  if (nav.length > 0)
    items.push({
      id: "go:appearance",
      label: "Appearance",
      group: "Go to",
      keywords: ["look", "dark", "light", "colour", "color", "theme"],
      href: "/admin/account/appearance",
    });
  if (navHas(nav, "settings")) {
    for (const [path, label] of SETTINGS_SCREENS)
      items.push({
        id: `settings:${path}`,
        label: `Settings: ${label}`,
        group: "Settings",
        keywords: ["settings", label],
        href: `/admin/settings/${path}`,
      });
    for (const [path, label] of [
      ["backups", "Backups"],
      ["updates", "Updates"],
      ["health", "Site health"],
    ] as const)
      items.push({
        id: `settings:${path}`,
        label: `Settings: ${label}`,
        group: "Settings",
        keywords: ["settings", label],
        href: `/admin/tools/${path}`,
      } as CommandPaletteItem & { href: string });
  }
  return items;
}

const SETTINGS_SCREENS: [string, string][] = [
  ["general", "General"],
  ["look", "Look"],
  ["themes", "Themes"],
  ["media", "Media"],
  ["reading", "Reading"],
  ["writing", "Writing"],
  ["languages", "Languages"],
  ["search-engines", "Search engines"],
  ["redirects", "Redirects"],
  ["privacy", "Privacy"],
  ["security", "Security"],
  ["email", "Email"],
  ["domains", "Domains"],
  ["maintenance", "Maintenance"],
  ["advanced", "Advanced"],
];

/** Pages and posts whose title holds the words typed (the API leaves out what the person may not edit). */
async function searchEntries(query: string): Promise<CommandPaletteItem[]> {
  const answer = await request<{
    hits?: { id: string; type: "page" | "post"; title: string; status: string }[];
  }>(`/api/admin/entries?q=${encodeURIComponent(query)}`);
  if (!answer.ok) return [];
  return (answer.body?.hits ?? []).map((h) => ({
    id: `entry:${h.id}`,
    label: h.title || "(no title)",
    description: `${h.type === "page" ? "Page" : "Post"} · ${h.status}`,
    group: "Pages and posts",
    href: `/admin/${h.type === "page" ? "pages" : "posts"}/${h.id}`,
  }));
}

/**
 * The choice between the menu and the icon rail, or undefined while the person has not chosen. It is kept with the person on
 * the site (their appearance), so it follows them to every browser; the server hands it over with the page, so the menu is
 * drawn right the first time.
 */
function useRememberedCollapse(): [boolean | undefined, (next: boolean) => void] {
  const { menuCollapsed } = useAdminAppearance();
  const [value, setValue] = useState<boolean | undefined>(menuCollapsed ?? undefined);
  const remember = useCallback((next: boolean) => {
    setValue(next);
    // Saved in the background; if it cannot be, the choice lasts until the page is left.
    void request("/api/admin/appearance", { method: "PUT", json: { menuCollapsed: next } });
  }, []);
  return [value, remember];
}

/** Calls back when the mode written on <html> changes. */
function watchTheme(changed: () => void): () => void {
  const watcher = new MutationObserver(changed);
  watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => watcher.disconnect();
}

/**
 * The header's light/dark button. A press turns the admin to the other mode at once (no page load) and keeps it as the
 * person's own mode, the same choice as Your account › Appearance. "Match my device" starts from what the device shows.
 */
function useColorModeSwitch(): { dark: boolean; onToggle: () => void } {
  const { mode } = useAdminAppearance();
  const router = useRouter();
  // What the page shows is read from <html data-theme>, which the page's mode script wrote before the first paint (the
  // device's mode, for "match my device"); the server only knows the person's choice.
  const dark = useSyncExternalStore(
    watchTheme,
    () => document.documentElement.getAttribute("data-theme") === "dark",
    () => mode === "dark",
  );
  const onToggle = useCallback(() => {
    const next = dark ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    document.querySelector(".oks-admin")?.setAttribute("data-mode", next);
    // The person's colours for the new mode come with the refreshed layout.
    void request("/api/admin/appearance", { method: "PUT", json: { mode: next } }).then(() =>
      router.refresh(),
    );
  }, [dark, router]);
  return useMemo(() => ({ dark, onToggle }), [dark, onToggle]);
}

/** A screen that wants the icon rail (an editor) tells the menu around it while it is shown. */
/** "yesterday", "3 days ago": how long ago, in the reader's own words. */
function ago(iso: string, now = Date.now()): string {
  const days = Math.round((new Date(iso).getTime() - now) / 86_400_000);
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(days, "day");
}

/**
 * The header's bell (the founder's choice, 11 Dec 2026): the dashboard's "Needs attention" lines, read once when the admin
 * opens, again when the bell is pressed, and again when the menu's own counts change (a comment decided, an update made).
 */
function useBell(commentsWaiting: number, updateWaiting: boolean): HeaderBell {
  const [items, setItems] = useState<BellItem[] | null>(null);
  const read = useCallback(() => {
    void request<{ items: NeedItem[] }>("/api/admin/attention").then((answer) => {
      if (!answer.ok || !answer.body) return;
      setItems(
        answer.body.items.map((n) => ({
          key: n.key,
          title: n.title,
          text: n.since ? `${n.text} ${ago(n.since)}.` : n.text,
          href: n.href,
          tone: n.kind,
          icon: n.icon,
        })),
      );
    });
  }, []);
  useEffect(read, [read, commentsWaiting, updateWaiting]);
  return useMemo(() => ({ items, onOpen: read }), [items, read]);
}

const RailContext = createContext<((on: boolean) => void) | null>(null);

export interface AdminMenuProps {
  user: { name: string; email: string; photo?: string | null };
  /** The menu for this person (see `navFor`). */
  nav: NavItem[];
  product: string;
  version: string;
  children: ReactNode;
}

/**
 * The menu, drawn once by the admin layout around every screen (audit Q1): it stays while the person moves between screens,
 * so it keeps its place, its open groups and its rail. The screen inside is an `AdminFrame`. The addresses drawn without
 * a menu (signing in and the like, see `withoutMenu`) get the screen alone.
 */
export function AdminMenu({ user, nav, product, version, children }: AdminMenuProps) {
  const path = usePathname() ?? "/admin";
  // Kept so that "Sign in again", after a session ends, goes back to this page.
  useEffect(() => noteAdminPage(path), [path]);
  const brand = useAdminBrand();
  const items = useMemo(() => paletteItems(nav), [nav]);
  const canSearch = navHas(nav, "pages") || navHas(nav, "posts");
  const onSearch = useCallback(searchEntries, []);
  // The menu starts as the icon rail below 1100 px unless the person chose; a choice is remembered.
  const narrow = useMediaQuery("(max-width: 1100px)");
  const [remembered, remember] = useRememberedCollapse();
  // An editor asks for the rail while it is open; unfolding it there is not remembered.
  const [rail, setRailState] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  const setRail = useCallback((on: boolean) => {
    setRailState(on);
    setUnfolded(false);
  }, []);
  const hints = useMenuHints();
  const colorMode = useColorModeSwitch();
  const bell = useBell(hints.commentsWaiting, hints.updateWaiting);
  const [locked, setLocked] = useState(false);
  // After how many minutes away the admin locked itself (the card says so); none after Lock now.
  const [awayFor, setAwayFor] = useState<number | null>(null);
  const lockNow = useCallback((minutes: number | null = null) => {
    void request("/api/admin/lock", { json: {} }).then((answer) => {
      if (!answer.ok) return;
      setAwayFor(minutes);
      setLocked(true);
    });
  }, []);
  // Lock when away (Settings › Security): after the chosen minutes without a key, a click, a touch or a scroll, the admin
  // locks itself as with Lock now. Work in another tab of the admin counts as use too (it writes the time it was last used).
  const lockAfter = hints.lockAfterMinutes;
  useEffect(() => {
    if (!lockAfter || locked) return;
    const KEY = "oks-admin-used";
    const wait = lockAfter * 60_000;
    let last = Date.now();
    let wrote = 0;
    const used = () => {
      last = Date.now();
      // At most once in 10 seconds, so busy typing does not write all the time.
      if (last - wrote > 10_000) {
        wrote = last;
        try {
          localStorage.setItem(KEY, String(last));
        } catch {
          // Storage may be off; this tab still counts its own use.
        }
      }
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
    for (const e of events) window.addEventListener(e, used, { passive: true, capture: true });
    const timer = window.setInterval(
      () => {
        let other = 0;
        try {
          other = Number(localStorage.getItem(KEY) ?? 0);
        } catch {
          // Storage may be off: only this tab's own use counts.
        }
        if (Date.now() - Math.max(last, other) >= wait) lockNow(lockAfter);
      },
      Math.min(15_000, wait / 2),
    );
    return () => {
      for (const e of events) window.removeEventListener(e, used, { capture: true });
      window.clearInterval(timer);
    };
  }, [lockAfter, locked, lockNow]);
  // While locked, the admin behind the card can be neither reached nor read aloud; it keeps what was being written.
  useEffect(() => {
    const shell = document.querySelector(".oks-shell");
    if (!shell) return;
    shell.toggleAttribute("inert", locked);
    shell.toggleAttribute("data-locked", locked);
  }, [locked]);
  const move = useAdminMove();
  // The item just pressed is marked at once, before its screen arrives.
  const chosen = usePendingPath();
  const place = placeOf(chosen ?? path);
  const shellNav = useMemo(
    () =>
      nav.map((n) => {
        const icon = navIcon(n.key);
        // What is waiting, beside the place that deals with it.
        const waiting =
          n.key === "comments"
            ? hints.commentsWaiting
            : n.key === "plugins"
              ? hints.pluginUpdates
              : 0;
        return {
          ...n,
          ...(icon ? { icon } : {}),
          ...(waiting > 0 ? { badge: String(waiting) } : {}),
        };
      }),
    [nav, hints.commentsWaiting, hints.pluginUpdates],
  );
  const account = useMemo(
    () => ({
      name: user.name,
      detail: hints.roleLabel || user.email,
      email: user.email,
      href: "/admin/account",
      ...(user.photo ? { photo: user.photo } : {}),
      menu: [
        {
          key: "profile",
          label: "Your account",
          href: "/admin/account/profile",
          icon: "M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8M6 20v-1a6 6 0 0 1 12 0v1",
        },
        {
          key: "appearance",
          label: "Appearance",
          href: "/admin/account/appearance",
          icon: "M12 21a9 9 0 0 1 0-18c5 0 9 3.6 9 8a4 4 0 0 1-4 4h-2a2 2 0 0 0-1 3.7A1.3 1.3 0 0 1 12 21M7.5 10.5h.01M12 7.5h.01M16.5 10.5h.01",
        },
        {
          key: "view-site",
          label: "View site",
          href: "/",
          icon: "M12 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6M11 13l9-9M15 4h5v5",
          divider: true,
        },
        {
          key: "lock",
          label: "Lock now",
          onSelect: () => lockNow(),
          icon: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2",
        },
        {
          key: "sign-out",
          label: "Sign out",
          onSelect: () => void signOut(),
          icon: "M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2M9 12h12M18 9l3 3-3 3",
        },
      ],
    }),
    [user.name, user.email, user.photo, hints.roleLabel, lockNow],
  );
  // The site's state, for those who look after it: from the bell's lines, where what is broken is red.
  const manages = navHas(nav, "settings");
  const broken = bell.items?.find((n) => n.tone === "err");
  const footer = useMemo(
    () => ({
      product: brand.name || product,
      ...(brand.name ? {} : { logoName: product }),
      version,
      ...(hints.site?.name ? { site: hints.site.name } : {}),
      ...(brand.footerText ? { text: brand.footerText } : {}),
      ...(brand.helpHref ? { helpHref: brand.helpHref } : {}),
      ...(manages && bell.items
        ? {
            status: broken
              ? { ok: false, text: "Something is not working", href: broken.href }
              : { ok: true, text: "All systems working" },
            links: [
              { label: "What's new", href: "/admin/tools/updates" },
              { label: "Privacy", href: "/admin/settings/privacy" },
            ],
          }
        : {}),
    }),
    [
      brand.name,
      brand.footerText,
      brand.helpHref,
      product,
      version,
      hints.site?.name,
      manages,
      bell.items,
      broken,
    ],
  );
  const shellBrand = useMemo(
    () =>
      brand.name || brand.logoUrl
        ? { name: brand.name, ...(brand.logoUrl ? { logoUrl: brand.logoUrl } : {}) }
        : undefined,
    [brand.name, brand.logoUrl],
  );
  if (withoutMenu(path)) return <>{children}</>;
  return (
    <ShellFrame
      nav={shellNav}
      {...(hints.updateWaiting
        ? {
            notice: {
              title: "Update available",
              text: "A new version is ready. Your site stays online while it updates.",
              href: "/admin/tools/updates",
              action: "See what's new",
            },
          }
        : {})}
      collapsed={rail ? !unfolded : (remembered ?? narrow)}
      onCollapsedChange={rail ? (collapsed) => setUnfolded(!collapsed) : remember}
      account={account}
      siteLink={SITE_LINK}
      colorMode={colorMode}
      {...(nav.length > 0 ? { bell } : {})}
      {...(hints.site ? { site: { ...hints.site, href: "/admin" } } : {})}
      selectedKey={nav.find((n) => n.covers?.includes(place))?.key ?? place}
      footer={footer}
      {...(shellBrand ? { brand: shellBrand } : {})}
      searchItems={items}
      {...(canSearch ? { onSearch } : {})}
      onNavigate={move}
    >
      <RailContext.Provider value={setRail}>{children}</RailContext.Provider>
      {locked
        ? createPortal(
            <div className="oks-lock-cover">
              <LockCard
                siteName={hints.site?.name || brand.name || product}
                person={user}
                passkeys={hints.passkeys}
                keeps
                {...(awayFor ? { awayFor } : {})}
                onUnlocked={() => setLocked(false)}
              />
            </div>,
            document.querySelector(".oks-admin") ?? document.body,
          )
        : null}
    </ShellFrame>
  );
}

const SITE_LINK = { label: "View site", href: "/" };

export interface AdminFrameProps {
  title: string;
  /** A line under the title, and buttons at the end of its line. */
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** The screen draws its own title line (`ScreenHead`). */
  ownHead?: boolean;
  breadcrumbs?: { label: string; href?: string }[];
  /** An editor needs the width: the menu starts as the icon rail there, and unfolding it there is not remembered. */
  rail?: boolean;
  /** The screen draws its own top bar (the page and post editors). */
  ownBar?: boolean;
  /** The one button of the phone's title line, usually "New". */
  phoneAction?: ReactNode;
  children: ReactNode;
}

/** One screen of the admin, inside the menu that the layout draws (`AdminMenu`): its header, title and body. */
export function AdminFrame({
  title,
  subtitle,
  actions,
  ownHead = false,
  breadcrumbs,
  rail = false,
  ownBar = false,
  phoneAction,
  children,
}: AdminFrameProps) {
  const setRail = useContext(RailContext);
  // Before the screen is painted, so the menu does not show unfolded first; a screen left behind gives the rail back.
  useLayoutEffect(() => {
    if (!rail || !setRail) return;
    setRail(true);
    return () => setRail(false);
  }, [rail, setRail]);
  return (
    <ShellScreen
      title={title}
      {...(subtitle ? { subtitle } : {})}
      {...(actions ? { actions } : {})}
      ownHead={ownHead || ownBar}
      ownBar={ownBar}
      {...(breadcrumbs ? { breadcrumbs } : {})}
      {...(phoneAction ? { phoneAction } : {})}
    >
      {children}
    </ShellScreen>
  );
}

/**
 * A message that takes the place of a screen (a page that is not there, an error; admin-not-found.html, admin-error.html):
 * one white card over the whole screen, with its picture, the title, the words and the buttons in the middle. Beside the
 * menu it is the screen; without the menu (nobody signed in) it is the whole page.
 */
export function AdminMessage({
  title,
  art,
  children,
}: {
  title: string;
  /** What stands above the title: the big "404", or an icon. */
  art?: ReactNode;
  children: ReactNode;
}) {
  const inFrame = useInShellFrame();
  const card = (
    <section className="oks-msg" aria-labelledby="oks-msg-title">
      {art}
      <h1 id="oks-msg-title">{title}</h1>
      {children}
    </section>
  );
  if (inFrame)
    return (
      <ShellScreen title={title} ownHead>
        {card}
      </ShellScreen>
    );
  return (
    <main id="main" tabIndex={-1} className="oks-msg-page">
      {card}
    </main>
  );
}
