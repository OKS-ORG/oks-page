// A list screen's page, found by the database (audit gap R2): every entry of a large list can be reached page by page, and
// the views, the search, the filters and the order are the database's work, not the browser's.
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createDraft, type Actor } from "./content.js";
import { findEntries, LIST_PAGE_SIZE } from "./entry-list.js";
import { setEntryTerms } from "./entry-terms.js";
import { DEFAULT_ROLES } from "./roles.js";
import { runSetup } from "./setup.js";
import { createTerm } from "./taxonomies.js";

const T = new Date(1_700_000_000_000);
const DAY = 86_400_000;
const actorOf = (userId: string, role: string): Actor => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return { userId, can: (capability) => caps.includes(capability) };
};

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: one page of a list`, () => {
    let db: TestDb;
    let siteId = "";
    let admin: Actor;
    let ben: Actor;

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
      const benId = newId();
      await db.run(
        "insert into users (id, name, email, created_at, updated_at) values (?, 'Ben', 'ben@example.com', ?, ?)",
        [benId, T, T],
      );
      ben = actorOf(benId, "author");
    });
    afterEach(async () => {
      await db.close();
    });

    /** A post by someone, in a status, changed `day` days after T. */
    const post = async (title: string, day: number, status = "draft", who = admin) => {
      const made = await createDraft(db.runner, who, siteId, { type: "post", title });
      if (!made.ok) throw new Error("no draft");
      const at = new Date(T.getTime() + day * DAY);
      await db.run("update entries set status = ?, updated_at = ?, published_at = ? where id = ?", [
        status,
        at,
        status === "published" ? at : null,
        made.id,
      ]);
      return made.id;
    };

    test("LIST-01 a list longer than a page: every entry on exactly one page, newest change first, a page past the end gives the last", async () => {
      for (let i = 1; i <= 120; i++) await post(`Post ${String(i).padStart(3, "0")}`, i);
      const seen: string[] = [];
      for (const page of [1, 2, 3]) {
        const found = await findEntries(db.runner, admin, siteId, "post", { page });
        expect(found.total).toBe(120);
        expect(found.page).toBe(page);
        expect(found.entries).toHaveLength(page < 3 ? LIST_PAGE_SIZE : 20);
        seen.push(...found.entries.map((e) => e.title));
      }
      expect(new Set(seen).size).toBe(120);
      expect(seen[0]).toBe("Post 120");
      expect(seen.at(-1)).toBe("Post 001");
      const past = await findEntries(db.runner, admin, siteId, "post", { page: 9 });
      expect(past.page).toBe(3);
      expect(past.entries[0]!.title).toBe("Post 020");
      expect(past.counts).toEqual({ draft: 120 });
    });

    test("LIST-02 the views count every status; a view, the search and the order are the database's", async () => {
      await post("Bread", 1, "published");
      await post("Rye bread", 2, "draft");
      await post("50% off", 3, "published");
      await post("Offers at 500", 4, "scheduled");
      const found = await findEntries(db.runner, admin, siteId, "post", { status: "published" });
      expect(found.counts).toEqual({ published: 2, draft: 1, scheduled: 1 });
      expect(found.entries.map((e) => e.title)).toEqual(["50% off", "Bread"]);
      // The search ignores capitals and reads % as itself; the address counts too.
      const words = async (w: string) =>
        (await findEntries(db.runner, admin, siteId, "post", { words: w })).entries
          .map((e) => e.title)
          .sort();
      expect(await words("BREAD")).toEqual(["Bread", "Rye bread"]);
      expect(await words("50%")).toEqual(["50% off"]);
      expect(await words("rye-")).toEqual(["Rye bread"]);
      const az = await findEntries(db.runner, admin, siteId, "post", {
        sort: { column: "title", descending: false },
      });
      expect(az.entries.map((e) => e.title)).toEqual([
        "50% off",
        "Bread",
        "Offers at 500",
        "Rye bread",
      ]);
    });

    test("LIST-03 a category, an author and a month filter the list; the choices list what the entries have", async () => {
      const a = await post("In news", 10, "published");
      await post("Not in news", 40, "published");
      await post("Ben's", 41, "draft", ben);
      const term = await createTerm(db.runner, admin, siteId, "category", { name: "News" });
      if (!term.ok) throw new Error("no category");
      await setEntryTerms(db.runner, admin, siteId, a, { categoryIds: [term.id], tags: [] });
      const titles = async (q: Parameters<typeof findEntries>[4]) =>
        (await findEntries(db.runner, admin, siteId, "post", q)).entries.map((e) => e.title);
      expect(await titles({ category: "News" })).toEqual(["In news"]);
      expect(await titles({ author: "Ben" })).toEqual(["Ben's"]);
      const day10 = T.getTime() + 10 * DAY;
      expect(
        await titles({ between: { from: new Date(day10 - DAY), to: new Date(day10 + DAY) } }),
      ).toEqual(["In news"]);
      const all = await findEntries(db.runner, admin, siteId, "post");
      expect(all.categories).toEqual(["News"]);
      expect(all.authors).toEqual(["Anna", "Ben"]);
      expect(all.moments).toHaveLength(3);
    });

    test("LIST-04 ordered by comments and by category, empty ones last", async () => {
      const one = await post("One comment", 1);
      const two = await post("Two comments", 2);
      await post("None", 3);
      for (const [id, n] of [
        [one, 1],
        [two, 2],
      ] as const)
        for (let i = 0; i < n; i++)
          await db.run(
            "insert into comments (id, site_id, entry_id, author_name, content, status, created_at) values (?, ?, ?, 'Zed', 'Nice', 'approved', ?)",
            [newId(), siteId, id, T],
          );
      const most = await findEntries(db.runner, admin, siteId, "post", {
        sort: { column: "comments", descending: true },
      });
      expect(most.entries.map((e) => e.title)).toEqual(["Two comments", "One comment", "None"]);
      for (const [id, name] of [
        [one, "Zebra"],
        [two, "Apple"],
      ] as const) {
        const term = await createTerm(db.runner, admin, siteId, "category", { name });
        if (!term.ok) throw new Error("no category");
        await setEntryTerms(db.runner, admin, siteId, id, { categoryIds: [term.id], tags: [] });
      }
      for (const descending of [false, true]) {
        const byCategory = await findEntries(db.runner, admin, siteId, "post", {
          sort: { column: "categories", descending },
        });
        expect(byCategory.entries.map((e) => e.title)).toEqual(
          descending
            ? ["One comment", "Two comments", "None"]
            : ["Two comments", "One comment", "None"],
        );
      }
    });

    test("LIST-05 someone who may edit only their own sees, counts and finds only theirs; someone else's private entry stays hidden", async () => {
      await post("Anna's draft", 1);
      await post("Anna's private", 2, "private");
      await post("Ben's draft", 3, "draft", ben);
      const found = await findEntries(db.runner, ben, siteId, "post");
      expect(found.entries.map((e) => e.title)).toEqual(["Ben's draft"]);
      expect(found.total).toBe(1);
      expect(found.counts).toEqual({ draft: 1 });
      expect(found.authors).toEqual(["Ben"]);
      const everything = await findEntries(db.runner, admin, siteId, "post");
      expect(everything.total).toBe(3);
      expect(await findEntries(db.runner, ben, siteId, "page")).toMatchObject({ total: 0 });
    });
  });
}
