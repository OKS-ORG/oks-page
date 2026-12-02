// A person's own profile: the name and photo live on the person, the website, bio and time zone are kept per person on the site,
// a value that does not fit is refused in plain words and nothing is saved, and nobody's save touches another person.
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { loadProfile, saveProfile } from "./profile.js";
import { runSetup } from "./setup.js";

const T = new Date(1_700_000_000_000);

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: a person's profile`, () => {
    let db: TestDb;
    let siteId = "";
    let userId = "";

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
          admin: { name: "Anna", email: "anna@example.com", password: "a-long-password" },
        },
      );
      siteId = setup.siteId;
      userId = setup.userId;
    });
    afterEach(async () => db.close());

    test("a new profile has the person's name and email and nothing else", async () => {
      const profile = await loadProfile(db.runner, siteId, userId);
      expect(profile).toMatchObject({
        name: "Anna",
        email: "anna@example.com",
        photo: "",
        website: "",
        bio: "",
        timeZone: "",
        roleLabel: "Administrator",
      });
      expect(await loadProfile(db.runner, siteId, newId())).toBeNull();
    });

    test("what is given is saved and the rest is kept", async () => {
      const first = await saveProfile(db.runner, siteId, userId, {
        name: "  Anna Meyer ",
        website: "https://anna.example",
        bio: "Gardener and writer.",
        timeZone: "Europe/Berlin",
      });
      expect(first).toMatchObject({
        ok: true,
        profile: {
          name: "Anna Meyer",
          website: "https://anna.example",
          bio: "Gardener and writer.",
          timeZone: "Europe/Berlin",
        },
      });
      await saveProfile(db.runner, siteId, userId, { bio: "Now a bio that is new." });
      expect(await loadProfile(db.runner, siteId, userId)).toMatchObject({
        name: "Anna Meyer",
        website: "https://anna.example",
        bio: "Now a bio that is new.",
        timeZone: "Europe/Berlin",
      });
    });

    test("a value that does not fit is refused in words and nothing changes", async () => {
      const refused = async (input: unknown, field: string, words: RegExp) => {
        const done = await saveProfile(db.runner, siteId, userId, input);
        expect(done).toMatchObject({ ok: false, code: "invalid", field });
        expect((done as { message: string }).message).toMatch(words);
      };
      await refused({ name: "   " }, "name", /Write the name/);
      await refused({ name: "x".repeat(81) }, "name", /at most 80/);
      await refused({ website: "javascript:alert(1)" }, "website", /https:\/\//);
      await refused({ website: "anna" }, "website", /https:\/\//);
      await refused({ bio: "x".repeat(301) }, "bio", /at most 300/);
      await refused({ timeZone: "Mars/Base" }, "timeZone", /not a time zone/);
      await refused({ photo: newId() }, "photo", /not in the library/);
      await refused({ colour: "red" }, "colour", /not a profile setting/);
      expect(await saveProfile(db.runner, siteId, userId, "name")).toMatchObject({
        ok: false,
        code: "invalid",
      });
      expect(await loadProfile(db.runner, siteId, userId)).toMatchObject({ name: "Anna", bio: "" });
    });

    test("a picture from the library can be the photo, and taken away again", async () => {
      const mediaId = newId();
      await db.run(
        `insert into media (id, site_id, storage_key, filename, mime_type, size_bytes, width, height, content_hash, uploaded_by, created_at)
         values (?, ?, 'k', 'me.png', 'image/png', 10, 256, 256, 'h', ?, ?)`,
        [mediaId, siteId, userId, T],
      );
      expect(await saveProfile(db.runner, siteId, userId, { photo: mediaId })).toMatchObject({
        ok: true,
        profile: { photo: mediaId },
      });
      expect((await loadProfile(db.runner, siteId, userId))?.photo).toBe(mediaId);
      await saveProfile(db.runner, siteId, userId, { photo: "" });
      expect((await loadProfile(db.runner, siteId, userId))?.photo).toBe("");
    });
  });
}
