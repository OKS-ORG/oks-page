// The side menu of the approved admin design (dashboard-simple, 10 December 2026): the site at the top with the button that
// folds the menu to an icon rail, the menu under its headings, Settings at the foot and the update note. The account with
// its small menu sits in the header (shell.tsx). The menu, the buttons, the name tips and the account menu are oks-ui's;
// this file only puts them together.
import { OksLogo } from "./oks-logo.js";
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
  /** Drawn at the foot of the menu, apart from the rest (Settings). */
  foot?: boolean;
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
  /** Shown at the top of the open menu, under the name. */
  email?: string;
}

/** A line of the account menu: a link, or something that happens here (such as signing out). */
export interface AccountAction {
  key: string;
  label: string;
  href?: string;
  onSelect?: () => void;
  /** A 24 px line icon (an SVG path) before the words. */
  icon?: string;
  /** A line under it, apart from what follows. */
  divider?: boolean;
}

/** The site being looked after, as a card above the menu (the approved design). */
export interface SidebarSite {
  name: string;
  address: string;
  href: string;
  /** The site icon (Settings › General), shown in the square; without one the first letter is. */
  icon?: string;
}

export function SiteCard({ site, collapsed }: { site: SidebarSite; collapsed: boolean }) {
  return (
    <a className="oks-site-pick" href={site.href} title={collapsed ? site.name : undefined}>
      <span
        className="oks-site-mark"
        aria-hidden="true"
        {...(site.icon ? { "data-icon": "" } : {})}
      >
        {site.icon ? (
          // The site's own square icon: next/image would only add a resize round trip.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={site.icon} alt="" />
        ) : (
          site.name.trim().slice(0, 1).toUpperCase() || "?"
        )}
      </span>
      <span className={collapsed ? "oks-sr-only" : "oks-site-words"}>
        <b>{site.name}</b>
        <span>{site.address}</span>
      </span>
    </a>
  );
}

/**
 * The product at the top of the menu (dashboard-brand.html): the product's logo, or the name and logo an agency gave the
 * admin (Settings › Branding). It goes to the dashboard.
 */
export function ProductMark({
  brand,
  product,
}: {
  brand?: { name: string; logoUrl?: string } | undefined;
  /** The product's name, from brand.json (D84). */
  product: string;
}) {
  const own = brand && (brand.name || brand.logoUrl);
  return (
    <a
      className={own ? "oks-product oks-brand" : "oks-product"}
      href="/admin"
      aria-label={`${(own && brand.name) || product || "Admin"}, home`}
    >
      {own ? (
        <>
          {brand.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brand.logoUrl} alt="" className="oks-brand-logo" />
          ) : null}
          {brand.name ? <span className="oks-product-name">{brand.name}</span> : null}
        </>
      ) : (
        <OksLogo label="" />
      )}
    </a>
  );
}

/** A note card at the foot of the menu: a short title, a line, and one button. */
export interface SidebarNotice {
  title: string;
  text: string;
  href: string;
  /** The button's words. */
  action: string;
}

