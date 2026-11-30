// "Duplicate" of the row menu: a copy of a page or post as a new draft of the person who makes it.
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDraft, duplicateEntry, listEntries, type Actor } from "./content.js";
import { DEFAULT_ROLES } from "./roles.js";
import { runSetup } from "./setup.js";
import { setEntryTerms } from "./entry-terms.js";
import { createTerm } from "./taxonomies.js";
import { trashEntry } from "./trash.js";

const T = new Date(1_700_000_000_000);
const actorOf = (userId: string, role: string): Actor => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return { userId, can: (capability) => caps.includes(capability) };
};

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: duplicating an entry`, () => {
    let db: TestDb;
    let siteId = "";
    let admin: Actor;
    let post = "";
    let picture = "";

    const person = async (name: string, email: string) => {
      const id = newId();
      await db.run(
        "insert into users (id, name, email, created_at, updated_at) values (?, ?, ?, ?, ?)",
        [id, name, email, T, T],
      );
      return id;
    };
    const row = async (id: string) =>
      (await db.run("select * from entries where id = ?", [id]))[0]!;
    const parsed = (value: unknown) => (typeof value === "string" ? JSON.parse(value) : value);

    beforeEach(async () => {
      db = await open();
      const setup = await runSetup(
        db.runner,
        async ({ name, email }) => ({ userId: await person(name, email) }),
        {
          siteName: "S",
          admin: { name: "Anna", email: "anna@example.com", password: "a-long-password" },
        },
      );
      siteId = setup.siteId;
      admin = actorOf(setup.userId, "administrator");
      const made = await createDraft(db.runner, admin, siteId, { type: "post", title: "Bread" });
      if (!made.ok) throw new Error("no draft");
      post = made.id;
      picture = newId();
      await db.run(
        `insert into media (id, site_id, storage_key, filename, mime_type, size_bytes, content_hash, status, uploaded_by, created_at)
         values (?, ?, ?, ?, 'image/png', 10, ?, 'ready', ?, ?)`,
        [picture, siteId, picture, picture, picture, setup.userId, T],
      );
      await db.run(
        "insert into entry_media (entry_id, media_id, field) values (?, ?, 'featured')",
        [post, picture],
      );
      const term = await createTerm(db.runner, admin, siteId, "category", { name: "Bakery" });
      if (!term.ok) throw new Error("no category");
      await setEntryTerms(db.runner, admin, siteId, post, { categoryIds: [term.id], tags: [] });
      await db.run(
        "update entries set status = 'published', published_at = ?, plain_text = 'Rye loaf', body = ?, meta = ?, seo = ? where id = ?",
        [
          T,
          JSON.stringify({ version: 1, blocks: [] }),
          JSON.stringify({ picture, editor: "layout", scheduledBy: "x", publishAnyway: true }),
          JSON.stringify({ description: "About bread" }),
          post,
        ],
      );
    });
    afterEach(async () => {
      await db.close();
    });

    test("the copy is a draft with the same text, settings, categories and picture, at its own address", async () => {
      const copy = await duplicateEntry(db.runner, admin, siteId, post);
      expect(copy).toMatchObject({ ok: true, slug: "blog/copy-of-bread" });
      if (!copy.ok) return;
      const made = await row(copy.id);
      expect(made).toMatchObject({
        title: "Copy of Bread",
        status: "draft",
        plain_text: "Rye loaf",
        author_id: admin.userId,
        published_at: null,
        scheduled_at: null,
      });
      expect(parsed(made["meta"])).toEqual({ picture, editor: "layout" });
      expect(parsed(made["seo"])).toEqual({ description: "About bread" });
      const listed = (await listEntries(db.runner, admin, siteId, "post")).find(
        (e) => e.id === copy.id,
      )!;
      expect(listed).toMatchObject({ categories: ["Bakery"], picture, comments: 0, words: 2 });
      expect(
        await db.run("select field from entry_media where entry_id = ?", [copy.id]),
      ).toHaveLength(1);
      // The original is as it was, and a second copy gets the next address.
      expect(await row(post)).toMatchObject({ title: "Bread", status: "published" });
      expect(await duplicateEntry(db.runner, admin, siteId, post)).toMatchObject({
        ok: true,
        slug: "blog/copy-of-bread-2",
      });
    });

    test("a long title is cut to the length a title may have", async () => {
      await db.run("update entries set title = ? where id = ?", ["é".repeat(200), post]);
      const copy = await duplicateEntry(db.runner, admin, siteId, post);
      if (!copy.ok) throw new Error(copy.message);
      expect(Array.from(String((await row(copy.id))["title"]))).toHaveLength(200);
    });

    test("only someone who may edit it and add one may copy it; one in the trash cannot be copied", async () => {
      const other = actorOf(await person("Cara", "cara@example.com"), "author");
      expect(await duplicateEntry(db.runner, other, siteId, post)).toMatchObject({
        ok: false,
        code: "forbidden",
      });
      const none: Actor = { userId: admin.userId, can: (c) => c === "content.edit_any" };
      expect(await duplicateEntry(db.runner, none, siteId, post)).toMatchObject({
        ok: false,
        code: "forbidden",
      });
      expect(await duplicateEntry(db.runner, admin, siteId, newId())).toMatchObject({
        ok: false,
        code: "not_found",
      });
      await trashEntry(db.runner, admin, siteId, post);
      expect(await duplicateEntry(db.runner, admin, siteId, post)).toMatchObject({
        ok: false,
        code: "not_found",
      });
    });
  });
}
