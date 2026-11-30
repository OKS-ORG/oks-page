// The library's folders and counts, and the list's new questions, on SQLite and PostgreSQL.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { localAdapter } from "@oks-page/media";
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDraft, type Actor } from "./content.js";
import {
  createFolder,
  deleteFolder,
  mediaSummary,
  moveMedia,
  renameFolder,
} from "./media-folders.js";
import { listMedia, updateMedia, uploadMedia, type MediaContext } from "./media.js";
import { DEFAULT_ROLES } from "./roles.js";
import { runSetup } from "./setup.js";

const T = new Date(1_700_000_000_000);
const actorOf = (userId: string, role: string): Actor => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return { userId, can: (capability) => caps.includes(capability) };
};
const png = () =>
  sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 200, g: 0, b: 0 } } })
    .png()
    .toBuffer();
const PDF = new TextEncoder().encode("%PDF-1.7\n%test\n");

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: media folders`, () => {
    let db: TestDb;
    let dir: string;
    let ctx: MediaContext;
    let siteId = "";
    let anna: Actor; // administrator
    let bob: Actor; // author
    let cara: Actor; // contributor
    let sam: Actor; // subscriber

    const user = async (name: string) => {
      const id = newId();
      await db.run(
        "insert into users (id, name, email, created_at, updated_at) values (?, ?, ?, ?, ?)",
        [id, name, `${name.toLowerCase()}@example.com`, T, T],
      );
      return id;
    };
    const upload = async (actor: Actor, name: string, bytes: Uint8Array | Buffer) => {
      const r = await uploadMedia(db.runner, ctx, actor, siteId, {
        fileName: name,
        bytes: new Uint8Array(bytes),
      });
      if (!r.ok) throw new Error(r.message);
      return r.id;
    };
    const folder = async (name: string) => {
      const r = await createFolder(db.runner, anna, siteId, name);
      if (!r.ok) throw new Error(r.message);
      return r.id;
    };
    const summary = async (actor: Actor) => {
      const r = await mediaSummary(db.runner, actor, siteId);
      if (!r.ok) throw new Error(r.message);
      return r.summary;
    };
    const names = async (actor: Actor, options: Parameters<typeof listMedia>[4]) => {
      const r = await listMedia(db.runner, ctx, actor, siteId, options);
      if (!r.ok) throw new Error(r.message);
      return r.items.map((i) => i.fileName).sort();
    };

    beforeEach(async () => {
      db = await open();
      dir = await mkdtemp(path.join(tmpdir(), "oks-media-folders-"));
      ctx = { storage: localAdapter({ root: dir, baseUrl: "/uploads" }) };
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
      anna = actorOf(setup.userId, "administrator");
      bob = actorOf(await user("Bob"), "author");
      cara = actorOf(await user("Cara"), "contributor");
      sam = actorOf(await user("Sam"), "subscriber");
    });
    afterEach(async () => {
      await db.close();
      await rm(dir, { recursive: true, force: true });
    });

    test("an empty library counts nothing", async () => {
      expect(await summary(anna)).toEqual({
        files: 0,
        bytes: 0,
        images: 0,
        videos: 0,
        audio: 0,
        documents: 0,
        noDescription: 0,
        folders: [],
      });
    });

    test("a folder gets a name that is not empty, too long or taken", async () => {
      await folder("  Shop   photos ");
      expect((await summary(anna)).folders).toMatchObject([{ name: "Shop photos", files: 0 }]);
      for (const bad of ["", "   ", "x".repeat(61), "SHOP PHOTOS", 7])
        expect((await createFolder(db.runner, anna, siteId, bad)).ok, String(bad)).toBe(false);
      await folder("x".repeat(60));
    });

    test("folders are listed by name, with the number of files in each", async () => {
      const b = await folder("Bakery");
      await folder("Menus 10");
      await folder("Menus 2");
      const file = await upload(anna, "loaf.png", await png());
      expect(await moveMedia(db.runner, anna, siteId, [file], b)).toEqual({ ok: true, moved: 1 });
      expect((await summary(anna)).folders.map((f) => [f.name, f.files])).toEqual([
        ["Bakery", 1],
        ["Menus 2", 0],
        ["Menus 10", 0],
      ]);
      expect(await names(anna, { folderId: b })).toEqual(["loaf.png"]);
      expect(await moveMedia(db.runner, anna, siteId, [file], null)).toMatchObject({ ok: true });
      expect(await names(anna, { folderId: b })).toEqual([]);
    });

    test("renaming keeps the files; deleting a folder keeps them too", async () => {
      const id = await folder("Old");
      await folder("Other");
      const file = await upload(anna, "kept.pdf", PDF);
      await moveMedia(db.runner, anna, siteId, [file], id);
      expect((await renameFolder(db.runner, anna, siteId, id, "other")).ok).toBe(false);
      // Its own name in other capitals is not "taken".
      expect((await renameFolder(db.runner, anna, siteId, id, "OLD")).ok).toBe(true);
      expect((await renameFolder(db.runner, anna, siteId, newId(), "New")).ok).toBe(false);
      expect(await deleteFolder(db.runner, anna, siteId, id)).toEqual({ ok: true });
      expect(await names(anna, {})).toEqual(["kept.pdf"]);
      expect(await names(anna, { folderId: null })).toEqual(["kept.pdf"]);
      expect((await deleteFolder(db.runner, anna, siteId, id)).ok).toBe(false);
    });

    test("an author counts and moves only their own files, and cannot rename or delete folders", async () => {
      const id = await folder("Shared");
      const mine = await upload(bob, "mine.png", await png());
      const theirs = await upload(anna, "theirs.pdf", PDF);
      await moveMedia(db.runner, anna, siteId, [theirs], id);
      expect(await summary(bob)).toMatchObject({
        files: 1,
        images: 1,
        documents: 0,
        folders: [{ name: "Shared", files: 0 }],
      });
      // All or none: a file that is not theirs stops the whole move.
      expect((await moveMedia(db.runner, bob, siteId, [mine, theirs], id)).ok).toBe(false);
      expect(await names(anna, { folderId: id })).toEqual(["theirs.pdf"]);
      expect((await moveMedia(db.runner, bob, siteId, [mine], id)).ok).toBe(true);
      expect((await createFolder(db.runner, bob, siteId, "Bob's")).ok).toBe(true);
      expect(await renameFolder(db.runner, bob, siteId, id, "Mine")).toMatchObject({
        code: "forbidden",
      });
      expect(await deleteFolder(db.runner, bob, siteId, id)).toMatchObject({ code: "forbidden" });
    });

    test("people without the library get nothing", async () => {
      for (const actor of [cara, sam]) {
        expect((await mediaSummary(db.runner, actor, siteId)).ok).toBe(false);
        expect((await createFolder(db.runner, actor, siteId, "No")).ok).toBe(false);
      }
    });

    test("a move needs files, a folder of this site and at most 200 files", async () => {
      const file = await upload(anna, "a.pdf", PDF);
      expect((await moveMedia(db.runner, anna, siteId, [], null)).ok).toBe(false);
      expect((await moveMedia(db.runner, anna, siteId, [file], newId())).ok).toBe(false);
      expect((await moveMedia(db.runner, anna, siteId, [newId()], null)).ok).toBe(false);
      const many = Array.from({ length: 201 }, () => newId());
      expect(await moveMedia(db.runner, anna, siteId, many, null)).toMatchObject({
        code: "invalid",
      });
    });

    test("the counts say what the library holds, and the room it takes", async () => {
      const picture = await upload(anna, "pic.png", await png());
      await upload(anna, "paper.pdf", PDF);
      const before = await summary(anna);
      expect(before).toMatchObject({ files: 2, images: 1, documents: 1, noDescription: 1 });
      const sizes = await db.run("select size_bytes from media");
      expect(before.bytes).toBe(sizes.reduce((n, r) => n + Number(r["size_bytes"]), 0));
      await db.run(
        "insert into media_variants (media_id, width, format, storage_key, size_bytes) values (?, 20, 'webp', 'x/y-20.webp', 100)",
        [picture],
      );
      expect((await summary(anna)).bytes).toBe(before.bytes + 100);
      await updateMedia(db.runner, anna, siteId, picture, { alt: "A red square" });
      expect((await summary(anna)).noDescription).toBe(0);
    });

    test("the list finds pictures without a description, searches descriptions and says where files are used", async () => {
      const bare = await upload(anna, "bare.png", await png());
      const told = await upload(anna, "told.png", await png());
      const paper = await upload(anna, "paper.pdf", PDF);
      await updateMedia(db.runner, anna, siteId, told, { alt: "A red square" });
      await updateMedia(db.runner, anna, siteId, paper, { description: "Prices for autumn" });
      expect(await names(anna, { noDescription: true })).toEqual(["bare.png"]);
      expect(await names(anna, { search: "autumn" })).toEqual(["paper.pdf"]);
      const made = await createDraft(db.runner, anna, siteId, {
        type: "page",
        editor: "writing",
        title: "About us",
      });
      if (!made.ok) throw new Error(made.message);
      const entry = made.id;
      await db.run("insert into entry_media (entry_id, media_id, field) values (?, ?, 'x')", [
        entry,
        bare,
      ]);
      const listed = await listMedia(db.runner, ctx, anna, siteId, { withUses: true });
      if (!listed.ok) throw new Error(listed.message);
      expect(listed.items.find((i) => i.id === bare)!.usedIn).toEqual([
        { id: entry, title: "About us", type: "page" },
      ]);
      expect(listed.items.find((i) => i.id === told)!.usedIn).toEqual([]);
    });
  });
}
