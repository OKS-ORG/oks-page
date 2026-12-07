// The side menu (spec 07, sections 3 and 3a; D110, D143; docs/18-new-look.md): the logo and the button that folds the
// menu to an icon rail, "Jump to", the menu itself, the update note and the account with its small menu. The menu, the
// buttons, the name tips and the account menu are oks-ui's (docs/20-ui-rules.md); this file only puts them together.
import {
  Button,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  Nav,
  Tooltip,
  type NavItemData,
  type NavRenderItemArgs,
} from "oks-ui";
import { useEffect, useRef, useState, type ReactNode } from "react";

export interface MenuLink {
  key: string;
  label: string;
  href: string;
}

export interface ShellNavItem extends MenuLink {
  /** Drawn in the rail. Its text is still the accessible name. A letter is drawn when there is none. */
  icon?: ReactNode;
  /** Second level. Two levels at most. */
  children?: MenuLink[];
  /** Items with the same group follow each other under one heading (for example "Tools"). No group means the main list. */
  group?: string;
  /** A count beside the name ("3"). */
  badge?: string;
}

export interface SidebarAccount {
  name: string;
  /** A second line: the role or the email. */
  detail?: string;
  /** Where the account itself is; used when there is no menu. */
  href: string;
  /** With a menu, the account is a button that opens it (profile, appearance, sign out). */
  menu?: AccountAction[];
  /** The person's photo (Your account > Profile); without one their first letter is shown. */
  photo?: string;
}

/** A line of the account menu: a link, or something that happens here (such as signing out). */
export interface AccountAction {
  key: string;
  label: string;
  href?: string;
  onSelect?: () => void;
}

/** The site being looked after, as a card above the menu (the approved design). */
export interface SidebarSite {
  name: string;
  address: string;
  href: string;
}

export function SiteCard({ site, collapsed }: { site: SidebarSite; collapsed: boolean }) {
  return (
    <a className="oks-site" href={site.href} title={collapsed ? site.name : undefined}>
      <span className="oks-site-mark" aria-hidden="true">
        {site.name.trim().slice(0, 1).toUpperCase() || "?"}
      </span>
      <span className={collapsed ? "oks-sr-only" : "oks-site-words"}>
        <b>{site.name}</b>
        <span>{site.address}</span>
      </span>
    </a>
  );
}

export interface SidebarNotice {
  text: string;
  href: string;
}

export interface SidebarProps {
  nav: ShellNavItem[];
  selectedKey: string;
  /** The icon rail instead of the menu with text. */
  collapsed: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Opens the search ("Jump to", Ctrl K). Leave it out for a menu without search. */
  onJump?: () => void;
  /** Who is signed in, at the bottom of the menu. */
  account?: SidebarAccount;
  /** A short note above the account, such as "Update available". */
  notice?: SidebarNotice;
  /** The site being looked after. */
  site?: SidebarSite;
}

const OPEN_KEY = "oks-menu-open";

