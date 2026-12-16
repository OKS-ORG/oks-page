// The admin menu. Each person sees only the places they may use; the screens check the rule again on the server.
export interface NavLeaf {
  key: string;
  label: string;
  href: string;
}

export interface NavItem extends NavLeaf {
  /** The heading the item sits under in the menu ("Content", "Website", "People", "Grow"). Dashboard has none. */
  group?: string;
  /** Other screens that belong to this place: the menu marks it while one of them is open. */
  covers?: string[];
  /** The lines under an item that opens in place (one level). The approved menu (10 December 2026) has none. */
  children?: NavLeaf[];
  /** Drawn at the foot of the menu, apart from the rest (Settings, in the approved design). */
  foot?: boolean;
}

/** What the menu needs to know besides the person's rights. */
export interface NavFlags {
  /** The site holds an active Agency key: the Agency dashboard has its own heading. */
  agency?: boolean;
  /** The content types the site made (Cakes): each has its own line under Content, after Media (content-cakes.html). */
  types?: { key: string; label: string }[];
  /** Menus hidden in Settings › Turn features on or off. */
  hidden?: string[];
}

/** The menu key of a content type's own line. */
export const typePlace = (key: string) => `type:${key}`;

const ANY = (can: (capability: string) => boolean, capabilities: string[]) =>
  capabilities.some((c) => can(c));

type Rule = NavLeaf & { needs: string[] };

/** One place of the menu. */
type Entry = Rule & {
  group?: string;
  covers?: string[];
  foot?: boolean;
  /** Shown only when the place with this key is not (Menus, for someone who may not open Themes). */
  unless?: string;
  /** Shown only with an active Agency key. */
  agency?: boolean;
};

const WRITING = ["content.create", "content.edit_own", "content.edit_any"];
const SETTINGS = ["settings.manage"];
const rule = (key: string, label: string, href: string, needs: string[] = SETTINGS): Rule => ({
  key,
  label,
  href,
  needs,
});

/**
 * The screens that sit in the Settings list (settings-links.tsx) rather than in the menu: the menu marks Settings while one
 * of them is open.
 */
const IN_SETTINGS = [
  "general",
  "backups",
  "updates",
  "health",
  "publish",
  "import",
  "tools",
  "handoff",
  "collect",
  "privacy-requests",
  "connector",
  "content",
];

/** In the order of the approved side menu (10 December 2026, dashboard-simple). */
const ENTRIES: Entry[] = [
  rule("home", "Dashboard", "/admin", []),
  { ...rule("pages", "Pages", "/admin/pages", WRITING), group: "Content" },
  { ...rule("posts", "Posts", "/admin/posts", WRITING), group: "Content", covers: ["taxonomies"] },
  {
    ...rule("media", "Media", "/admin/media", ["media.upload", "media.edit_own", "media.edit_any"]),
    group: "Content",
  },
  // The approved menu has no "Content types" line: it is in the Settings list (Features). Someone who may not open
  // Settings still reaches it here. Each type a site made gets its own line after Media (navFor).
  {
    ...rule("content", "Content types", "/admin/content", [
      "content_types.manage",
      "content.publish_any",
    ]),
    group: "Content",
    unless: "settings",
  },
  {
    ...rule("themes", "Themes", "/admin/themes"),
    group: "Website",
    covers: ["look", "site-editor", "menus"],
  },
  // Someone who may change the menus but not the themes still reaches them.
  {
    ...rule("menus", "Menus", "/admin/menus", ["menus.manage"]),
    group: "Website",
    unless: "themes",
  },
  { ...rule("plugins", "Plugins", "/admin/tools/plugins", ["plugins.manage"]), group: "Website" },
  { ...rule("comments", "Inbox", "/admin/inbox", ["comments.moderate"]), group: "People" },
  { ...rule("users", "Users", "/admin/users", ["users.manage"]), group: "People" },
  { ...rule("statistics", "Insights", "/admin/insights"), group: "Grow" },
  {
    ...rule("agency", "Agency dashboard", "/admin/tools/agency"),
    group: "Agency",
    agency: true,
  },
  { ...rule("settings", "Settings", "/admin/settings/general"), foot: true, covers: IN_SETTINGS },
];

