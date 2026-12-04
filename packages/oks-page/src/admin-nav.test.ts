import { DEFAULT_ROLES } from "@oks-page/core";
import { describe, expect, test } from "vitest";
import { navFor, navLeaves, placeOf, withoutMenu } from "./admin-nav";
import { SITE_FILES } from "./site-files";

const keysOf = (role: string) => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return navLeaves(navFor((c) => caps.includes(c))).map((i) => i.key);
};

describe("the menu for each default role", () => {
  test("administrator sees everything", () => {
    expect(keysOf("administrator")).toEqual([
      "home",
      "pages",
      "posts",
      "taxonomies",
      "media",
      "comments",
      "themes",
      "look",
      "site-editor",
      "menus",
      "plugins",
      "users",
      "content",
      "publish",
      "import",
      "tools",
      "statistics",
      "handoff",
      "collect",
      "privacy-requests",
      "connector",
      "agency",
      "settings",
    ]);
  });
  test("editor manages categories and tags but has no settings", () => {
    expect(keysOf("editor")).toEqual([
      "home",
      "pages",
      "posts",
      "taxonomies",
      "media",
      "comments",
      "menus",
      "content",
    ]);
  });
  test("author writes and uploads, but has no settings", () => {
    expect(keysOf("author")).toEqual(["home", "pages", "posts", "media"]);
  });
  test("contributor writes but has no library and no settings", () => {
    expect(keysOf("contributor")).toEqual(["home", "pages", "posts"]);
  });
  test("the client (spec 11, section 4) sees Home, Pages, Posts and Media, and nothing about the site's structure or settings", () => {
    expect(keysOf("client")).toEqual(["home", "pages", "posts", "media"]);
  });
  test("subscriber only has Home", () => {
    expect(keysOf("subscriber")).toEqual(["home"]);
  });
  test("a person with no capabilities only has Home", () => {
    expect(navFor(() => false).map((i) => i.key)).toEqual(["home"]);
  });
});

describe("the menu groups and sub-menus (the sidebar board)", () => {
  const everything = () => {
    const caps = DEFAULT_ROLES.find((r) => r.key === "administrator")!.capabilities;
    return navFor((c) => caps.includes(c));
  };
  test("the main lines follow the design: the Dashboard, then Content, Site and Manage", () => {
    expect(everything().map((i) => `${i.group ?? "-"}: ${i.label}`)).toEqual([
      "-: Home",
      "Content: Pages",
      "Content: Posts",
      "Content: Media",
      "Content: Comments",
      "Site: Design",
      "Site: Menus",
      "Site: Plugins",
      "Manage: People",
      "Manage: Tools",
      "Manage: Settings",
    ]);
  });
  test("the screens the design does not draw sit one level down; Settings is one line", () => {
    const under = (key: string) =>
      everything()
        .find((i) => i.key === key)
        ?.children?.map((c) => c.label);
    expect(under("posts-menu")).toEqual(["All posts", "Categories and tags"]);
    expect(under("design")).toEqual(["Themes", "Look", "Site editor"]);
    expect(under("tools-menu")).toEqual([
      "Content",
      "Publish",
      "Import and export",
      "Search",
      "Statistics",
      "Handoff",
      "Client content",
      "Privacy requests",
      "Connection",
      "Agency dashboard",
    ]);
    expect(under("settings")).toBeUndefined();
    const settings = everything().find((i) => i.key === "settings");
    expect(settings?.covers).toEqual(["general", "backups", "updates", "health"]);
  });
  test("a sub-menu with one place left is that place itself", () => {
    const writer = navFor((c) => c === "content.create");
    expect(writer.map((i) => [i.label, i.href, i.children])).toEqual([
      ["Home", "/admin", undefined],
      ["Pages", "/admin/pages", undefined],
      ["Posts", "/admin/posts", undefined],
    ]);
    const editor = DEFAULT_ROLES.find((r) => r.key === "editor")!.capabilities;
    const design = navFor((c) => editor.includes(c)).find((i) => i.group === "Site");
    expect([design?.label, design?.href, design?.children]).toEqual([
      "Menus",
      "/admin/menus",
      undefined,
    ]);
  });
});

