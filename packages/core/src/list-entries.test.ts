// What the list of pages and posts is given about each one: its dates, how many words it has, its categories, its
// approved comments and its picture.
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDraft, listEntries, type Actor } from "./content.js";
import { DEFAULT_ROLES } from "./roles.js";
import { runSetup } from "./setup.js";
import { setEntryTerms } from "./entry-terms.js";
import { createTerm } from "./taxonomies.js";

const T = new Date(1_700_000_000_000);
const actorOf = (userId: string, role: string): Actor => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return { userId, can: (capability) => caps.includes(capability) };
};

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: the list of entries`, () => {
    let db: TestDb;
    let siteId = "";
    let admin: Actor;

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
      admin = actorOf(setup.userId, "administrator");
    });
    afterEach(async () => {
      await db.close();
    });

    const draft = async (title: string) => {
      const made = await createDraft(db.runner, admin, siteId, { type: "post", title });
      if (!made.ok) throw new Error("no draft");
      return made.id;
    };
    const list = async () =>
      new Map((await listEntries(db.runner, admin, siteId, "post")).map((e) => [e.title, e]));

    test("a new draft has no dates, words, categories, comments or picture", async () => {
      await draft("Empty");
      expect((await list()).get("Empty")).toMatchObject({
        publishedAt: null,
        scheduledAt: null,
        words: 0,
        categories: [],
        comments: 0,
        picture: "",
        authorName: "Anna",
      });
    });

    test("each entry has its own words, dates, categories in order, approved comments and picture", async () => {
      const bread = await draft("Bread");
      const other = await draft("Other");
      const picture = newId();
      const published = new Date(1_700_100_000_000);
      await db.run("update entries set plain_text = ?, published_at = ?, meta = ? where id = ?", [
        "Our rye loaf, baked every morning.",
        published,
        JSON.stringify({ picture }),
        bread,
      ]);
      const later = new Date(1_900_000_000_000);
      await db.run("update entries set scheduled_at = ?, status = 'scheduled' where id = ?", [
        later,
        other,
      ]);
      const ids: string[] = [];
      for (const name of ["News", "Bakery"]) {
        const term = await createTerm(db.runner, admin, siteId, "category", { name });
        if (!term.ok) throw new Error("no category");
        ids.push(term.id);
      }
      const set = await setEntryTerms(db.runner, admin, siteId, bread, {
        categoryIds: ids,
        tags: ["a tag is not a category"],
      });
      expect(set.ok).toBe(true);
      for (const status of ["approved", "approved", "pending", "spam"])
        await db.run(
          "insert into comments (id, site_id, entry_id, author_name, content, status, created_at) values (?, ?, ?, 'Zed', 'Nice', ?, ?)",
          [newId(), siteId, bread, status, T],
        );

      const all = await list();
      expect(all.get("Bread")).toMatchObject({
        publishedAt: published.toISOString(),
        scheduledAt: null,
        words: 6,
        comments: 2,
        picture,
      });
      expect(all.get("Bread")!.categories).toEqual(["News", "Bakery"]);
      expect(all.get("Other")).toMatchObject({
        scheduledAt: later.toISOString(),
        words: 0,
        categories: [],
        comments: 0,
        picture: "",
      });
    });
  });
}
