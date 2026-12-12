// The admin shell of the approved design (dashboard-simple, 10 December 2026): the side menu on wide screens (a drawer on a
// phone), the header with the search box, "View site" and the account, a "Skip to content" link, and one main area with the
// screen's single h1. The header holds no page trail: a detail page shows a small trail above its title.
//
// It comes in two parts. `ShellFrame` is the menu, the drawer and Ctrl+K: it is drawn once, around every screen, and stays
// while the person moves between screens, so the menu keeps its place. `ShellScreen` is one screen inside it: the header,
// the trail, the title, the screen itself and the footer. `Shell` is both at once.
import {
  AccountBlock,
  NoticeCard,
  SideMenus,
  Sidebar,
  SiteCard,
  type ShellNavItem,
  type SidebarAccount,
  type SidebarNotice,
  type SidebarSite,
} from "./sidebar.js";
import { ScreenHead } from "./screen-head.js";
import {
  FrameContext,
  PHONE_QUERY,
  type ColorModeSwitch,
  type FrameValue,
  type HeaderBell,
} from "./frame-context.js";
import { BellButton } from "./bell.js";
import { ShellFooter, TabStrip, type FooterInfo, type TabStripProps } from "./tabs.js";
import {
  Breadcrumbs,
  BreadcrumbItem,
  Button,
  CommandPalette,
  Drawer,
  useCommandPalette,
  useMediaQuery,
  type CommandPaletteItem,
} from "oks-ui";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

/** The parts of the shell that stay while the person moves between screens: the menu, the drawer and Ctrl+K. */
export interface ShellFrameProps {
  /** The main menu. A count goes in an item's `badge`; it is read as part of the item's name. */
  nav: ShellNavItem[];
  /** The sidebar is the icon rail. The caller remembers the choice for each person (D110); a change of this value is followed. */
  collapsed?: boolean;
  /** Who is signed in, at the end of the header, with the account menu. */
  account?: SidebarAccount;
  /** A note card at the foot of the menu (for example that an update is waiting). */
  notice?: SidebarNotice;
  /** The site being looked after, at the top of the menu. */
  site?: SidebarSite;
  onCollapsedChange?: (collapsed: boolean) => void;
  selectedKey: string;
  /** What Ctrl+K (or ⌘K) can jump to. */
  searchItems?: CommandPaletteItem[];
  /**
   * Looks things up as the person types (pages and posts by title). Each result needs an `href`. It is called after a
   * short pause and a late answer to an old question is dropped.
   */
  onSearch?: (query: string) => Promise<CommandPaletteItem[]>;
  onNavigate?: (href: string) => void;
  /** The reading direction of the admin's language. The drawer opens on the start side. */
  dir?: "ltr" | "rtl";
  /** The footer. The owner can hide it (D112): then pass nothing. */
  footer?: FooterInfo;
  /** A way to the public site, in the header ("View site"). */
  siteLink?: { label: string; href: string };
  /** The name (and logo) of the admin, white-label (spec 11, section 5). Leave it out for the product's own look. */
  brand?: { name: string; logoUrl?: string };
  /** The round light/dark button in the header. Leave it out to draw none. */
  colorMode?: ColorModeSwitch;
  /** The bell in the header: the things that need the person. Leave it out to draw none. */
  bell?: HeaderBell;
  /** The screen: a `ShellScreen`. */
  children: ReactNode;
}

/** One screen inside the frame. */
export interface ShellScreenProps {
  /** The screen's title: the one h1 of the page. */
  title: string;
  /** A line under the title. */
  subtitle?: ReactNode;
  /** Buttons at the end of the title's line. */
  actions?: ReactNode;
  /** The screen draws its own head (`ScreenHead`), because its line or buttons change in the browser. */
  ownHead?: boolean;
  /** The screen draws its own top bar (an editor): the shell's side menu, header and footer are left out. */
  ownBar?: boolean;
  /**
   * The way to this screen. A detail page names its parents with an address ("Pages", then "About"): they are drawn as a
   * small trail above the title. A trail without a parent to go back to is not drawn.
   */
  breadcrumbs?: { label: string; href?: string }[];
  /** The one button of the phone's title line, usually "New". */
  phoneAction?: ReactNode;
  /** The tab strip above the main area. Leave it out for a screen without tabs. */
  tabs?: TabStripProps;
  children: ReactNode;
}