/** The sub-menus this person left open, in this browser. A browser that keeps nothing starts with them closed. */
function keptOpen(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(OPEN_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function keepOpen(keys: string[]): void {
  try {
    window.localStorage.setItem(OPEN_KEY, JSON.stringify(keys));
  } catch {
    // Nothing is kept: the menu still works.
  }
}

/** The item as oks-ui's menu takes it. An item without an icon shows its first letter. */
const asItem = (item: ShellNavItem): NavItemData => ({
  key: item.key,
  label: item.label,
  icon: item.icon ?? <span aria-hidden="true">{item.label.slice(0, 1)}</span>,
  ...(item.children && item.children.length > 0
    ? { children: item.children.map((c) => ({ key: c.key, label: c.label, href: c.href })) }
    : { href: item.href }),
  ...(item.badge ? { badge: item.badge } : {}),
});

/** Items with the same group sit together under one heading. */
export function navData(nav: ShellNavItem[]): NavItemData[] {
  const out: NavItemData[] = [];
  for (const item of nav) {
    if (!item.group) {
      out.push(asItem(item));
      continue;
    }
    const last = out[out.length - 1];
    if (last?.isSection && last.label === item.group) last.children!.push(asItem(item));
    else
      out.push({
        key: `group:${item.group}:${out.length}`,
        label: item.group,
        isSection: true,
        children: [asItem(item)],
      });
  }
  return out;
}

export function SidebarMenu({
  nav,
  selectedKey,
  collapsed,
}: Pick<SidebarProps, "nav" | "selectedKey" | "collapsed">) {
  // The sub-menu that holds the page in use is open; the person's own opened ones stay open.
  const holding = nav
    .filter((n) => n.children?.some((c) => c.key === selectedKey) || n.key === selectedKey)
    .filter((n) => n.children && n.children.length > 0)
    .map((n) => n.key);
  const [expanded, setExpanded] = useState<string[]>(holding);
  // What was kept in the browser is read after the first drawing, so the server and the browser draw the same.
  useEffect(() => {
    setExpanded([...new Set([...holding, ...keptOpen()])]);
  }, [selectedKey]);
  // In the rail oks-ui shows a sub-menu as a fly-out on hover and on focus; a press is not kept.
  const [fly, setFly] = useState<string[]>([]);
  useEffect(() => setFly([]), [collapsed]);
  /** In the rail each place says its name in a small tip, on hover and on keyboard focus. */
  const withTip = ({ item, content, props, hasChildren, depth }: NavRenderItemArgs) => {
    if (hasChildren || !item.href)
      return (
        <button type="button" {...props}>
          {content}
        </button>
      );
    const link = (
      <a {...props} href={item.href}>
        {content}
      </a>
    );
    // A line of a fly-out shows its words already.
    return depth > 0 && item.icon === undefined ? (
      link
    ) : (
      <Tooltip content={item.label} placement="right">
        {link}
      </Tooltip>
    );
  };
  // In the rail a fly-out floats above the page beside its icon (base.css), so the menu keeps its own scrollbar and the
  // hidden fly-outs add no empty space below it. Its place is measured when the pointer or the keyboard reaches the group.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = box.current;
    if (!collapsed || !root) return;
    let shown: HTMLElement | null = null;
    const place = (item: HTMLElement) => {
      const list = item.querySelector<HTMLElement>(":scope > .oksNavGroupList");
      if (!list) return;
      const at = item.getBoundingClientRect();
      // Beside the rail's edge, not the icon's, so the fly-out never covers the rail.
      const rail = (item.closest(".oks-sidebar") ?? item).getBoundingClientRect();
      const rtl = getComputedStyle(item).direction === "rtl";
      const top = Math.max(8, Math.min(at.top, window.innerHeight - list.offsetHeight - 8));
      item.style.setProperty("--oks-fly-top", `${Math.round(top)}px`);
      item.style.setProperty(
        "--oks-fly-start",
        `${Math.round(rtl ? window.innerWidth - rail.left + 4 : rail.right + 4)}px`,
      );
      shown = item;
    };
    const reach = (event: Event) => {
      const item =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>('.oksNavItem[data-has-children="true"]')
          : null;
      if (
        item &&
        root.contains(item) &&
        !item.querySelector(":scope > .oksNavGroupList")?.contains(event.target as Node)
      )
        place(item);
    };
    const again = () => {
      if (shown) place(shown);
    };
    root.addEventListener("pointerover", reach);
    root.addEventListener("focusin", reach);
    root.closest(".oks-menu-scroll")?.addEventListener("scroll", again, { passive: true });
    window.addEventListener("resize", again);
    return () => {
      root.removeEventListener("pointerover", reach);
      root.removeEventListener("focusin", reach);
      root.closest(".oks-menu-scroll")?.removeEventListener("scroll", again);
      window.removeEventListener("resize", again);
    };
  }, [collapsed]);
  return (
    <div className="oks-menu-box" ref={box}>
      <Nav
        aria-label="Main menu"
        items={navData(nav)}
        selectedKey={selectedKey}
        isCollapsed={collapsed}
        expandedKeys={collapsed ? fly : expanded}
        onExpandedChange={(keys) => {
          const next = [...keys];
          if (collapsed) {
            setFly(next);
            return;
          }
          setExpanded(next);
          keepOpen(next);
        }}
        {...(collapsed ? { renderItem: withTip } : {})}
      />
    </div>
  );
}

