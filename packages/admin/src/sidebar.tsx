// The side menu (spec 07, sections 3 and 3a; D110, D143; docs/18-new-look.md): two levels, an expanded state with text and an
// icon rail, named groups such as Content and Site, a "Jump to" search, the update note and the account at the bottom. A thin
// layer of our own, because oks-ui's Nav has no rail or sub-items.
import { useEffect, useId, useRef, useState, type ReactNode, useLayoutEffect } from "react";
import { createPortal } from "react-dom";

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
  /** A count beside the name ("3"). In the rail it becomes a small dot; the count stays in the item's name. */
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
}

/** A line of the account menu: a link, or something that happens here (such as signing out). */
export interface AccountAction {
  key: string;
  label: string;
  href?: string;
  onSelect?: () => void;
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
  onNavigate?: (href: string) => void;
  /** Opens the search ("Jump to", Ctrl K). Leave it out for a menu without search. */
  onJump?: () => void;
  /** Who is signed in, at the bottom of the menu. */
  account?: SidebarAccount;
  /** A short note above the account, such as "Update available". */
  notice?: SidebarNotice;
}

function Icon({ item }: { item: ShellNavItem }) {
  return (
    <span className="oks-menu-icon" aria-hidden="true">
      {item.icon ?? item.label.slice(0, 1)}
    </span>
  );
}

/** What a rail item is called: its text, with the count when it has one. */
const nameOf = (item: ShellNavItem): string =>
  item.badge ? `${item.label} (${item.badge})` : item.label;

function Badge({ item }: { item: ShellNavItem }) {
  return item.badge ? (
    <span className="oks-menu-badge" aria-hidden="true">
      {item.badge}
    </span>
  ) : null;
}

/** In the rail a count becomes a small dot; the count is still in the item's name. */
function Dot({ item }: { item: ShellNavItem }) {
  return item.badge ? <span className="oks-menu-dot" aria-hidden="true" /> : null;
}

const OPEN_KEY = "oks-menu-open:";

/** Which sub-menus this person left open, in this browser. A browser that keeps nothing starts with them closed. */
function wasOpen(key: string): boolean {
  try {
    return window.localStorage.getItem(OPEN_KEY + key) === "1";
  } catch {
    return false;
  }
}

function keepOpen(key: string, open: boolean): void {
  try {
    if (open) window.localStorage.setItem(OPEN_KEY + key, "1");
    else window.localStorage.removeItem(OPEN_KEY + key);
  } catch {
    // Nothing is kept: the menu still works.
  }
}

