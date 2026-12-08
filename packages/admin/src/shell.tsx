// The admin shell (spec 07, section 3): sidebar on wide screens, drawer below 1025 px, header with breadcrumbs and search,
// a "Skip to content" link, and one main area with the screen's single h1.
//
// It comes in two parts (audit Q1). `ShellFrame` is the menu, the drawer and Ctrl+K: it is drawn once, around every screen,
// and stays while the person moves between screens, so the menu keeps its place and its open groups. `ShellScreen` is one
// screen inside it: the header with its breadcrumbs, the title, the screen itself and the footer. `Shell` is both at once.
import {
  AccountBlock,
  Sidebar,
  SidebarMenu,
  SiteCard,
  type ShellNavItem,
  type SidebarAccount,
  type SidebarNotice,
  type SidebarSite,
} from "./sidebar.js";
import { ScreenHead } from "./screen-head.js";
import { FrameContext, PHONE_QUERY, type FrameValue } from "./frame-context.js";
import { ShellFooter, TabStrip, type FooterInfo, type TabStripProps } from "./tabs.js";
import {
  Breadcrumbs,
  BreadcrumbItem,
  Button,
  CommandPalette,
  Drawer,
  Nav,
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
  /** Who is signed in, at the bottom of the menu. */
  account?: SidebarAccount;
  /** A short note above the account (for example that an update is waiting). */
  notice?: SidebarNotice;
  /** The site being looked after, as a card above the menu. */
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
  /** The reading direction of the admin's language. The drawer opens on the start side (oks-ui's own `start` is not built yet). */
  dir?: "ltr" | "rtl";
  /** The slim footer. The owner can hide it (D112): then pass nothing. */
  footer?: FooterInfo;
  /** A way to the public site, at the end of the header ("View site"). */
  siteLink?: { label: string; href: string };
  /** The name (and logo) of the admin, white-label (spec 11, section 5). Leave it out for the product's own look. */
  brand?: { name: string; logoUrl?: string };
  /**
   * The places of the bar at the bottom of a phone (board 7: Home, Pages, Posts, Media). "More" is added after them and
   * opens the whole menu. Leave it out for no bar.
   */
  phoneBar?: ShellNavItem[];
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
  breadcrumbs?: { label: string; href?: string }[];
  /** The one button of the phone's top bar (board 7), usually "New". */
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

/** Below this width the sidebar is a drawer (AD-02). */
export const SIDEBAR_QUERY = "(min-width: 1025px)";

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
  phoneBar,
  children,
}: ShellFrameProps) {
  const wide = useMediaQuery(SIDEBAR_QUERY);
  // The phone layout (board 7) needs its bar of places; a shell without one keeps the Menu header on a phone.
  const phone = useMediaQuery(PHONE_QUERY) && !wide && Boolean(phoneBar);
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
    }),
    [wide, phone, openMenu, closeMenu, openSearch, footer, siteLink, brand, section],
  );
  const menu = (
    <>
      {site ? <SiteCard site={site} collapsed={false} /> : null}
      <SidebarMenu nav={nav} selectedKey={selectedKey} collapsed={false} />
      {account ? (
        <div className="oks-sidebar-foot">
          <AccountBlock account={account} collapsed={false} />
        </div>
      ) : null}
    </>
  );
  return (
    <div
      className="oks-shell"
      dir={dir}
      ref={setRoot}
      {...(phoneBar ? { "data-phone-bar": "" } : {})}
    >
      <a className="oks-skip" href="#main">
        Skip to content
      </a>
      {wide ? (
        <Sidebar
          nav={nav}
          selectedKey={selectedKey}
          collapsed={collapsed}
          onCollapsedChange={toggle}
          {...(account ? { account } : {})}
          {...(notice ? { notice } : {})}
          {...(site ? { site } : {})}
        />
      ) : null}
      <FrameContext.Provider value={value}>{children}</FrameContext.Provider>
      {phone && phoneBar ? (
        <PhoneBar
          places={phoneBar}
          selectedKey={selectedKey}
          onMore={() =>
            openMenu(root?.querySelector<HTMLButtonElement>(".oks-phone-bar button") ?? null)
          }
        />
      ) : null}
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
          {menu}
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

/** One screen: the header, the title, the screen and the footer. It belongs inside a `ShellFrame`. */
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
  // On a phone the screen's head is its top bar (board 7): the header with the trail and the search box is left out.
  const phone = Boolean(frame?.phone);
  const brand = frame?.brand;
  // The trail starts with the menu section, as on the approved boards ("Content / Pages"), unless the screen gave its own.
  const section = frame?.section;
  const trail =
    section && breadcrumbs.length < 2 && breadcrumbs[0]?.label !== section
      ? [
          { label: section },
          ...(breadcrumbs.length ? breadcrumbs : title ? [{ label: title }] : []),
        ]
      : breadcrumbs;
  const menuButton = useRef<HTMLButtonElement>(null);
  // A new screen closes the drawer: the menu in it was used to get here.
  const closeMenu = frame?.closeMenu;
  useEffect(() => closeMenu?.(), [closeMenu]);
  return (
    // An editor's own bar: the side menu beside it is hidden by the style sheet (`:has`), so it is right from the first paint.
    <div className="oks-shell-body" {...(ownBar ? { "data-bar": "own" } : {})}>
      {ownBar || phone ? null : (
        <header className="oks-header">
          {frame && !frame.wide ? (
            <Button ref={menuButton} onPress={() => frame.openMenu(menuButton.current)}>
              Menu
            </Button>
          ) : null}
          {brand && (brand.name || brand.logoUrl) ? (
            <a className="oks-brand" href="/admin">
              {brand.logoUrl ? <img src={brand.logoUrl} alt="" className="oks-brand-logo" /> : null}
              {brand.name ? <span>{brand.name}</span> : <span className="oks-sr-only">Home</span>}
            </a>
          ) : null}
          <Breadcrumbs separator="/">
            {trail.map((b) => (
              <BreadcrumbItem key={b.label} {...(b.href ? { href: b.href } : {})}>
                {b.label}
              </BreadcrumbItem>
            ))}
          </Breadcrumbs>
          <div className="oks-header-tools">
            <Button
              variant="bordered"
              className="oks-header-search"
              aria-keyshortcuts="Control+K"
              startContent={
                <svg
                  viewBox="0 0 24 24"
                  focusable="false"
                  aria-hidden="true"
                  className="oks-header-search-icon"
                >
                  <path d="M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12M16 16l4 4" />
                </svg>
              }
              {...(frame ? { onPress: frame.openSearch } : {})}
            >
              <span className="oks-header-search-text">Search pages, settings, actions</span>
              {/* The key is said by aria-keyshortcuts; drawn as on the approved boards. oks-ui has no key part yet. */}
              <kbd className="oks-kbd" aria-hidden="true">
                Ctrl K
              </kbd>
            </Button>
            {frame?.siteLink ? (
              <Button
                variant="bordered"
                className="oks-header-site"
                href={frame.siteLink.href}
                target="_blank"
                rel="noopener"
              >
                {frame.siteLink.label}
                <svg
                  viewBox="0 0 24 24"
                  focusable="false"
                  aria-hidden="true"
                  className="oks-header-site-icon"
                >
                  <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
                </svg>
                {/* The site opens in a tab of its own, so the admin stays where it was. */}
                <span className="oks-sr-only"> (opens in a new tab)</span>
              </Button>
            ) : null}
          </div>
        </header>
      )}
      {tabs ? <TabStrip {...tabs} /> : null}
      <main id="main" tabIndex={-1}>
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

const moreIcon = (
  <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

/**
 * The bar at the bottom of a phone (board 7): a few places and "More", which opens the whole menu. The place being looked
 * at is marked; a screen that is not one of them marks "More", where it is found.
 */
function PhoneBar({
  places,
  selectedKey,
  onMore,
}: {
  places: ShellNavItem[];
  selectedKey: string;
  onMore: () => void;
}) {
  const items = [
    ...places.map((p) => ({
      key: p.key,
      label: p.label,
      href: p.href,
      icon: p.icon ?? <span aria-hidden="true">{p.label.slice(0, 1)}</span>,
    })),
    { key: "more", label: "More", icon: moreIcon },
  ];
  return (
    <Nav
      aria-label="Quick menu"
      className="oks-phone-bar"
      items={items}
      selectedKey={places.some((p) => p.key === selectedKey) ? selectedKey : "more"}
      onItemSelect={(item) => {
        if (item.key === "more") onMore();
      }}
    />
  );
}
