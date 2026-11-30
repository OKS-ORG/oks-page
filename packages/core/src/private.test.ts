// Private pages and posts (spec 01: the status "private"): for their writer and for people whose role may read private
// content; nobody else opens, lists, finds, copies or trashes them. On SQLite and PostgreSQL.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { localAdapter } from "@oks-page/media";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { searchAdminEntries } from "./admin-search.js";
import {
  createDraft,
  duplicateEntry,
  listEntries,
  loadForEdit,
  saveContent,
  type Actor,
} from "./content.js";
import { getMedia, uploadMedia } from "./media.js";
import { maySeePrivateEntry, privateEntryAt } from "./preview.js";
import { listRevisions } from "./revisions.js";
import { DEFAULT_ROLES } from "./roles.js";
import { runSetup } from "./setup.js";
import { trashEntry } from "./trash.js";

const T = new Date(1_700_000_000_000);
const actorOf = (userId: string, role: string): Actor => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return { userId, can: (capability) => caps.includes(capability) };
};

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: private pages`, () => {
    let db: TestDb;
    let siteId = "";
    let editor: Actor;
    let author: Actor;
    let other: Actor; // another author
    let writer: Actor; // contributor
    let client: Actor; // may edit anyone's content, but not read private content

    const user = async (name: string) => {
      const id = newId();
      await db.run(
        "insert into users (id, name, email, created_at, updated_at) values (?, ?, ?, ?, ?)",
        [id, name, `${name.toLowerCase()}@example.com`, T, T],
      );
      return id;
    };
    beforeEach(async () => {
      db = await open();
      const setup = await runSetup(
        db.runner,
        async ({ name, email }) => {
          const userId = newId();
          await db.run(
            "insert into users (id, name, email, created_at, updated_at) values (?, ?, ?, ?, ?)",
            [userId, name, email, T, T],
          );
          return { userId };
        },
        {
          siteName: "S",
          admin: { name: "Anna", email: "anna@example.com", password: "a-long-password" },
        },
      );
      siteId = setup.siteId;
      editor = actorOf(setup.userId, "editor");
      author = actorOf(await user("Bob"), "author");
      other = actorOf(await user("Bea"), "author");
      writer = actorOf(await user("Wim"), "contributor");
      client = actorOf(await user("Cleo"), "client");
    });
    afterEach(async () => db.close());

    const save = (who: Actor, id: string, status: string, revision: number) =>
      saveContent(db.runner, who, siteId, id, {
        title: "Team notes",
        slugPart: "team-notes",
        status,
        blocks: [],
        revision,
      });
    /** A page Bob wrote and made private. */
    const privatePage = async () => {
      const made = await createDraft(db.runner, author, siteId, {
        type: "page",
        title: "Team notes",
      });
      if (!made.ok) throw new Error(made.message);
      const saved = await save(author, made.id, "private", made.revision);
      if (!saved.ok) throw new Error(saved.message);
      return { id: made.id, slug: saved.slug, revision: saved.revision };
    };

    test("someone who may publish makes a page private; it gets no publish date", async () => {
      const page = await privatePage();
      const row = (
        await db.runner.all(`select status, published_at from entries where id = ?`, [page.id])
      )[0]!;
      expect(row["status"]).toBe("private");
      expect(row["published_at"]).toBeNull();
    });

    test("someone who may not publish can neither make a page private nor take it out of private", async () => {
      const made = await createDraft(db.runner, writer, siteId, {
        type: "page",
        title: "Team notes",
      });
      if (!made.ok) throw new Error(made.message);
      expect(await save(writer, made.id, "private", made.revision)).toMatchObject({
        ok: false,
        code: "forbidden",
      });
      const byEditor = await save(editor, made.id, "private", made.revision);
      if (!byEditor.ok) throw new Error(byEditor.message);
      // It is Wim's own page, and they see it; changing it is for someone who may publish.
      expect((await loadForEdit(db.runner, writer, siteId, made.id)).ok).toBe(true);
      for (const status of ["draft", "pending", "private"])
        expect(await save(writer, made.id, status, byEditor.revision), status).toMatchObject({
          ok: false,
          code: "forbidden",
        });
      expect((await save(editor, made.id, "draft", byEditor.revision)).ok).toBe(true);
    });

    test("its writer and a role that reads private content open it; others do not, in any list or search", async () => {
      const page = await privatePage();
      for (const [name, actor, may] of [
        ["writer", author, true],
        ["editor", editor, true],
        ["client", client, false],
        ["another author", other, false],
      ] as const) {
        expect((await loadForEdit(db.runner, actor, siteId, page.id)).ok, name).toBe(may);
        expect(await maySeePrivateEntry(db.runner, actor, siteId, page.id), name).toBe(may);
        const listed = await listEntries(db.runner, actor, siteId, "page");
        expect(
          listed.some((e) => e.id === page.id),
          name,
        ).toBe(may);
        const found = await searchAdminEntries(db.runner, actor, siteId, "team notes");
        expect(found.length, name).toBe(may ? 1 : 0);
        expect((await listRevisions(db.runner, actor, siteId, page.id)).ok, name).toBe(may);
      }
    });

    test("someone who cannot read it cannot change, copy or trash it", async () => {
      const page = await privatePage();
      expect((await save(client, page.id, "private", page.revision)).ok).toBe(false);
      expect((await duplicateEntry(db.runner, client, siteId, page.id)).ok).toBe(false);
      expect((await trashEntry(db.runner, client, siteId, page.id)).ok).toBe(false);
      expect((await duplicateEntry(db.runner, editor, siteId, page.id)).ok).toBe(true);
      expect((await trashEntry(db.runner, editor, siteId, page.id)).ok).toBe(true);
    });

    test("a file's list of uses does not name a private page to someone who may not read it", async () => {
      const page = await privatePage();
      const dir = await mkdtemp(path.join(tmpdir(), "oks-private-"));
      try {
        const ctx = { storage: localAdapter({ root: dir, baseUrl: "/uploads" }) };
        const file = await uploadMedia(db.runner, ctx, editor, siteId, {
          fileName: "notes.pdf",
          bytes: new TextEncoder().encode("%PDF-1.7\n"),
        });
        if (!file.ok) throw new Error(file.message);
        await db.run("insert into entry_media (entry_id, media_id, field) values (?, ?, 'x')", [
          page.id,
          file.id,
        ]);
        const titles = async (actor: Actor) => {
          const got = await getMedia(db.runner, ctx, actor, siteId, file.id);
          return got.ok ? got.usedIn.map((u) => u.title) : got.message;
        };
        expect(await titles(editor)).toEqual(["Team notes"]);
        expect(await titles(client)).toEqual(["A private page or post"]);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });

    test("it is found at its address only while it is private", async () => {
      const page = await privatePage();
      expect(await privateEntryAt(db.runner, siteId, page.slug)).toBe(page.id);
      expect(await privateEntryAt(db.runner, siteId, "nothing")).toBeNull();
      expect((await save(editor, page.id, "published", page.revision)).ok).toBe(true);
      expect(await privateEntryAt(db.runner, siteId, page.slug)).toBeNull();
      expect(await maySeePrivateEntry(db.runner, editor, siteId, page.id)).toBe(false);
    });
  });
}