/** An item with sub-items: in the menu it opens under the item, in the rail it opens as a small flyout. */
function Branch({
  item,
  selectedKey,
  collapsed,
}: {
  item: ShellNavItem & { children: MenuLink[] };
  selectedKey: string;
  collapsed: boolean;
}) {
  const id = useId();
  // A screen may name the branch itself (a settings screen without its own line in the menu).
  const holds = item.key === selectedKey || item.children.some((c) => c.key === selectedKey);
  const [open, setOpen] = useState(!collapsed && holds);
  const root = useRef<HTMLLIElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  // Folding the menu closes the sub-menu (a pop-out is only open when asked for); unfolding shows the one in use again, and
  // the ones the person left open.
  useEffect(() => setOpen(!collapsed && (holds || wasOpen(item.key))), [collapsed]);
  const toggle = () => {
    if (!collapsed) keepOpen(item.key, !open);
    setOpen(!open);
  };
  // The menu scrolls, and would cut off a pop-out beside it. "fixed" takes the pop-out out of that list; it is then moved to
  // its place beside the button, from wherever the browser put it, and kept inside the window.
  useLayoutEffect(() => {
    const fly = list.current;
    const from = button.current;
    if (!fly || !from) return;
    const style = fly.style;
    if (!collapsed || !open) {
      style.cssText = "";
      return;
    }
    style.position = "fixed";
    style.inset = "0 auto auto 0";
    const origin = fly.getBoundingClientRect();
    const at = from.getBoundingClientRect();
    const rtl = getComputedStyle(from).direction === "rtl";
    const left = rtl ? at.left - 12 - origin.width : at.right + 12;
    const top = Math.max(8, Math.min(at.top, window.innerHeight - 8 - origin.height));
    style.left = `${left - origin.left}px`;
    style.top = `${top - origin.top}px`;
    const close = (e: Event) => {
      if (!fly.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [collapsed, open]);
  useEffect(() => {
    if (!collapsed || !open) return;
    const away = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [collapsed, open]);
  return (
    <li
      ref={root}
      className="oks-menu-item"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <button
        ref={button}
        type="button"
        className="oks-menu-link"
        aria-expanded={open}
        aria-controls={id}
        {...(holds ? { "data-holds": "true" } : {})}
        {...(collapsed
          ? { "aria-label": nameOf(item), "data-tip": item.label }
          : item.badge
            ? { "aria-label": nameOf(item) }
            : {})}
        onClick={toggle}
      >
        <Icon item={item} />
        {collapsed ? (
          <Dot item={item} />
        ) : (
          <>
            <span className="oks-menu-text">{item.label}</span>
            <Badge item={item} />
            <span className="oks-menu-caret" aria-hidden="true" />
          </>
        )}
      </button>
      <ul ref={list} id={id} className={collapsed ? "oks-flyout" : "oks-submenu"} hidden={!open}>
        {collapsed ? <li className="oks-flyout-title">{item.label}</li> : null}
        {item.children.map((c) => (
          <li key={c.key}>
            <a
              href={c.href}
              {...(c.key === selectedKey ? { "aria-current": "page" as const } : {})}
            >
              {c.label}
            </a>
          </li>
        ))}
      </ul>
    </li>
  );
}

export function SidebarMenu({
  nav,
  selectedKey,
  collapsed,
}: Pick<SidebarProps, "nav" | "selectedKey" | "collapsed">) {
  // Items with the same group sit together under one heading; the heading names a nested list.
  const blocks: { group: string | undefined; items: ShellNavItem[] }[] = [];
  for (const item of nav) {
    const last = blocks[blocks.length - 1];
    if (last && last.group === item.group) last.items.push(item);
    else blocks.push({ group: item.group, items: [item] });
  }
  const row = (item: ShellNavItem) => (
    <MenuRow key={item.key} item={item} selectedKey={selectedKey} collapsed={collapsed} />
  );
  return (
    <nav aria-label="Main menu" className="oks-menu" data-collapsed={collapsed}>
      <ul>
        {blocks.map((block, i) =>
          block.group ? (
            <li key={`${block.group}-${i}`} className="oks-menu-group">
              <span className="oks-menu-heading" id={`oks-group-${i}`} hidden={collapsed}>
                {block.group}
              </span>
              <ul aria-labelledby={`oks-group-${i}`}>{block.items.map(row)}</ul>
            </li>
          ) : (
            block.items.map(row)
          ),
        )}
      </ul>
    </nav>
  );
}

function MenuRow({
  item,
  selectedKey,
  collapsed,
}: {
  item: ShellNavItem;
  selectedKey: string;
  collapsed: boolean;
}) {
  if (item.children && item.children.length > 0)
    return (
      <Branch
        item={{ ...item, children: item.children }}
        selectedKey={selectedKey}
        collapsed={collapsed}
      />
    );
  return (
    <li className="oks-menu-item">
      <a
        className="oks-menu-link"
        href={item.href}
        {...(item.key === selectedKey ? { "aria-current": "page" as const } : {})}
        {...(collapsed
          ? { "aria-label": nameOf(item), "data-tip": item.label }
          : item.badge
            ? { "aria-label": nameOf(item) }
            : {})}
      >
        <Icon item={item} />
        {collapsed ? (
          <Dot item={item} />
        ) : (
          <>
            <span className="oks-menu-text">{item.label}</span>
            <Badge item={item} />
          </>
        )}
      </a>
    </li>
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
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const inside = (
    <>
      <span className="oks-avatar" aria-hidden="true">
        {account.name.trim().slice(0, 1).toUpperCase() || "?"}
      </span>
      {collapsed ? null : (
        <span className="oks-account-text">
          <b>{account.name}</b>
          {account.detail ? <span>{account.detail}</span> : null}
        </span>
      )}
    </>
  );
  const named = collapsed ? { "aria-label": account.name, "data-tip": account.name } : {};
  if (!account.menu || account.menu.length === 0)
    return (
      <a className="oks-account" href={account.href} {...named}>
        {inside}
      </a>
    );
  return (
    <div
      ref={root}
      className="oks-account-box"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
          button.current?.focus();
        }
      }}
      onBlur={(e) => {
        // Tabbing out of the account closes its menu.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <ul id={id} className="oks-account-menu" hidden={!open}>
        {account.menu.map((a) => (
          <li key={a.key}>
            {a.href ? (
              <a href={a.href}>{a.label}</a>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  a.onSelect?.();
                }}
              >
                {a.label}
              </button>
            )}
          </li>
        ))}
      </ul>
      <button
        ref={button}
        type="button"
        className="oks-account"
        aria-expanded={open}
        aria-controls={id}
        {...(collapsed ? { "data-tip": account.name } : {})}
        aria-label={
          account.detail
            ? `Account: ${account.name}, ${account.detail}`
            : `Account: ${account.name}`
        }
        onClick={() => setOpen(!open)}
      >
        {inside}
        {collapsed ? null : (
          <svg
            viewBox="0 0 24 24"
            focusable="false"
            aria-hidden="true"
            className="oks-account-caret"
          >
            <path d="M7 14l5-5 5 5" />
          </svg>
        )}
      </button>
    </div>
  );
}

const CHEVRON = (
  <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className="oks-toggle-icon">
    <path d="M15 6l-6 6 6 6" />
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
}: SidebarProps) {
  // The name of an icon in the rail: a small dark tip beside it, on hover and on keyboard focus. It is drawn outside the
  // scrolling menu (position: fixed), so it is never clipped.
  const [tip, setTip] = useState<{
    text: string;
    top: number;
    start: number;
    host: Element;
  } | null>(null);
  const show = (target: EventTarget | null) => {
    const el = (target as HTMLElement | null)?.closest?.("[data-tip]") as HTMLElement | null;
    if (!collapsed || !el || el.getAttribute("aria-expanded") === "true") return setTip(null);
    const rect = el.getBoundingClientRect();
    const rtl = getComputedStyle(el).direction === "rtl";
    setTip({
      text: el.getAttribute("data-tip") ?? "",
      top: rect.top + rect.height / 2,
      start: rtl ? window.innerWidth - rect.left + 12 : rect.right + 12,
      // Inside the admin's own wrapper, so the colours (CSS variables) reach it; the sidebar itself has a blur, which would
      // make a fixed child position itself against the sidebar.
      host: el.closest(".oks-admin") ?? document.body,
    });
  };
  return (
    <aside
      className="oks-sidebar"
      data-collapsed={collapsed}
      onPointerOver={(e) => show(e.target)}
      onFocus={(e) => show(e.target)}
      onPointerLeave={() => setTip(null)}
      onBlur={() => setTip(null)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setTip(null);
      }}
    >
      <div className="oks-sidebar-top">
        <button
          type="button"
          className="oks-menu-toggle"
          aria-label={collapsed ? "Expand menu" : "Collapse menu"}
          aria-keyshortcuts="["
          data-tip={collapsed ? "Expand menu" : "Collapse menu"}
          onClick={() => onCollapsedChange?.(!collapsed)}
        >
          {CHEVRON}
        </button>
      </div>
      {onJump ? (
        <button
          type="button"
          className="oks-jump"
          aria-keyshortcuts="Control+K"
          {...(collapsed ? { "aria-label": "Jump to", "data-tip": "Jump to (Ctrl K)" } : {})}
          onClick={onJump}
        >
          <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className="oks-jump-icon">
            <circle cx="11" cy="11" r="6" />
            <path d="M16 16l4 4" />
          </svg>
          {collapsed ? null : (
            <>
              <span className="oks-jump-text">Jump to...</span>
              <kbd>Ctrl K</kbd>
            </>
          )}
        </button>
      ) : null}
      <SidebarMenu nav={nav} selectedKey={selectedKey} collapsed={collapsed} />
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
      {tip
        ? createPortal(
            <div
              className="oks-tip"
              role="tooltip"
              style={{ position: "fixed", top: tip.top, insetInlineStart: tip.start }}
            >
              {tip.text}
            </div>,
            tip.host,
          )
        : null}
    </aside>
  );
}