/** Who is signed in, at the bottom of the menu: a link to the account, or a button that opens the account menu above it. */
export function AccountBlock({
  account,
  collapsed,
}: {
  account: SidebarAccount;
  collapsed: boolean;
}) {
  const initial = account.name.trim().slice(0, 1).toUpperCase() || "?";
  const content = (
    <span className="oks-account-line">
      {/* The letter is drawn by the style sheet: as text it would read "A Anna…", not the words the button's name says. */}
      {account.photo ? (
        <span className="oks-avatar" aria-hidden="true" data-photo="">
          {/* A 32 px photo from the site's own library: next/image would only add a resize round trip. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={account.photo} alt="" />
        </span>
      ) : (
        <span className="oks-avatar" aria-hidden="true" data-initial={initial} />
      )}
      {collapsed ? null : (
        <span className="oks-account-text">
          <b>{account.name}</b>
          {/* A space, so the words read apart ("Anna Administrator"), as the button's name says them. */}
          {account.detail ? (
            <>
              {" "}
              <span>{account.detail}</span>
            </>
          ) : null}
        </span>
      )}
      {/* A menu opens above: the arrow says so. */}
      {collapsed || !account.menu?.length ? null : icon("M7 15l5-5 5 5", "oks-account-caret")}
    </span>
  );
  // The menu is drawn inside the admin, so the look's colours and font reach it.
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => setHost(document.querySelector(".oks-admin")), []);
  // The name starts with the words shown (WCAG 2.5.3), so a person who says what they see reaches the button.
  const shown = account.detail ? `${account.name} ${account.detail}` : account.name;
  if (!account.menu || account.menu.length === 0)
    return (
      <Button
        variant="ghost"
        href={account.href}
        className="oks-account"
        aria-label={`${shown}, account`}
        fullWidth
      >
        {content}
      </Button>
    );
  return (
    <Dropdown
      placement="top-start"
      fullWidth={!collapsed}
      {...(host ? { portalContainer: host } : {})}
    >
      <DropdownTrigger>
        <Button
          variant="ghost"
          className="oks-account"
          aria-label={`${shown}, account menu`}
          fullWidth={!collapsed}
        >
          {content}
        </Button>
      </DropdownTrigger>
      <DropdownMenu aria-label="Account">
        {account.menu.map((a) => (
          <DropdownItem
            key={a.key}
            {...(a.href ? { href: a.href } : {})}
            {...(a.onSelect ? { onAction: a.onSelect } : {})}
          >
            {a.label}
          </DropdownItem>
        ))}
      </DropdownMenu>
    </Dropdown>
  );
}

const icon = (d: string, className: string) => (
  <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className={className}>
    <path d={d} />
  </svg>
);

/** The sidebar of a wide screen: the logo and the button that switches between the menu and the rail, the search, the menu, the account. */
export function Sidebar({
  nav,
  selectedKey,
  collapsed,
  onCollapsedChange,
  onJump,
  account,
  notice,
  site,
}: SidebarProps) {
  const fold = collapsed ? "Expand menu" : "Collapse menu";
  return (
    <aside className="oks-sidebar" data-collapsed={collapsed}>
      <div className="oks-sidebar-top">
        <Button
          variant="ghost"
          isIconOnly
          className="oks-menu-toggle"
          aria-label={fold}
          aria-keyshortcuts="["
          onPress={() => onCollapsedChange?.(!collapsed)}
        >
          {icon("M15 6l-6 6 6 6", "oks-toggle-icon")}
        </Button>
      </div>
      {onJump ? (
        <Button
          variant="bordered"
          className="oks-jump"
          isIconOnly={collapsed}
          fullWidth={!collapsed}
          aria-keyshortcuts="Control+K"
          {...(collapsed ? { "aria-label": "Jump to" } : {})}
          {...(collapsed
            ? {}
            : {
                startContent: icon(
                  "M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12M16 16l4 4",
                  "oks-jump-icon",
                ),
              })}
          onPress={onJump}
        >
          {collapsed ? (
            icon("M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12M16 16l4 4", "oks-jump-icon")
          ) : (
            <span className="oks-jump-line">
              <span>Jump to...</span>
              <kbd>Ctrl K</kbd>
            </span>
          )}
        </Button>
      ) : null}
      {site ? <SiteCard site={site} collapsed={collapsed} /> : null}
      <div className="oks-menu-scroll">
        <SidebarMenu nav={nav} selectedKey={selectedKey} collapsed={collapsed} />
      </div>
      {notice || account ? (
        <div className="oks-sidebar-foot">
          {notice && !collapsed ? (
            <a className="oks-notice" href={notice.href}>
              {notice.text}
            </a>
          ) : null}
          {account ? <AccountBlock account={account} collapsed={collapsed} /> : null}
        </div>
      ) : null}
    </aside>
  );
}
