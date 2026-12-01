import { DEFAULT_ROLES } from "@oks-page/core";
import { describe, expect, test } from "vitest";
import { navFor, navLeaves } from "./admin-nav";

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
      "content",
      "media",
      "comments",
      "themes",
      "site-editor",
      "menus",
      "publish",
      "plugins",
      "users",
      "import",
      "tools",
      "statistics",
      "handoff",
      "collect",
      "privacy-requests",
      "connector",
      "agency",
      "general",
      "look",
      "backups",
      "updates",
      "health",
    ]);
  });
  test("editor manages categories and tags but has no settings", () => {
    expect(keysOf("editor")).toEqual([
      "home",
      "pages",
      "posts",
      "taxonomies",
      "content",
      "media",
      "comments",
      "menus",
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
  test("the main lines follow the board, with Settings on its own at the end", () => {
    expect(everything().map((i) => `${i.group ?? "-"}: ${i.label}`)).toEqual([
      "Content: Dashboard",
      "Content: Pages",
      "Content: Posts",
      "Content: Content",
      "Content: Media",
      "Content: Comments",
      "Site: Design",
      "Site: Publish",
      "Site: Plugins",
      "Site: Users",
      "Site: Tools",
      "-: Settings",
    ]);
  });
  test("the screens the board does not draw sit one level down", () => {
    const under = (key: string) =>
      everything()
        .find((i) => i.key === key)
        ?.children?.map((c) => c.label);
    expect(under("posts-menu")).toEqual(["All posts", "Categories and tags"]);
    expect(under("design")).toEqual(["Themes", "Site editor", "Menus"]);
    expect(under("tools-menu")).toEqual([
      "Import and export",
      "Search",
      "Statistics",
      "Handoff",
      "Client content",
      "Privacy requests",
      "Connection",
      "Agency dashboard",
    ]);
    expect(under("settings")).toEqual(["General", "Look", "Backups", "Updates", "Site health"]);
  });
  test("a sub-menu with one place left is that place itself", () => {
    const writer = navFor((c) => c === "content.create");
    expect(writer.map((i) => [i.label, i.href, i.children])).toEqual([
      ["Dashboard", "/admin", undefined],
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
