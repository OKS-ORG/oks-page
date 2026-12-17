// A theme's sample pages can show the theme's own photos (step 339): each photo is copied into Media once, the pages point
// at the copy, a sample post gets its card picture, and a photo the theme does not hold is left out. In SQLite and PostgreSQL.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { localAdapter } from "@oks-page/media";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Actor } from "./content.js";
import { readEntryCard } from "./entry-card.js";
import type { MediaContext } from "./media.js";
import { runSetup } from "./setup.js";
import type { ThemeLayout } from "./theme-package.js";
import { THEME_PHOTO_PREFIX, placeThemePhotos, themePhotoName } from "./theme-photos.js";
import { addStarterPages } from "./theme-starter.js";

const T = new Date(1_700_000_000_000);
const owner = (userId: string): Actor => ({ userId, can: () => true });
const webp = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 180, g: 140, b: 90 } } })
    .webp()
    .toBuffer();

describe("the address of a theme photo", () => {
  test("names one file of the theme's assets folder, nothing else", () => {
    expect(themePhotoName(`${THEME_PHOTO_PREFIX}hero-shelf.webp`)).toBe("hero-shelf.webp");
    expect(themePhotoName(`${THEME_PHOTO_PREFIX}team-1.jpg`)).toBe("team-1.jpg");
    expect(themePhotoName(`${THEME_PHOTO_PREFIX}../secret.webp`)).toBeNull();
    expect(themePhotoName(`${THEME_PHOTO_PREFIX}a/b.webp`)).toBeNull();
    expect(themePhotoName(`${THEME_PHOTO_PREFIX}font.woff2`)).toBeNull();
    expect(themePhotoName("/uploads/2026/12/x.webp")).toBeNull();
    expect(themePhotoName(42)).toBeNull();
  });
});

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: sample pages with the theme's photos`, () => {
    let db: TestDb;
    let dir: string;
    let media: MediaContext;
    let siteId = "";
    let userId = "";

    beforeEach(async () => {
      db = await open();
      dir = await mkdtemp(path.join(tmpdir(), "oks-theme-photos-"));
      media = { storage: localAdapter({ root: dir, baseUrl: "/uploads" }) };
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
          starterContent: false,
          admin: { name: "Rosa", email: "rosa@example.com", password: "a-long-password" },
        },
      );
      siteId = made.siteId;
      userId = made.userId;
    });
    afterEach(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    const pages: ThemeLayout[] = [
      {
        name: "home",
        title: "Home",
        blocks: [
          {
            id: "s1",
            type: "section",
            props: { width: "full", picture: `${THEME_PHOTO_PREFIX}hero.webp` },
            content: null,
            children: [
              {
                id: "i1",
                type: "image",
                props: { src: `${THEME_PHOTO_PREFIX}hero.webp`, alt: "Bread on a shelf" },
                content: null,
                children: [],
              },
              {
                id: "i2",
                type: "image",
                props: { src: `${THEME_PHOTO_PREFIX}missing.webp`, alt: "" },
                content: null,
                children: [],
              },
            ],
          },
        ],
      },
      {
        name: "sourdough",
        title: "How we bake our sourdough",
        type: "post",
        picture: `${THEME_PHOTO_PREFIX}hero.webp`,
        blocks: [],
      },
    ];

    test("copies each photo into Media once and points the pages at the copy", async () => {
      const bytes = await webp();
      const reads: string[] = [];
      const placed = await placeThemePhotos(db.runner, owner(userId), siteId, pages, {
        media,
        read: async (file) => {
          reads.push(file);
          return file === "hero.webp" ? bytes : null;
        },
      });
      expect(reads.sort()).toEqual(["hero.webp", "missing.webp"]);
      const rows = await db.run(`select "id", "filename" from "media" where "site_id" = ?`, [
        siteId,
      ]);
      expect(rows.map((r) => r["filename"])).toEqual(["hero.webp"]);
      const section = placed[0]!.blocks[0]!;
      const url = String(section.props["picture"]);
      expect(url).toMatch(/^\/uploads\/\d{4}\/\d{2}\/.+hero\.webp$/);
      expect(section.children[0]!.props["src"]).toBe(url);
      // A photo the theme does not hold is left out.
      expect(section.children[1]!.props["src"]).toBe("");
      expect(placed[1]!.pictureId).toBe(String(rows[0]!["id"]));
    });

    test("a sample post added as a draft gets its card picture", async () => {
      const bytes = await webp();
      const added = await addStarterPages(db.runner, owner(userId), siteId, pages, {
        media,
        read: async (file) => (file === "hero.webp" ? bytes : null),
      });
      expect(added).toBe(2);
      const [post] = await db.run(
        `select "meta", "status" from "entries" where "site_id" = ? and "type_key" = 'post'`,
        [siteId],
      );
      expect(post!["status"]).toBe("draft");
      const [photo] = await db.run(`select "id" from "media" where "site_id" = ?`, [siteId]);
      expect(readEntryCard(post!["meta"]).picture).toBe(String(photo!["id"]));
    });

    test("without a place for the photos, the pages are added as they are", async () => {
      expect(await addStarterPages(db.runner, owner(userId), siteId, pages)).toBe(2);
      expect(await db.run(`select 1 from "media" where "site_id" = ?`, [siteId])).toEqual([]);
    });
  });
}
