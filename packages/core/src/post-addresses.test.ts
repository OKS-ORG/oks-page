// Post addresses (Settings > Reading): the owner chooses /blog/my-post (or another word), /my-post or /2026/12/my-post.
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDraft, loadForEdit, saveContent, type Actor } from "./content.js";
import { saveContentType } from "./content-types.js";
import { saveGeneralSettings } from "./general-settings.js";
import {
  addressOfRule,
  changePostAddress,
  datedPrefix,
  DATED_RULE,
  loadPostAddress,
  partOfSlug,
  readPostAddress,
  ruleOfAddress,
} from "./post-addresses.js";
import { loadReadingRoutes } from "./reading-settings.js";
import { findRedirect } from "./redirects.js";
import { DEFAULT_ROLES } from "./roles.js";
import { runSetup } from "./setup.js";
import { restoreEntry } from "./trash.js";

const T = new Date(1_700_000_000_000);
/** 14 November 2023, 22:13 UTC. */
const NOV_2023 = Date.UTC(2023, 10, 14, 22, 13);
const actorOf = (userId: string, role: string): Actor => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return { userId, can: (capability) => caps.includes(capability) };
};

describe("post address shapes", () => {
  test("each shape is kept as the Post type's address rule, and read back", () => {
    for (const address of [
      { shape: "word", word: "blog" },
      { shape: "word", word: "latest-news" },
      { shape: "plain" },
      { shape: "dated" },
    ] as const)
      expect(addressOfRule(ruleOfAddress(address))).toEqual(address);
    expect(ruleOfAddress({ shape: "dated" })).toBe(DATED_RULE);
    expect(ruleOfAddress({ shape: "plain" })).toBe("/{slug}");
  });

  test("a dated address counts by the site's time zone", () => {
    expect(datedPrefix(NOV_2023, null)).toBe("2023/11/");
    // 22:13 UTC on 14 November is 15 November in Kolkata; on 31 December it is already January there.
    expect(datedPrefix(Date.UTC(2026, 11, 31, 20, 0), "Asia/Kolkata")).toBe("2027/01/");
    expect(datedPrefix(Date.UTC(2026, 11, 31, 20, 0), null)).toBe("2026/12/");
  });

  test("a post's own part is its address without what the shape puts in front", () => {
    expect(partOfSlug("/blog/{slug}", "blog/hello")).toBe("hello");
    expect(partOfSlug("/{slug}", "hello")).toBe("hello");
    expect(partOfSlug(DATED_RULE, "2023/11/hello")).toBe("hello");
    expect(partOfSlug(DATED_RULE, "hello")).toBe("hello");
  });

  test("the word is checked: letters, numbers and hyphens, not one the site keeps", () => {
    expect(readPostAddress({ shape: "word", word: " News " })).toEqual({
      shape: "word",
      word: "news",
    });
    for (const word of ["", "a b", "a--b", "-a", "a/b", "x".repeat(41), "café"])
      expect(readPostAddress({ shape: "word", word })).toMatchObject({
        ok: false,
        field: "postWord",
      });
    for (const word of ["admin", "category", "tag", "page", "search", "uploads", "home"])
      expect(readPostAddress({ shape: "word", word })).toMatchObject({
        ok: false,
        field: "postWord",
        message: `"${word}" is kept for the site itself. Choose another word.`,
      });
    expect(readPostAddress({ shape: "sideways" })).toMatchObject({ ok: false });
    expect(readPostAddress(null)).toMatchObject({ ok: false });
  });
});

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: changing post addresses`, () => {
    let db: TestDb;
    let siteId = "";
    let userId = "";
    let admin: Actor;
    let editor: Actor;

    beforeEach(async () => {
      db = await open();
      const setup = await runSetup(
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
          siteName: "Anna's Garden",
          starterContent: true,
          admin: { name: "Anna", email: "anna@example.com", password: "a-long-password" },
        },
      );
      siteId = setup.siteId;
      userId = setup.userId;
      admin = actorOf(userId, "administrator");
      editor = actorOf(userId, "editor");
      await db.run("update entries set published_at = ? where slug = 'blog/hello-world'", [
        new Date(NOV_2023),
      ]);
    });
    afterEach(async () => db.close());

    const slugOf = async (id: string) =>
      String((await db.run("select slug from entries where id = ?", [id]))[0]!["slug"]);
    const idOf = async (slug: string) =>
      String((await db.run("select id from entries where slug = ?", [slug]))[0]!["id"]);
    const postRule = async () =>
      String(
        (
          await db.run("select url_rule from content_types where site_id = ? and key = 'post'", [
            siteId,
          ])
        )[0]!["url_rule"],
      );
    const redirectOf = async (path: string) => (await findRedirect(db.runner, siteId, path))?.to;

    test("the default is /blog/, and how many posts a change would move", async () => {
      expect(await loadPostAddress(db.runner, siteId)).toEqual({
        address: { shape: "word", word: "blog" },
        posts: 1,
        published: 1,
      });
    });

    test("only people who manage the settings may change it", async () => {
      expect(await changePostAddress(db.runner, editor, siteId, { shape: "plain" })).toMatchObject({
        ok: false,
        code: "forbidden",
      });
      expect(await postRule()).toBe("/blog/{slug}");
    });

    test("a new word moves every post, and a live post's old address leads to the new one", async () => {
      const draft = await createDraft(db.runner, admin, siteId, { type: "post", title: "Seeds" });
      if (!draft.ok) throw new Error("no draft");
      const hello = await idOf("blog/hello-world");
      expect(
        await changePostAddress(db.runner, admin, siteId, { shape: "word", word: "news" }),
      ).toMatchObject({
        ok: true,
        moved: 2,
        slugs: expect.arrayContaining(["blog/hello-world", "news/hello-world"]),
      });
      expect(await postRule()).toBe("/news/{slug}");
      expect(await slugOf(hello)).toBe("news/hello-world");
      expect(await slugOf(draft.id)).toBe("news/seeds");
      expect(await redirectOf("/blog/hello-world")).toBe("/news/hello-world");
      // A draft was never public: no redirect for it.
      expect(await redirectOf("/blog/seeds")).toBeUndefined();
      // The list of the newest posts moves with the word.
      expect(await loadReadingRoutes(db.runner, siteId)).toMatchObject({
        postsSlug: "news",
        postsTitle: "News",
        postsWord: "news",
      });
      // The same choice again changes nothing.
      expect(
        await changePostAddress(db.runner, admin, siteId, { shape: "word", word: "news" }),
      ).toMatchObject({ ok: true, moved: 0 });
      // The change is in the log.
      expect(
        await db.run("select detail from audit_log where action = 'settings.post_address'"),
      ).toHaveLength(1);
    });

    test("the post's name only: old addresses lead there in one step, and the word has no list", async () => {
      const hello = await idOf("blog/hello-world");
      await changePostAddress(db.runner, admin, siteId, { shape: "word", word: "news" });
      expect(await changePostAddress(db.runner, admin, siteId, { shape: "plain" })).toMatchObject({
        ok: true,
        moved: 1,
      });
      expect(await slugOf(hello)).toBe("hello-world");
      expect(await redirectOf("/blog/hello-world")).toBe("/hello-world");
      expect(await redirectOf("/news/hello-world")).toBe("/hello-world");
      expect(await loadReadingRoutes(db.runner, siteId)).toMatchObject({
        postsSlug: null,
        postsAuto: false,
        postsWord: null,
      });
      // Back to /blog/: the redirect from the address that is live again is gone, so there is no loop.
      await changePostAddress(db.runner, admin, siteId, { shape: "word", word: "blog" });
      expect(await slugOf(hello)).toBe("blog/hello-world");
      expect(await redirectOf("/blog/hello-world")).toBeUndefined();
      expect(await redirectOf("/hello-world")).toBe("/blog/hello-world");
      expect(await redirectOf("/news/hello-world")).toBe("/blog/hello-world");
    });

    test("the year and month it went live, in the site's time zone; a draft counts by today", async () => {
      const hello = await idOf("blog/hello-world");
      const draft = await createDraft(db.runner, admin, siteId, { type: "post", title: "Seeds" });
      if (!draft.ok) throw new Error("no draft");
      await saveGeneralSettings(db.runner, admin, siteId, { timeZone: "Asia/Kolkata" });
      const now = Date.UTC(2026, 11, 3, 10, 0);
      expect(
        await changePostAddress(db.runner, admin, siteId, { shape: "dated" }, () => now),
      ).toMatchObject({ ok: true, moved: 2 });
      // 22:13 UTC on 14 November 2023 is already the 15th in Kolkata: still November.
      expect(await slugOf(hello)).toBe("2023/11/hello-world");
      expect(await slugOf(draft.id)).toBe("2026/12/seeds");
      expect(await redirectOf("/blog/hello-world")).toBe("/2023/11/hello-world");
      expect(await loadReadingRoutes(db.runner, siteId)).toMatchObject({ postsWord: null });
    });

    test("nothing moves when a post would land on an address that is taken", async () => {
      const hello = await idOf("blog/hello-world");
      const page = await createDraft(db.runner, admin, siteId, {
        type: "page",
        title: "Hello world",
      });
      if (!page.ok) throw new Error("no page");
      expect(await slugOf(page.id)).toBe("hello-world");
      const refused = await changePostAddress(db.runner, admin, siteId, { shape: "plain" });
      expect(refused).toMatchObject({ ok: false, code: "conflict", field: "postAddress" });
      expect(refused.ok ? "" : refused.message).toContain("/hello-world");
      expect(await postRule()).toBe("/blog/{slug}");
      expect(await slugOf(hello)).toBe("blog/hello-world");
      expect(await redirectOf("/blog/hello-world")).toBeUndefined();
      // A new post of the same name gets an address of its own.
      await db.run("update entries set status = 'trash' where id = ?", [page.id]);
      const other = await createDraft(db.runner, admin, siteId, {
        type: "post",
        title: "Hello world",
      });
      if (!other.ok) throw new Error("no draft");
      expect(await slugOf(other.id)).toBe("blog/hello-world-2");
      // With the page in the trash the post's name only works; the page, restored, gets an address of its own.
      expect(await changePostAddress(db.runner, admin, siteId, { shape: "plain" })).toMatchObject({
        ok: true,
      });
      expect(await slugOf(hello)).toBe("hello-world");
      expect(await restoreEntry(db.runner, admin, siteId, page.id)).toMatchObject({
        ok: true,
        // "hello-world-2" is the other post's now.
        slug: "hello-world-3",
      });
    });

    test("the word cannot be one a content type uses", async () => {
      expect(
        await saveContentType(db.runner, admin, siteId, {
          key: "product",
          label: "Products",
          urlPrefix: "shop/",
        }),
      ).toMatchObject({ ok: true });
      expect(
        await changePostAddress(db.runner, admin, siteId, { shape: "word", word: "shop" }),
      ).toMatchObject({ ok: false, field: "postWord" });
    });

    test("new and saved posts follow the shape: dated by when they go live, and never the home page's address", async () => {
      const now = Date.UTC(2026, 11, 3, 10, 0);
      await changePostAddress(db.runner, admin, siteId, { shape: "dated" }, () => now);
      const made = await createDraft(
        db.runner,
        admin,
        siteId,
        { type: "post", title: "Tulips" },
        () => now,
      );
      if (!made.ok) throw new Error("no draft");
      expect(made.slug).toBe("2026/12/tulips");
      const edit = await loadForEdit(db.runner, admin, siteId, made.id);
      expect(edit).toMatchObject({ ok: true, entry: { slugPart: "tulips" } });
      // Published in January: the address has the month it went live.
      const january = Date.UTC(2027, 0, 5, 9, 0);
      expect(
        await saveContent(
          db.runner,
          admin,
          siteId,
          made.id,
          { title: "Tulips", slugPart: "tulips", status: "published", blocks: [], revision: 1 },
          () => january,
        ),
      ).toMatchObject({ ok: true, slug: "2027/01/tulips" });
      // Saved again later, it keeps the month it went live.
      expect(
        await saveContent(
          db.runner,
          admin,
          siteId,
          made.id,
          { title: "Tulips", slugPart: "tulips", status: "published", blocks: [], revision: 2 },
          () => Date.UTC(2027, 2, 1),
        ),
      ).toMatchObject({ ok: true, slug: "2027/01/tulips" });

      // The post's name only: posts and pages share addresses, and "home" is the front page's.
      await changePostAddress(db.runner, admin, siteId, { shape: "plain" });
      const home = await createDraft(db.runner, admin, siteId, { type: "post", title: "Home" });
      expect(home).toMatchObject({ ok: true, slug: "home-2" });
      const about = await createDraft(db.runner, admin, siteId, { type: "post", title: "About" });
      if (!about.ok) throw new Error("no draft");
      expect(about.slug).toBe("about-2");
      const save = (slugPart: string) =>
        saveContent(db.runner, admin, siteId, about.id, {
          title: "About",
          slugPart,
          status: "draft",
          blocks: [],
          revision: 1,
        });
      expect(await save("about")).toMatchObject({ ok: false, code: "slug_taken" });
      expect(await save("home")).toMatchObject({ ok: false, field: "slug" });
    });
  });
}