describe("the menu has no repeats", () => {
  test("every place has its own key and its own address (an administrator sees them all)", () => {
    const caps = DEFAULT_ROLES.find((r) => r.key === "administrator")!.capabilities;
    const items = navLeaves(navFor((c) => caps.includes(c)));
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.href)).size).toBe(items.length);
  });
});

// The menu is drawn once around every screen (audit Q1), so it finds the place to mark from the address.
describe("the place of each screen in the menu", () => {
  test("each screen marks the place it marked when it drew the menu itself", () => {
    const places: [string, string][] = [
      ["/admin", "home"],
      ["/admin/", "home"],
      ["/admin/pages", "pages"],
      ["/admin/pages/abc", "pages"],
      ["/admin/restore/token", "pages"],
      ["/admin/posts", "posts"],
      ["/admin/posts/abc", "posts"],
      ["/admin/categories", "taxonomies"],
      ["/admin/tags", "taxonomies"],
      ["/admin/media", "media"],
      ["/admin/comments", "comments"],
      ["/admin/settings/themes", "themes"],
      ["/admin/themes/willow/preview", "themes"],
      ["/admin/settings/look", "look"],
      ["/admin/settings/site-editor", "site-editor"],
      ["/admin/menus", "menus"],
      ["/admin/tools/plugins", "plugins"],
      ["/admin/tools/plugins/seo/settings", "plugins"],
      ["/admin/users", "users"],
      ["/admin/content", "content"],
      ["/admin/content/recipe", "content"],
      ["/admin/content/recipe/abc", "content"],
      ["/admin/tools/publish", "publish"],
      ["/admin/tools/import", "import"],
      ["/admin/tools/search", "tools"],
      ["/admin/tools/statistics", "statistics"],
      ["/admin/tools/handoff", "handoff"],
      ["/admin/tools/collect", "collect"],
      ["/admin/tools/privacy", "privacy-requests"],
      ["/admin/tools/connector", "connector"],
      ["/admin/tools/agency", "agency"],
      ["/admin/tools/agency/report/abc", "agency"],
      ["/admin/tools/backups", "settings"],
      ["/admin/tools/updates", "settings"],
      ["/admin/tools/health", "settings"],
      ["/admin/settings/general", "settings"],
      ["/admin/settings/reading", "settings"],
      ["/admin/settings/email/texts", "settings"],
      ["/admin/account", "account"],
      ["/admin/account/profile", "account"],
      ["/admin/nothing-here", ""],
    ];
    for (const [path, key] of places) expect([path, placeOf(path)]).toEqual([path, key]);
  });

  test("a word that only starts like a place is not that place", () => {
    expect(placeOf("/admin/pagesx")).toBe("");
    expect(placeOf("/admin/settingsx")).toBe("");
  });

  test("signing in, the previews in a frame and the client report have no menu; every other screen a site gets has a place in it", () => {
    const routes = Object.keys(SITE_FILES)
      .filter((f) => /^app\/admin\/.*page\.tsx$/.test(f) || f === "app/admin/page.tsx")
      .filter((f) => !f.includes("[..."))
      .map((f) =>
        `/${f.replace(/^app\//, "").replace(/\/?page\.tsx$/, "")}`.replace(/\[[^\]]+\]/g, "x"),
      );
    expect(routes.length).toBeGreaterThan(40);
    const bare = routes.filter(withoutMenu).sort();
    expect(bare).toEqual([
      "/admin/forgot-password",
      "/admin/invite/x",
      "/admin/login",
      "/admin/reset-password",
      "/admin/setup",
      "/admin/site-editor/preview",
      "/admin/themes/x/preview/frame",
      "/admin/tools/agency/report/x",
    ]);
    for (const route of routes.filter((r) => !withoutMenu(r)))
      expect([route, placeOf(route) !== ""]).toEqual([route, true]);
  });
});
