import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDraft, saveContent, type Actor } from "./content.js";
import { EXCERPT_MAX, loadEntryCard, readEntryCard, setEntryCard } from "./entry-card.js";
import { loadFeedPosts } from "./entry-seo.js";
import { DEFAULT_ROLES } from "./roles.js";
import { runSetup } from "./setup.js";

const T = new Date(1_700_000_000_000);
const actorOf = (userId: string, role: string): Actor => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return { userId, can: (capability) => caps.includes(capability) };
};

describe("reading the card of an entry", () => {
  test("anything not understood reads as empty, and a long excerpt is cut", () => {
    const empty = { picture: "", excerpt: "" };
    for (const meta of [null, "", "not json", "[]", { picture: 5, excerpt: [] }])
      expect(readEntryCard(meta)).toEqual(empty);
    expect(readEntryCard({ picture: "../x", excerpt: "  Hi  " })).toEqual({
      picture: "",
      excerpt: "Hi",
    });
    expect(readEntryCard({ excerpt: "é".repeat(400) }).excerpt).toHaveLength(EXCERPT_MAX);
    expect(readEntryCard('{"picture":"01ARZ3NDEKTSV4RRFFQ69G5FAV"}').picture).toBe(
      "01ARZ3NDEKTSV4RRFFQ69G5FAV",
    );
  });
});

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: the featured picture and the excerpt`, () => {
    let db: TestDb;
    let siteId = "";
    let userId = "";
    let admin: Actor;
    let post = "";

    const file = async (mime: string, status = "ready") => {
      const id = newId();
      await db.run(
        `insert into media (id, site_id, storage_key, filename, mime_type, size_bytes, content_hash, status, uploaded_by, created_at)
         values (?, ?, ?, ?, ?, 10, ?, ?, ?, ?)`,
        [id, siteId, id, id, mime, id, status, userId, T],
      );
      return id;
    };
    const used = async () =>
      (
        await db.run("select media_id, field from entry_media where entry_id = ? order by field", [
          post,
        ])
      ).map((r) => [String(r["media_id"]), String(r["field"])]);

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
          siteName: "S",
          admin: { name: "Anna", email: "anna@example.com", password: "a-long-password" },
        },
      );
      siteId = setup.siteId;
      userId = setup.userId;
      admin = actorOf(userId, "administrator");
      const made = await createDraft(db.runner, admin, siteId, { type: "post", title: "Bread" });
      if (!made.ok) throw new Error("no draft");
      post = made.id;
    });
    afterEach(async () => {
      await db.close();
    });

    const set = (input: { picture?: unknown; excerpt?: unknown }, actor = admin) =>
      setEntryCard(db.runner, actor, siteId, post, input);

    test("both are saved by themselves, kept apart, and taken away again", async () => {
      expect(await loadEntryCard(db.runner, admin, siteId, post)).toMatchObject({
        card: { picture: "", excerpt: "" },
      });
      const picture = await file("image/png");
      expect(await set({ picture })).toMatchObject({ ok: true });
      expect(await set({ excerpt: "  Slow bread,\n baked daily.  " })).toMatchObject({
        ok: true,
        card: { picture, excerpt: "Slow bread, baked daily." },
      });
      expect(await used()).toEqual([[picture, "featured"]]);
      expect(await set({ picture: "" })).toMatchObject({
        card: { picture: "", excerpt: "Slow bread, baked daily." },
      });
      expect(await used()).toEqual([]);
    });

    test("only a ready picture of this library is taken, and the excerpt has a limit", async () => {
      for (const bad of [
        5,
        "x",
        newId(),
        await file("application/pdf"),
        await file("image/png", "processing"),
      ])
        expect(await set({ picture: bad })).toMatchObject({
          ok: false,
          code: "invalid",
          field: "picture",
        });
      for (const bad of [5, "a".repeat(EXCERPT_MAX + 1)])
        expect(await set({ excerpt: bad })).toMatchObject({
          ok: false,
          code: "invalid",
          field: "excerpt",
        });
      expect(await used()).toEqual([]);
    });

    test("a save of the text keeps them and keeps the picture marked as in use; a lost picture does not stop a save", async () => {
      const picture = await file("image/png");
      await set({ picture, excerpt: "Kept." });
      const save = (revision: number) =>
        saveContent(db.runner, admin, siteId, post, {
          title: "Bread",
          slugPart: "bread",
          status: "published",
          blocks: [],
          revision,
        });
      expect(await save(1)).toMatchObject({ ok: true });
      expect(await used()).toEqual([[picture, "featured"]]);
      const feed = await loadFeedPosts(db.runner, siteId, null);
      expect(feed!.items[0]!.excerpt).toBe("Kept.");
      await db.run("delete from media where id = ?", [picture]);
      expect(await save(2)).toMatchObject({ ok: true });
      expect(await used()).toEqual([]);
    });

    test("only a person who may edit the entry", async () => {
      const other = actorOf(newId(), "contributor");
      expect(await set({ excerpt: "Mine now" }, other)).toMatchObject({
        ok: false,
        code: "forbidden",
      });
      expect(await loadEntryCard(db.runner, other, siteId, post)).toMatchObject({ ok: false });
      expect(await setEntryCard(db.runner, admin, siteId, newId(), {})).toMatchObject({
        ok: false,
        code: "not_found",
      });
    });
  });
}
