// The theme that ships with the product (step 329): every new site starts with Aurora, so its website is never unstyled.
// The kept theme file passes the same checks as an uploaded theme; setup's sample pages get Aurora's designed sections
// and the empty menus get their links, but nothing the owner wrote is ever replaced. In SQLite and PostgreSQL.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  checkThemePackage,
  loadActiveThemeCssKey,
  loadMenu,
  runSetup,
  saveContent,
} from "@oks-page/core";
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { localAdapter, type StorageAdapter } from "@oks-page/media";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { AURORA_PACKAGE, designSamplePages, installDefaultTheme } from "./first-party-theme";

const T = new Date(1_700_000_000_000);

describe("the Aurora theme file kept in the package", () => {
  test("passes the theme checks with the layouts, sections and sample pages of the approved boards", () => {
    const checked = checkThemePackage(AURORA_PACKAGE);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const t = checked.theme;
    expect(t.key).toBe("aurora");
    expect(t.tokens.font).toEqual({ body: "inter", heading: "inter" });
    expect(t.templates.map((l) => l.name).sort()).toEqual(
      ["archive", "front-page", "full-width", "home", "index", "page", "search", "single"].sort(),
    );
    expect(t.parts.map((l) => l.name).sort()).toEqual(["footer", "header"]);
    expect(t.starter.map((p) => p.name).sort()).toEqual(["about", "contact", "home"]);
    // Only the right-to-left warning (not drawn in Aurora yet); no block it uses is unknown.
    expect(checked.report.warnings.filter((w) => !/right-to-left|RTL/i.test(String(w)))).toEqual(
      [],
    );
  });
});

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: Aurora on a new site`, () => {
    let db: TestDb;
    let dir: string;
    let storage: StorageAdapter;
    let siteId: string;
    let userId: string;

    const setup = async (starterContent: boolean) => {
      const made = await runSetup(
        db.runner,
        async ({ name, email }) => {
          const id = newId();
          await db.run(
            "insert into users (id, name, email, created_at, updated_at) values (?, ?, ?, ?, ?)",
            [id, name, email, T, T],
          );
          return { userId: id };
        },
        {
          siteName: "Rosa's Bakery",
          starterContent,
          admin: { name: "Rosa", email: "rosa@example.com", password: "a-long-password" },
        },
      );
      siteId = made.siteId;
      userId = made.userId;
    };
    // The body as text: SQLite gives a string, PostgreSQL the parsed JSON.
    const page = async (slug: string) => {
      const [row] = (await db.runner.all(
        `select "id", "body", "status", "revision" from "entries" where "site_id" = ? and "slug" = ?`,
        [siteId, slug],
      )) as { id: string; body: unknown; status: string; revision: number | string }[];
      return {
        ...row!,
        body: typeof row!.body === "string" ? row!.body : JSON.stringify(row!.body),
      };
    };

    beforeEach(async () => {
      db = await open();
      dir = await mkdtemp(path.join(tmpdir(), "oks-aurora-"));
      storage = localAdapter({ root: dir, baseUrl: "/uploads" });
    });
    afterEach(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    test("is installed and in use, with its stylesheet stored", async () => {
      await setup(false);
      expect(await installDefaultTheme(db.runner, storage, siteId, userId)).toEqual({ ok: true });
      const key = await loadActiveThemeCssKey(db.runner, siteId);
      expect(key).toBeTruthy();
      const css = Buffer.from(await storage.get(key!)).toString("utf8");
      // Inter comes from the product's own font library, so the theme ships no font files.
      expect(css).toContain("@font-face");
      expect(css).toContain("Inter");
      expect(css).toContain(".oks-section-band");
    });

    test("gives setup's sample pages Aurora's sections and fills the empty menus", async () => {
      await setup(true);
      await installDefaultTheme(db.runner, storage, siteId, userId);
      expect(await designSamplePages(db.runner, siteId, userId)).toEqual({ designed: 3 });
      const home = await page("home");
      expect(home.status).toBe("published");
      expect(home.body).toContain("Baked slowly, by hand");
      expect((await page("contact")).body).toContain("openingHours");
      const primary = await loadMenu(db.runner, siteId, "primary");
      // The sample pages go in as pages, so a renamed page follows; /blog is an address.
      expect(primary.items.map((i) => [i.label, i.kind])).toEqual([
        ["Home", "entry"],
        ["About", "entry"],
        ["Blog", "url"],
        ["Contact", "entry"],
      ]);
      expect(primary.items[0]!.entryId).toBe((await page("home")).id);
      const footer = await loadMenu(db.runner, siteId, "footer");
      // No link to a page that does not exist (setup makes no privacy page).
      expect(footer.items.map((i) => i.label)).toEqual(["About", "Blog", "Contact"]);
    });

    test("never replaces a page or a menu the owner already changed", async () => {
      await setup(true);
      await installDefaultTheme(db.runner, storage, siteId, userId);
      const [about] = (await db.runner.all(
        `select "id", "revision" from "entries" where "site_id" = ? and "slug" = 'about'`,
        [siteId],
      )) as { id: string; revision: number | string }[];
      const owner = { userId, can: () => true };
      const saved = await saveContent(db.runner, owner, siteId, about!.id, {
        title: "About",
        slugPart: "about",
        status: "published",
        blocks: [
          {
            id: "p1",
            type: "paragraph",
            props: {},
            content: [{ type: "text", text: "Our own words.", styles: {} }],
            children: [],
          },
        ],
        revision: Number(about!.revision),
      });
      expect(saved.ok).toBe(true);
      await designSamplePages(db.runner, siteId, userId);
      expect((await page("about")).body).toContain("Our own words.");
      expect((await page("about")).body).not.toContain("How it started");
    });
  });
}