/** The menu items a person with these capabilities sees. Dashboard is for everyone who is signed in. */
export function navFor(can: (capability: string) => boolean, flags: NavFlags = {}): NavItem[] {
  const mine = (r: Rule) => r.needs.length === 0 || ANY(can, r.needs);
  const shown = ENTRIES.filter(
    (e) => mine(e) && (!e.agency || flags.agency === true) && !(flags.hidden ?? []).includes(e.key),
  );
  const items: NavItem[] = shown
    .filter((e) => !e.unless || !shown.some((s) => s.key === e.unless))
    .map(({ key, label, href, group, covers, foot }) => ({
      key,
      label,
      href,
      ...(group ? { group } : {}),
      ...(covers ? { covers } : {}),
      ...(foot ? { foot } : {}),
    }));
  // Whoever may write gets a line for each type the site made, after Media (or after the other Content lines).
  if (!ANY(can, WRITING) || !flags.types?.length) return items;
  const own: NavItem[] = flags.types.map((t) => ({
    key: typePlace(t.key),
    label: t.label,
    href: `/admin/content/${t.key}`,
    group: "Content",
  }));
  const media = items.findIndex((i) => i.key === "media");
  const after = media >= 0 ? media : items.findLastIndex((i) => i.group === "Content");
  items.splice(after + 1, 0, ...own);
  return items;
}

/**
 * Where each screen sits in the menu, by its address: the first that fits wins. The menu is drawn once, around every
 * screen (admin-layout.tsx), so it marks the place from the address rather than from each screen.
 */
const PLACES: [string, string][] = [
  ["/admin/pages", "pages"],
  ["/admin/restore", "pages"],
  ["/admin/posts", "posts"],
  ["/admin/categories", "taxonomies"],
  ["/admin/tags", "taxonomies"],
  ["/admin/media", "media"],
  ["/admin/inbox", "comments"],
  ["/admin/comments", "comments"],
  ["/admin/settings/themes", "themes"],
  ["/admin/themes", "themes"],
  // Site parts (the page builder for headers, footers, layouts and popups) is part of Themes.
  ["/admin/site-parts", "themes"],
  ["/admin/settings/look", "look"],
  ["/admin/settings/site-editor", "site-editor"],
  ["/admin/menus", "menus"],
  ["/admin/tools/plugins", "plugins"],
  ["/admin/users", "users"],
  ["/admin/content", "content"],
  ["/admin/tools/publish", "publish"],
  ["/admin/tools/import", "import"],
  ["/admin/tools/search", "tools"],
  ["/admin/insights", "statistics"],
  ["/admin/tools/statistics", "statistics"],
  ["/admin/tools/handoff", "handoff"],
  ["/admin/tools/collect", "collect"],
  ["/admin/tools/privacy", "privacy-requests"],
  ["/admin/tools/connector", "connector"],
  ["/admin/tools/agency", "agency"],
  // Backups, updates and site health are in the settings' own list.
  ["/admin/tools/backups", "settings"],
  ["/admin/tools/updates", "settings"],
  ["/admin/tools/health", "settings"],
  ["/admin/settings", "settings"],
  ["/admin/account", "account"],
];

/** The menu place of the screen at this address ("home" for the dashboard, "" when it has none). */
export function placeOf(pathname: string): string {
  const path = pathname.replace(/\/+$/, "");
  if (path === "/admin" || path === "") return "home";
  // A content type's list and its entries sit at its own line.
  const type = /^\/admin\/content\/([^/]+)/.exec(path);
  if (type) return typePlace(type[1]!);
  const found = PLACES.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  return found ? found[1] : "";
}

/**
 * Addresses of the admin drawn without the menu: signing in, setting up, the password and invitation links, the previews
 * shown inside a frame of another screen (the page builder's canvas too), and the agency's report for a client (a page of its own, to print or send).
 */
export function withoutMenu(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "");
  return (
    /^\/admin\/(login|setup|forgot-password|reset-password|invite|sign-up)(\/|$)/.test(path) ||
    /^\/admin\/site-editor\/preview(\/|$)/.test(path) ||
    /^\/admin\/builder\/frame(\/|$)/.test(path) ||
    /^\/admin\/tools\/agency\/report(\/|$)/.test(path) ||
    /^\/admin\/themes\/[^/]+\/preview\/frame(\/|$)/.test(path)
  );
}

/** Every place of the menu as a flat list, sub-menus included. */
export function navLeaves(nav: NavItem[]): NavLeaf[] {
  return nav.flatMap((n) => n.children ?? [n]);
}

/** True when the menu holds this place, on its own line or under another. */
export function navHas(nav: NavItem[], key: string): boolean {
  return navLeaves(nav).some((n) => n.key === key);
}
