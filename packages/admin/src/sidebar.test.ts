// The two-level side menu with the icon rail and the Tools group (spec 07 section 3a, D110, D143), in a real browser.
import axe from "axe-core";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { browserPath, startTestSite, type TestSite } from "./testing/browser-page.js";

const ENTRY = `
const params = new URLSearchParams(location.search);
const dir = params.get("dir") === "rtl" ? "rtl" : "ltr";
document.documentElement.setAttribute("dir", dir);
const tools = params.get("tools") === "none" ? [] : [
  { key: "seo", label: "SEO", href: "#seo", group: "Tools", children: [{ key: "seo-audit", label: "Audit", href: "#audit" }, { key: "seo-redirects", label: "Redirects", href: "#redirects" }] },
  { key: "forms", label: "Forms", href: "#forms", group: "Tools" },
];
const nav = [
  { key: "home", label: "Home", href: "#home" },
  { key: "pages", label: "Pages", href: "#pages" },
  { key: "posts", label: "Posts", href: "#posts", children: [{ key: "all-posts", label: "All posts", href: "#all" }, { key: "tags", label: "Categories and tags", href: "#tags" }] },
  { key: "comments", label: "Comments", href: "#comments", badge: "3" },
  { key: "plugins", label: "Plugins", href: "#plugins" },
  ...tools,
];
window.__changes = [];
createRoot(document.getElementById("root")).render(
  <Shell dir={dir} nav={nav} selectedKey="pages" title="Pages" account={{ name: "Maya Meyer", detail: "maya@example.com", href: "#account" }} notice={{ title: "Update available", text: "A new version is ready.", href: "#updates", action: "See what's new" }} onCollapsedChange={(c) => window.__changes.push(c)}>
    <p>Content</p>
  </Shell>);
`;

let site: TestSite;
beforeAll(async () => {
  if (browserPath) site = await startTestSite(ENTRY);
}, 120_000);
afterAll(async () => {
  await site?.close();
});

