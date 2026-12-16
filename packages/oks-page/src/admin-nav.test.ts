import { DEFAULT_ROLES } from "@oks-page/core";
import { describe, expect, test } from "vitest";
import { navFor, navLeaves, placeOf, withoutMenu } from "./admin-nav";
import { SITE_FILES } from "./site-files";

const keysOf = (role: string) => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return navLeaves(navFor((c) => caps.includes(c))).map((i) => i.key);
};

describe("the menu for each default role", () => {
  test("administrator sees every place of the approved menu (Content types is in the Settings list)", () => {
    expect(keysOf("administrator")).toEqual([
      "home",
      "pages",
      "posts",
      "media",
      "themes",
      "plugins",
      "comments",
      "users",
      "statistics",
      "settings",
    ]);
  });
  test("editor manages content, menus and comments but has no settings", () => {
    expect(keysOf("editor")).toEqual([
      "home",
      "pages",
      "posts",
      "media",
      "content",
      "menus",
      "comments",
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

describe("the menu headings (approved side menu, 10 December 2026)", () => {
  const caps = DEFAULT_ROLES.find((r) => r.key === "administrator")!.capabilities;
  const everything = (flags = {}) => navFor((c) => caps.includes(c), flags);
  test("Dashboard, then Content, Website, People and Grow; Settings sits apart at the foot", () => {
    expect(everything().map((i) => `${i.foot ? "foot" : (i.group ?? "-")}: ${i.label}`)).toEqual([
      "-: Dashboard",
      "Content: Pages",
      "Content: Posts",
      "Content: Media",
      "Website: Themes",
      "Website: Plugins",
      "People: Inbox",
      "People: Users",
      "Grow: Insights",
      "foot: Settings",
    ]);
    expect(everything().some((i) => i.children)).toBe(false);
  });
  test("the Agency dashboard shows only with an active Agency key, under its own heading", () => {
    expect(everything().some((i) => i.key === "agency")).toBe(false);
    const agency = everything({ agency: true }).find((i) => i.key === "agency");
    expect([agency?.group, agency?.href]).toEqual(["Agency", "/admin/tools/agency"]);
  });
  test("the places without a line of their own mark the line they belong to", () => {
    const covers = (key: string) => everything().find((i) => i.key === key)?.covers;
    expect(covers("posts")).toEqual(["taxonomies"]);
    expect(covers("themes")).toEqual(["look", "site-editor", "menus"]);
    expect(covers("settings")).toEqual([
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
    ]);
  });
  test("each type the site made has its own line under Content, after Media, for whoever may write", () => {
    const types = [{ key: "cakes", label: "Cakes" }];
    const all = navFor(() => true, { types });
    const content = all.filter((i) => i.group === "Content").map((i) => [i.label, i.href]);
    expect(content).toEqual([
      ["Pages", "/admin/pages"],
      ["Posts", "/admin/posts"],
      ["Media", "/admin/media"],
      ["Cakes", "/admin/content/cakes"],
    ]);
    // Someone who may not write sees no line for it.
    expect(
      navFor((c) => c === "comments.moderate", { types }).some((i) => i.label === "Cakes"),
    ).toBe(false);
  });
  test("Content types is in the Settings list; someone without Settings still finds it in the menu", () => {
    expect(everything().some((i) => i.key === "content")).toBe(false);
    const editor = DEFAULT_ROLES.find((r) => r.key === "editor")!.capabilities;
    const line = navFor((c) => editor.includes(c)).find((i) => i.key === "content");
    expect([line?.group, line?.label]).toEqual(["Content", "Content types"]);
  });
  test("someone who may change the menus but not the themes gets Menus as its own line", () => {
    const editor = DEFAULT_ROLES.find((r) => r.key === "editor")!.capabilities;
    const website = navFor((c) => editor.includes(c)).filter((i) => i.group === "Website");
    expect(website.map((i) => [i.label, i.href])).toEqual([["Menus", "/admin/menus"]]);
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
      ["/admin/inbox", "comments"],
      ["/admin/themes", "themes"],
      ["/admin/themes/willow/preview", "themes"],
      ["/admin/site-parts", "themes"],
      ["/admin/settings/look", "look"],
      ["/admin/settings/site-editor", "site-editor"],
      ["/admin/menus", "menus"],
      ["/admin/tools/plugins", "plugins"],
      ["/admin/tools/plugins/seo/settings", "plugins"],
      ["/admin/users", "users"],
      ["/admin/content", "content"],
      // A type the site made has its own line (content-cakes.html).
      ["/admin/content/recipe", "type:recipe"],
      ["/admin/content/recipe/abc", "type:recipe"],
      ["/admin/tools/publish", "publish"],
      ["/admin/tools/import", "import"],
      ["/admin/tools/search", "tools"],
      ["/admin/insights", "statistics"],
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
      "/admin/builder/frame",
      "/admin/forgot-password",
      "/admin/invite/x",
      "/admin/login",
      "/admin/reset-password",
      "/admin/setup",
      "/admin/sign-up",
      "/admin/site-editor/preview",
      "/admin/themes/x/preview/frame",
      "/admin/tools/agency/report/x",
    ]);
    for (const route of routes.filter((r) => !withoutMenu(r)))
      expect([route, placeOf(route) !== ""]).toEqual([route, true]);
  });
});