export interface SidebarProps {
  nav: ShellNavItem[];
  selectedKey: string;
  /** The icon rail instead of the menu with text. */
  collapsed: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** A note card at the foot, such as "Update available". */
  notice?: SidebarNotice;
  /** The site being looked after (shown in the header since step 348; kept for older callers). */
  site?: SidebarSite;
  /** The name and logo an agency gave the admin, shown at the top instead of the product's logo. */
  brand?: { name: string; logoUrl?: string };
  /** The product's name, from brand.json (D84), for the logo's label. */
  product?: string;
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
  label = "Main menu",
}: Pick<SidebarProps, "nav" | "selectedKey" | "collapsed"> & { label?: string }) {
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
        aria-label={label}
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
  placement = "bottom-end",
}: {
  account: SidebarAccount;
  /** Only the round picture (a phone). */
  collapsed: boolean;
  /** Where the menu opens: under the header's account by default. */
  placement?: "bottom-end" | "top-start";
}) {
  // The first letters of the first two words, as the approved design draws them ("Omkar Sahu": "OS").
  const initial =
    account.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.slice(0, 1).toUpperCase())
      .join("") || "?";
  const avatar = account.photo ? (
    <span className="oks-avatar" aria-hidden="true" data-photo="">
      {/* A 32 px photo from the site's own library: next/image would only add a resize round trip. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={account.photo} alt="" />
    </span>
  ) : (
    <span className="oks-avatar" aria-hidden="true" data-initial={initial} />
  );
  const content = (
    <span className="oks-account-line">
      {/* The letter is drawn by the style sheet: as text it would read "A Anna…", not the words the button's name says. */}
      {avatar}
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
      {collapsed || !account.menu?.length ? null : icon("M6 9l6 6 6-6", "oks-account-caret")}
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
    <Dropdown placement={placement} {...(host ? { portalContainer: host } : {})}>
      <DropdownTrigger>
        <Button variant="ghost" className="oks-account" aria-label={`${shown}, account menu`}>
          {content}
        </Button>
      </DropdownTrigger>
      <DropdownMenu
        aria-label="Account"
        classNames={{ base: "oks-account-menu" }}
        topContent={
          <div className="oks-account-menu-head">
            {avatar}
            <span>
              <b>{account.name}</b>
              {account.email ? <small>{account.email}</small> : null}
            </span>
          </div>
        }
      >
        {account.menu.map((a) => (
          <DropdownItem
            key={a.key}
            textValue={a.label}
            {...(a.href ? { href: a.href } : {})}
            {...(a.onSelect ? { onAction: a.onSelect } : {})}
            {...(a.icon ? { startContent: icon(a.icon, "oks-account-menu-icon") } : {})}
            {...(a.divider ? { showDivider: true } : {})}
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

/** The site, the menu with Settings at its foot, and the note card (the approved design). */
export function SideMenus({
  nav,
  selectedKey,
  collapsed,
}: Pick<SidebarProps, "nav" | "selectedKey" | "collapsed">) {
  const main = nav.filter((n) => !n.foot);
  const foot = nav.filter((n) => n.foot);
  return (
    <>
      <div className="oks-menu-scroll">
        <SidebarMenu nav={main} selectedKey={selectedKey} collapsed={collapsed} />
      </div>
      {foot.length > 0 ? (
        <div className="oks-menu-foot">
          <SidebarMenu
            nav={foot}
            selectedKey={selectedKey}
            collapsed={collapsed}
            label="Settings menu"
          />
        </div>
      ) : null}
    </>
  );
}

/** The note card at the foot of the menu: a title, a line and one button. */
export function NoticeCard({ notice }: { notice: SidebarNotice }) {
  return (
    <div className="oks-notice">
      <b>{notice.title}</b>
      <span>{notice.text}</span>
      <Button href={notice.href} color="primary" variant="solid" size="sm" fullWidth>
        {notice.action}
      </Button>
    </div>
  );
}

/** The sidebar of a wide screen: the site and the fold button, the menu, Settings at its foot, the note card. */
export function Sidebar({
  nav,
  selectedKey,
  collapsed,
  onCollapsedChange,
  notice,
  brand,
  product,
}: SidebarProps) {
  const fold = collapsed ? "Expand menu" : "Collapse menu";
  return (
    <aside className="oks-sidebar" data-collapsed={collapsed}>
      <div className="oks-sidebar-top">
        {collapsed ? null : <ProductMark brand={brand} product={product ?? ""} />}
        {/* No tip: after a press the focus stays on the button, and a tip would cover the menu it just folded. */}
        <Button
          variant="ghost"
          isIconOnly
          size="sm"
          className="oks-menu-toggle"
          aria-label={fold}
          aria-keyshortcuts="["
          onPress={() => onCollapsedChange?.(!collapsed)}
        >
          {icon(collapsed ? "M9 6l6 6-6 6" : "M15 6l-6 6 6 6", "oks-toggle-icon")}
        </Button>
      </div>
      <SideMenus nav={nav} selectedKey={selectedKey} collapsed={collapsed} />
      {notice && !collapsed ? <NoticeCard notice={notice} /> : null}
    </aside>
  );
}