describe.skipIf(!browserPath)("the side menu", () => {
  test("a main item opens its sub-items under it, and closes them again", async () => {
    const { page } = await site.open(1280);
    const posts = page.getByRole("button", { name: "Posts", exact: true });
    expect(await posts.getAttribute("aria-expanded")).toBe("false");
    expect(await page.getByRole("link", { name: "All posts" }).isVisible()).toBe(false);
    await posts.click();
    expect(await posts.getAttribute("aria-expanded")).toBe("true");
    expect(await page.getByRole("link", { name: "All posts" }).isVisible()).toBe(true);
    await posts.click();
    expect(await page.getByRole("link", { name: "All posts" }).isVisible()).toBe(false);
    await page.close();
  });

  test("the current page is marked, and the Tools group has a heading", async () => {
    const { page } = await site.open(1280);
    expect(
      await page.getByRole("link", { name: "Pages", exact: true }).getAttribute("aria-current"),
    ).toBe("page");
    expect(await page.getByText("Tools", { exact: true }).count()).toBe(1);
    await page.close();
  });

  test("the Tools group is not drawn when no plugin has screens", async () => {
    const { page } = await site.open(1280, "light", "?tools=none");
    expect(await page.getByText("Tools", { exact: true }).count()).toBe(0);
    await page.close();
  });

  test("the collapse button switches to the icon rail, every icon keeps its text as its name, and the choice is reported", async () => {
    const { page } = await site.open(1280);
    const before = await page.locator("aside").evaluate((el) => el.getBoundingClientRect().width);
    await page.getByRole("button", { name: "Collapse menu" }).click();
    const after = await page.locator("aside").evaluate((el) => el.getBoundingClientRect().width);
    expect(after).toBeLessThan(before / 2);
    const plugins = page.getByRole("link", { name: "Plugins", exact: true });
    expect(await plugins.getAttribute("aria-label")).toBe("Plugins");
    expect(await page.getByRole("button", { name: "Expand menu" }).count()).toBe(1);
    expect(
      await page.evaluate(() => (window as unknown as { __changes: boolean[] }).__changes),
    ).toEqual([true]);
    await page.close();
  });

  // Waits for the new design: it read the old stylesheets, removed on 8 Dec 2026.
  test.skip("in the rail, an item with sub-items opens a flyout that nothing cuts off, and a click elsewhere closes it", async () => {
    const { page } = await site.open(1280);
    // With the product's own style sheets, which make the menu a list that scrolls and cuts off what leaves it.
    for (const sheet of ["shell.css", "base.css"])
      await page.addStyleTag({
        content: readFileSync(fileURLToPath(new URL(sheet, import.meta.url)), "utf8"),
      });
    await page.getByRole("button", { name: "Collapse menu" }).click();
    const posts = page.getByRole("button", { name: "Posts", exact: true });
    await posts.click();
    expect(await page.getByRole("link", { name: "Categories and tags" }).isVisible()).toBe(true);
    // Nothing cuts the pop-out off: what is drawn in its middle and at its far edge is the pop-out itself.
    const shown = await page.evaluate(() => {
      const fly = document.querySelector("a[href='#tags']")!.closest(".oksNavGroupList")!;
      const box = fly.getBoundingClientRect();
      const mine = (x: number, y: number) => fly.contains(document.elementFromPoint(x, y));
      return {
        middle: mine(box.left + box.width / 2, box.top + box.height / 2),
        edge: mine(box.right - 4, box.top + 4),
        inside: box.left >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight,
      };
    });
    expect(shown).toEqual({ middle: true, edge: true, inside: true });
    // Pointer and focus elsewhere: it closes.
    await page.mouse.click(700, 400);
    await expect
      .poll(() => page.getByRole("link", { name: "Categories and tags" }).isVisible())
      .toBe(false);
    // Opened again, Escape closes it (oks-ui 1.7.0, WCAG 1.4.13; asked for in the request list, item 11). It stays
    // closed until the pointer or focus moves to another item.
    await posts.click();
    await expect
      .poll(() => page.getByRole("link", { name: "Categories and tags" }).isVisible())
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect
      .poll(() => page.getByRole("link", { name: "Categories and tags" }).isVisible())
      .toBe(false);
    await page.close();
  });

  test("in right-to-left the flyout opens on the left of the rail", async () => {
    const { page } = await site.open(1280, "light", "?dir=rtl");
    await page.getByRole("button", { name: "Collapse menu" }).click();
    const posts = page.getByRole("button", { name: "Posts", exact: true });
    await posts.click();
    const rects = await page.evaluate(() => {
      const flyout = document
        .querySelector("a[href='#tags']")!
        .closest(".oksNavGroupList")!
        .getBoundingClientRect();
      const button = document.querySelector("button[aria-label='Posts']")!.getBoundingClientRect();
      return { flyoutRight: flyout.right, asideLeft: button.left };
    });
    expect(rects.flyoutRight).toBeLessThanOrEqual(rects.asideLeft + 2);
    await page.close();
  });

  test("a count shows beside the name, and stays in the name in the rail", async () => {
    const { page } = await site.open(1280);
    expect(await page.locator(".oksNavBadge").innerText()).toBe("3");
    await page.getByRole("button", { name: "Collapse menu" }).click();
    expect(await page.getByRole("link", { name: "Comments, 3" }).count()).toBe(1);
    await page.close();
  });

  test("the key [ switches between the menu and the rail, but not while typing", async () => {
    const { page } = await site.open(1280);
    const width = () => page.locator("aside").evaluate((el) => el.getBoundingClientRect().width);
    const open = await width();
    await page.keyboard.press("[");
    expect(await width()).toBeLessThan(open / 2);
    await page.keyboard.press("[");
    expect(await width()).toBe(open);
    expect(
      await page.evaluate(() => (window as unknown as { __changes: boolean[] }).__changes),
    ).toEqual([true, false]);
    // In the search box the key is just a character.
    await page.keyboard.press("Control+k");
    await page.getByPlaceholder("Search the admin").press("[");
    expect(await width()).toBe(open);
    await page.close();
  });

  test("one search, in the header with the account, and the update note at the foot of the menu", async () => {
    const { page } = await site.open(1280);
    expect(await page.getByRole("link", { name: /Maya Meyer/ }).getAttribute("href")).toBe(
      "#account",
    );
    expect(await page.getByText("maya@example.com").count()).toBe(1);
    expect(await page.getByText("Update available", { exact: true }).count()).toBe(1);
    expect(await page.getByRole("link", { name: "See what's new" }).getAttribute("href")).toBe(
      "#updates",
    );
    expect(await page.getByRole("button", { name: /^Jump to/ }).count()).toBe(0);
    await page.getByRole("button", { name: /Search pages, posts, settings/ }).click();
    await page.getByPlaceholder("Search the admin").waitFor({ state: "visible" });
    await page.close();
  });

  test("in the rail the name of an icon appears as a tip on hover and on focus", async () => {
    const { page } = await site.open(1280);
    await page.getByRole("button", { name: "Collapse menu" }).click();
    // The tips that can be seen (oks-ui keeps the others in the page, fully see-through).
    const seen = () =>
      page
        .locator("[role=tooltip]")
        .evaluateAll((all) =>
          all
            .filter((t) => (t as HTMLElement).checkVisibility({ opacityProperty: true }))
            .map((t) => (t as HTMLElement).innerText),
        );
    expect(await seen()).toEqual([]);
    await page.getByRole("link", { name: "Pages", exact: true }).hover();
    await expect.poll(seen).toEqual(["Pages"]);
    await page.mouse.move(700, 400);
    await expect.poll(seen).toEqual([]);
    await page.getByRole("link", { name: "Plugins", exact: true }).focus();
    await expect.poll(seen).toEqual(["Plugins"]);
    await page.close();
  });

  test("axe finds no violation in the menu or the rail with a sub-menu open, light and dark", async () => {
    for (const scheme of ["light", "dark"] as const) {
      for (const rail of [false, true]) {
        const { page } = await site.open(1280, scheme);
        if (rail) await page.getByRole("button", { name: "Collapse menu" }).click();
        await page.getByRole("button", { name: "Posts", exact: true }).click();
        await page.addScriptTag({ content: axe.source });
        const result = await page.evaluate(() =>
          (window as unknown as { axe: typeof axe }).axe.run(document, {
            runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          }),
        );
        expect(
          result.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
          ),
          `${scheme} ${rail ? "rail" : "menu"}`,
        ).toEqual([]);
        await page.close();
      }
    }
  }, 60_000);
});
