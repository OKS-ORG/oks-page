"use client";
// The admin shell around a screen: the menu, the top bar, the footer, and the account menu with Sign out.
import { Shell } from "@oks-page/admin";
import "@oks-page/admin/shell.css";
import "@oks-page/admin/base.css";
import { useMediaQuery, type CommandPaletteItem } from "oks-ui";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useAdminAppearance, useMenuHints } from "./admin-appearance-context";
import { useAdminBrand } from "./admin-brand-context";
import { navHas, navLeaves, type NavItem } from "./admin-nav";
import { useAdminMove } from "./admin-navigation";
import { navIcon } from "./nav-icons";

async function signOut() {
  await fetch("/api/auth/sign-out", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  window.location.assign("/admin/login");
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
  ["site-editor", "Site editor"],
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
  const response = await fetch(`/api/admin/entries?q=${encodeURIComponent(query)}`);
  if (!response.ok) return [];
  const body = (await response.json()) as {
    hits: { id: string; type: "page" | "post"; title: string; status: string }[];
  };
  return body.hits.map((h) => ({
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
    void fetch("/api/admin/appearance", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ menuCollapsed: next }),
    }).catch(() => undefined);
  }, []);
  return [value, remember];
}

export interface AdminFrameProps {
  user: { name: string; email: string };
  /** The menu for this person (see `navFor`). */
  nav: NavItem[];
  product: string;
  version: string;
  selectedKey: string;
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
  children: ReactNode;
}

export function AdminFrame({
  user,
  nav,
  product,
  version,
  selectedKey,
  title,
  subtitle,
  actions,
  ownHead = false,
  breadcrumbs,
  rail = false,
  ownBar = false,
  children,
}: AdminFrameProps) {
  const brand = useAdminBrand();
  const items = useMemo(() => paletteItems(nav), [nav]);
  const canSearch = navHas(nav, "pages") || navHas(nav, "posts");
  const onSearch = useCallback(searchEntries, []);
  // The menu starts as the icon rail below 1100 px unless the person chose; a choice is remembered.
  const narrow = useMediaQuery("(max-width: 1100px)");
  const [remembered, remember] = useRememberedCollapse();
  const [unfolded, setUnfolded] = useState(false);
  const hints = useMenuHints();
  const move = useAdminMove();
  return (
    <Shell
      nav={nav.map((n) => {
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
      })}
      {...(hints.updateWaiting
        ? {
            notice: {
              text: "Update available. Open Updates to see what is new.",
              href: "/admin/tools/updates",
            },
          }
        : {})}
      collapsed={rail ? !unfolded : (remembered ?? narrow)}
      onCollapsedChange={rail ? (collapsed) => setUnfolded(!collapsed) : remember}
      account={{
        name: user.name,
        detail: hints.roleLabel || user.email,
        href: "/admin/account",
        menu: [
          { key: "profile", label: "Profile", href: "/admin/account/profile" },
          { key: "appearance", label: "Appearance", href: "/admin/account/appearance" },
          { key: "sign-out", label: "Sign out", onSelect: () => void signOut() },
        ],
      }}
      siteLink={{ label: "View site", href: "/" }}
      {...(hints.site ? { site: { ...hints.site, href: "/admin" } } : {})}
      selectedKey={nav.find((n) => n.covers?.includes(selectedKey))?.key ?? selectedKey}
      title={title}
      {...(subtitle ? { subtitle } : {})}
      {...(actions ? { actions } : {})}
      ownHead={ownHead || ownBar}
      ownBar={ownBar}
      {...(breadcrumbs ? { breadcrumbs } : {})}
      footer={{
        product: brand.name || product,
        version,
        ...(brand.footerText ? { text: brand.footerText } : {}),
        ...(brand.helpHref ? { helpHref: brand.helpHref } : {}),
      }}
      {...(brand.name || brand.logoUrl
        ? { brand: { name: brand.name, ...(brand.logoUrl ? { logoUrl: brand.logoUrl } : {}) } }
        : {})}
      searchItems={items}
      {...(canSearch ? { onSearch } : {})}
      onNavigate={move}
    >
      {children}
    </Shell>
  );
}
