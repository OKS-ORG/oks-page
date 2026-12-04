// The admin menu. Each person sees only the places they may use; the screens check the rule again on the server.
export interface NavLeaf {
  key: string;
  label: string;
  href: string;
}

export interface NavItem extends NavLeaf {
  /** The heading the item sits under in the menu: "Content", "Site" or "Manage". Home has none. */
  group?: string;
  /** Other screens that belong to this place: the menu marks it while one of them is open. */
  covers?: string[];
  /** The lines under an item that opens in place (one level, docs/18-new-look.md). */
  children?: NavLeaf[];
}

const ANY = (can: (capability: string) => boolean, capabilities: string[]) =>
  capabilities.some((c) => can(c));

type Rule = NavLeaf & { needs: string[] };

/** One place of the menu: a plain link, or a heading with places under it. */
type Entry = (Rule | { key: string; label: string; children: Rule[] }) & {
  group?: string;
  covers?: string[];
};

const WRITING = ["content.create", "content.edit_own", "content.edit_any"];
const SETTINGS = ["settings.manage"];
const rule = (key: string, label: string, href: string, needs: string[] = SETTINGS): Rule => ({
  key,
  label,
  href,
  needs,
});

/** In the order of the design's side menu (1 December 2026); the screens it does not draw keep their group. */
const ENTRIES: Entry[] = [
  rule("home", "Home", "/admin", []),
  { ...rule("pages", "Pages", "/admin/pages", WRITING), group: "Content" },
  {
    key: "posts-menu",
    label: "Posts",
    group: "Content",
    children: [
      rule("posts", "All posts", "/admin/posts", WRITING),
      rule("taxonomies", "Categories and tags", "/admin/categories", ["content.publish_any"]),
    ],
  },
  {
    ...rule("media", "Media", "/admin/media", ["media.upload", "media.edit_own", "media.edit_any"]),
    group: "Content",
  },
  { ...rule("comments", "Comments", "/admin/comments", ["comments.moderate"]), group: "Content" },
  {
    key: "design",
    label: "Design",
    group: "Site",
    children: [
      rule("themes", "Themes", "/admin/settings/themes"),
      rule("look", "Look", "/admin/settings/look"),
      rule("site-editor", "Site editor", "/admin/settings/site-editor"),
    ],
  },
  { ...rule("menus", "Menus", "/admin/menus", ["menus.manage"]), group: "Site" },
  { ...rule("plugins", "Plugins", "/admin/tools/plugins", ["plugins.manage"]), group: "Site" },
  { ...rule("users", "People", "/admin/users", ["users.manage"]), group: "Manage" },
  {
    key: "tools-menu",
    label: "Tools",
    group: "Manage",
    children: [
      // The design's side menu does not draw these two: they sit here (1 December 2026).
      rule("content", "Content", "/admin/content", ["content_types.manage", "content.publish_any"]),
      rule("publish", "Publish", "/admin/tools/publish"),
      rule("import", "Import and export", "/admin/tools/import"),
      rule("tools", "Search", "/admin/tools/search"),
      rule("statistics", "Statistics", "/admin/tools/statistics"),
      rule("handoff", "Handoff", "/admin/tools/handoff"),
      rule("collect", "Client content", "/admin/tools/collect"),
      rule("privacy-requests", "Privacy requests", "/admin/tools/privacy"),
      rule("connector", "Connection", "/admin/tools/connector"),
      rule("agency", "Agency dashboard", "/admin/tools/agency"),
    ],
  },
  // One line: the settings screens have one list of their own, on the screen (backups, updates and health are in it).
  {
    ...rule("settings", "Settings", "/admin/settings/general"),
    group: "Manage",
    covers: ["general", "backups", "updates", "health"],
  },
];

/**
 * The menu items a person with these capabilities sees. Dashboard is for everyone who is signed in. A sub-menu with one
 * place left in it is drawn as that place itself.
 */
export function navFor(can: (capability: string) => boolean): NavItem[] {
  const mine = (r: Rule) => r.needs.length === 0 || ANY(can, r.needs);
  const leaf = ({ key, label, href }: Rule): NavLeaf => ({ key, label, href });
  const out: NavItem[] = [];
  for (const entry of ENTRIES) {
    const group = entry.group ? { group: entry.group } : {};
    if (!("children" in entry)) {
      const covers = entry.covers ? { covers: entry.covers } : {};
      if (mine(entry)) out.push({ ...leaf(entry), ...group, ...covers });
      continue;
    }
    const children = entry.children.filter(mine).map(leaf);
    if (children.length === 0) continue;
    if (children.length === 1) {
      const only = children[0]!;
      // "All posts" alone is simply "Posts".
      out.push({
        ...only,
        label: only.key === "posts" ? entry.label : only.label,
        ...group,
      });
      continue;
    }
    out.push({ key: entry.key, label: entry.label, href: children[0]!.href, children, ...group });
  }
  return out;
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
  ["/admin/comments", "comments"],
  ["/admin/settings/themes", "themes"],
  ["/admin/themes", "themes"],
  ["/admin/settings/look", "look"],
  ["/admin/settings/site-editor", "site-editor"],
  ["/admin/menus", "menus"],
  ["/admin/tools/plugins", "plugins"],
  ["/admin/users", "users"],
  ["/admin/content", "content"],
  ["/admin/tools/publish", "publish"],
  ["/admin/tools/import", "import"],
  ["/admin/tools/search", "tools"],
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
  const found = PLACES.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  return found ? found[1] : "";
}

/**
 * Addresses of the admin drawn without the menu: signing in, setting up, the password and invitation links, the previews
 * shown inside a frame of another screen, and the agency's report for a client (a page of its own, to print or send).
 */
export function withoutMenu(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "");
  return (
    /^\/admin\/(login|setup|forgot-password|reset-password|invite)(\/|$)/.test(path) ||
    /^\/admin\/site-editor\/preview(\/|$)/.test(path) ||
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