export type ShellProps = Omit<ShellFrameProps, "children"> & ShellScreenProps;

/** True inside a `ShellFrame`: a message (a page that is not there, an error) is then drawn as a screen beside the menu. */
export function useInShellFrame(): boolean {
  return useContext(FrameContext) !== null;
}

/** From this width the side menu is drawn beside the screen; below it, it is a drawer opened from the header. */
export const SIDEBAR_QUERY = "(min-width: 1024px)";

const svg = (d: string, className: string) => (
  <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className={className}>
    <path d={d} />
  </svg>
);

export function ShellFrame({
  nav,
  collapsed: collapsedProp = false,
  account,
  notice,
  site,
  onCollapsedChange,
  selectedKey,
  searchItems = [],
  onSearch,
  onNavigate,
  dir = "ltr",
  footer,
  brand,
  siteLink,
  colorMode,
  bell,
  children,
}: ShellFrameProps) {
  const wide = useMediaQuery(SIDEBAR_QUERY);
  const phone = useMediaQuery(PHONE_QUERY) && !wide;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement | null>(null);
  const palette = useCommandPalette({ hotkey: "mod+k" });
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<CommandPaletteItem[]>([]);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const text = query.trim();
    if (!onSearch || text.length < 2) {
      setFound([]);
      setSearching(false);
      return;
    }
    let current = true;
    setSearching(true);
    const timer = setTimeout(() => {
      onSearch(text)
        .then((items) => {
          if (current) setFound(items);
        })
        .catch(() => {
          if (current) setFound([]);
        })
        .finally(() => {
          if (current) setSearching(false);
        });
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, onSearch]);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [collapsed, setCollapsed] = useState(collapsedProp);
  // The caller may learn the remembered choice after the first draw (it lives in the browser): follow it.
  useEffect(() => setCollapsed(collapsedProp), [collapsedProp]);
  const toggle = (next: boolean) => {
    setCollapsed(next);
    onCollapsedChange?.(next);
  };
  // The key [ switches between the menu and the rail, unless the person is typing.
  useEffect(() => {
    if (!wide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "[" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return;
      e.preventDefault();
      toggle(!collapsed);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [wide, collapsed]);
  const openSearch = palette.open;
  // Both stay the same function for the life of the frame: a screen closes the drawer once, when it opens.
  const openMenu = useCallback((button: HTMLButtonElement | null) => {
    menuButton.current = button;
    setDrawerOpen(true);
  }, []);
  const closeMenu = useCallback(() => setDrawerOpen(false), []);
  const section = nav.find(
    (item) => item.key === selectedKey || item.children?.some((c) => c.key === selectedKey),
  )?.group;
  const value = useMemo<FrameValue>(
    () => ({
      wide,
      phone,
      openMenu,
      closeMenu,
      openSearch,
      footer,
      siteLink,
      brand,
      section,
      account,
      colorMode,
      bell,
    }),
    [
      wide,
      phone,
      openMenu,
      closeMenu,
      openSearch,
      footer,
      siteLink,
      brand,
      section,
      account,
      colorMode,
      bell,
    ],
  );
  return (
    <div className="oks-shell" dir={dir} ref={setRoot}>
      <a className="oks-skip" href="#main">
        Skip to content
      </a>
      {wide ? (
        <Sidebar
          nav={nav}
          selectedKey={selectedKey}
          collapsed={collapsed}
          onCollapsedChange={toggle}
          {...(notice ? { notice } : {})}
          {...(site ? { site } : {})}
        />
      ) : null}
      <FrameContext.Provider value={value}>{children}</FrameContext.Provider>
      {wide ? null : (
        <Drawer
          // Inside the shell: at the end of the page the look's colours and the menu's styles would not reach it.
          {...(root ? { container: root } : {})}
          isOpen={drawerOpen}
          onClose={() => {
            setDrawerOpen(false);
            menuButton.current?.focus();
          }}
          title="Menu"
          position={dir === "rtl" ? "right" : "left"}
        >
          <div className="oks-drawer-menu">
            {site ? <SiteCard site={site} collapsed={false} /> : null}
            <SideMenus nav={nav} selectedKey={selectedKey} collapsed={false} />
            {notice ? <NoticeCard notice={notice} /> : null}
          </div>
        </Drawer>
      )}
      <CommandPalette
        // Inside the shell, so the look's colours and font reach it.
        {...(root ? { container: root } : {})}
        {...palette.getPaletteProps()}
        items={[...searchItems, ...found]}
        query={query}
        onQueryChange={setQuery}
        isLoading={searching}
        filter={(items, text) => {
          const words = text.toLowerCase().split(/\s+/).filter(Boolean);
          const matches = (item: CommandPaletteItem) => {
            const hay = [item.label, ...(item.keywords ?? [])].join(" ").toLowerCase();
            return words.every((w) => hay.includes(w));
          };
          // Results of the lookup are already matched on the server; the fixed items are matched here.
          const isFound = (item: CommandPaletteItem) => found.some((f) => f.id === item.id);
          return items.filter((item) => isFound(item) || matches(item));
        }}
        placeholder="Search the admin"
        onSelect={(item) => {
          palette.close();
          setQuery("");
          const href = (item as { href?: string }).href;
          if (href) onNavigate?.(href);
        }}
      />
    </div>
  );
}

/** One screen: the header, the trail, the title, the screen and the footer. It belongs inside a `ShellFrame`. */
export function ShellScreen({
  title,
  subtitle,
  actions,
  ownHead = false,
  ownBar = false,
  breadcrumbs = [],
  phoneAction,
  tabs,
  children,
}: ShellScreenProps) {
  const frame = useContext(FrameContext);
  const phone = Boolean(frame?.phone);
  const brand = frame?.brand;
  // A trail only where there is a parent to go back to (a detail page).
  // The approved boards: the trail names only the pages above this one, all links (the title below says where you are);
  // on a phone only the nearest, with a back arrow ("← Users").
  const parents = breadcrumbs.flatMap((b) => (b.href ? [{ label: b.label, href: b.href }] : []));
  const trail = phone ? parents.slice(-1) : parents;
  const menuButton = useRef<HTMLButtonElement>(null);
  // A new screen closes the drawer: the menu in it was used to get here.
  const closeMenu = frame?.closeMenu;
  useEffect(() => closeMenu?.(), [closeMenu]);
  return (
    // An editor's own bar: the side menu beside it is hidden by the style sheet (`:has`), so it is right from the first paint.
    <div className="oks-shell-body" {...(ownBar ? { "data-bar": "own" } : {})}>
      {ownBar ? null : (
        <header className="oks-header">
          {frame && !frame.wide ? (
            <Button
              ref={menuButton}
              isIconOnly
              variant="bordered"
              radius="full"
              className="oks-header-menu"
              aria-label="Menu"
              onPress={() => frame.openMenu(menuButton.current)}
            >
              {svg("M4 7h16M4 12h16M4 17h16", "oks-header-icon")}
            </Button>
          ) : null}
          {brand && (brand.name || brand.logoUrl) ? (
            <a className="oks-brand" href="/admin">
              {brand.logoUrl ? <img src={brand.logoUrl} alt="" className="oks-brand-logo" /> : null}
              {brand.name ? <span>{brand.name}</span> : <span className="oks-sr-only">Home</span>}
            </a>
          ) : null}
          {phone ? null : (
            <Button
              variant="soft"
              className="oks-header-search"
              aria-keyshortcuts="Control+K"
              startContent={svg("M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12M16 16l4 4", "oks-header-icon")}
              {...(frame ? { onPress: frame.openSearch } : {})}
            >
              <span className="oks-header-search-text">Search pages, posts, settings…</span>
              {/* The key is said by aria-keyshortcuts. oks-ui has no key part yet. */}
              <kbd className="oks-kbd" aria-hidden="true">
                Ctrl K
              </kbd>
            </Button>
          )}
          <span className="oks-header-grow" />
          {frame?.siteLink && !phone ? (
            <Button
              variant="bordered"
              size="sm"
              className="oks-header-site"
              href={frame.siteLink.href}
              target="_blank"
              rel="noopener"
              startContent={svg(
                "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
                "oks-header-icon",
              )}
            >
              {frame.siteLink.label}
              {/* The site opens in a tab of its own, so the admin stays where it was. */}
              <span className="oks-sr-only"> (opens in a new tab)</span>
            </Button>
          ) : null}
          {frame?.colorMode && !phone ? (
            <Button
              isIconOnly
              variant="bordered"
              radius="full"
              className="oks-header-round"
              aria-label={frame.colorMode.dark ? "Switch to light mode" : "Switch to dark mode"}
              onPress={frame.colorMode.onToggle}
            >
              {frame.colorMode.dark
                ? svg(
                    "M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M3 12h1M12 3v1M20 12h1M12 20v1M5.6 5.6l.7.7M18.4 5.6l-.7.7M17.7 17.7l.7.7M6.3 17.7l-.7.7",
                    "oks-header-icon",
                  )
                : svg("M12 3h.4a7.5 7.5 0 0 0 7.9 12.4A9 9 0 1 1 12 3z", "oks-header-icon")}
            </Button>
          ) : null}
          {frame?.bell ? <BellButton bell={frame.bell} /> : null}
          {frame?.account ? (
            <div className="oks-header-me">
              <AccountBlock account={frame.account} collapsed={phone} />
            </div>
          ) : null}
        </header>
      )}
      {tabs ? <TabStrip {...tabs} /> : null}
      <main id="main" tabIndex={-1}>
        {trail.length > 0 && !ownBar ? (
          <div className="oks-trail">
            <Breadcrumbs separator="›">
              {trail.map((b) => (
                <BreadcrumbItem key={b.label} href={b.href} isCurrent={false}>
                  {phone ? (
                    <svg className="oks-trail-back" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M19 12H5M11 6l-6 6 6 6" />
                    </svg>
                  ) : null}
                  {b.label}
                </BreadcrumbItem>
              ))}
            </Breadcrumbs>
          </div>
        ) : null}
        {ownHead ? null : subtitle || actions || phone ? (
          <ScreenHead
            title={title}
            subtitle={subtitle}
            actions={actions}
            {...(phoneAction ? { phoneAction } : {})}
          />
        ) : (
          <h1>{title}</h1>
        )}
        {children}
      </main>
      {frame?.footer && !ownBar ? <ShellFooter info={frame.footer} /> : null}
    </div>
  );
}

/** The frame and one screen at once. */
export function Shell({
  title,
  subtitle,
  actions,
  ownHead,
  ownBar,
  breadcrumbs,
  phoneAction,
  tabs,
  children,
  ...frame
}: ShellProps) {
  return (
    <ShellFrame {...frame}>
      <ShellScreen
        title={title}
        {...(subtitle ? { subtitle } : {})}
        {...(actions ? { actions } : {})}
        {...(ownHead !== undefined ? { ownHead } : {})}
        {...(ownBar !== undefined ? { ownBar } : {})}
        {...(breadcrumbs ? { breadcrumbs } : {})}
        {...(phoneAction ? { phoneAction } : {})}
        {...(tabs ? { tabs } : {})}
      >
        {children}
      </ShellScreen>
    </ShellFrame>
  );
}
