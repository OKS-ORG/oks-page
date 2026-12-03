// Comments on posts: off by default, wait for approval, plain text, moderation. On SQLite and PostgreSQL.
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  addComment,
  approvedComments,
  checkCommentInput,
  COMMENT_PAGE_SIZE,
  commentSettings,
  commentsEnabled,
  countLinks,
  listComments,
  moderateComment,
  needsReview,
  pendingCommentCount,
  replyToComment,
  saveCommentSettings,
  saveCommentsEnabled,
} from "./comments.js";
import { createDraft, saveContent, type Actor } from "./content.js";
import { DEFAULT_ROLES } from "./roles.js";
import { runSetup } from "./setup.js";

const T = new Date(1_700_000_000_000);
const DAYS_AGO_120 = 120 * 86_400_000;
const actorOf = (userId: string, role: string): Actor => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return { userId, can: (capability) => caps.includes(capability) };
};

describe("what a visitor may send", () => {
  test("a name and a text are needed, and the limits are plain", () => {
    expect(checkCommentInput({ name: " ", content: "Hi" })).toMatchObject({
      ok: false,
      field: "name",
    });
    expect(checkCommentInput({ name: "Ann", content: "  " })).toMatchObject({
      ok: false,
      field: "content",
    });
    expect(checkCommentInput({ name: "A".repeat(81), content: "Hi" })).toMatchObject({
      ok: false,
      field: "name",
    });
    expect(checkCommentInput({ name: "Ann", content: "x".repeat(2001) })).toMatchObject({
      ok: false,
      field: "content",
    });
    expect(
      checkCommentInput({ name: "Ann", content: "see http://a.example ".repeat(11) }),
    ).toMatchObject({ ok: false, field: "content" });
    expect(checkCommentInput({ name: " Ann ", content: "Nice\r\npost " })).toEqual({
      ok: true,
      name: "Ann",
      content: "Nice\npost",
    });
  });
});

describe("when a comment waits", () => {
  const one = "see https://www.a.example";
  const two = `${one} and www.b.example`;
  const three = `${two} and http://c.example`;

  test("an address is one link, however it starts", () => {
    expect(countLinks("no link here")).toBe(0);
    expect(countLinks(one)).toBe(1);
    expect(countLinks(three)).toBe(3);
  });

  test("each rule holds what it says, and more than two links always waits", () => {
    expect([one, two, three].map((c) => needsReview("none", c))).toEqual([false, false, true]);
    expect([one, two, three].map((c) => needsReview("links", c))).toEqual([false, true, true]);
    expect([one, two, three].map((c) => needsReview("all", c))).toEqual([true, true, true]);
  });
});

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: comments`, () => {
    let db: TestDb;
    let siteId = "";
    let anna: Actor;
    let writer: Actor;
    let postId = "";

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
      anna = actorOf(setup.userId, "administrator");
      const wid = newId();
      await db.run(
        "insert into users (id, name, email, created_at, updated_at) values (?, ?, ?, ?, ?)",
        [wid, "Wim", "wim@example.com", T, T],
      );
      writer = actorOf(wid, "contributor");
      const made = await createDraft(db.runner, anna, siteId, { type: "post", title: "Hello" });
      if (!made.ok) throw new Error("setup");
      postId = made.id;
      const live = await saveContent(db.runner, anna, siteId, postId, {
        title: "Hello",
        slugPart: "hello",
        status: "published",
        blocks: [
          {
            id: "p1",
            type: "paragraph",
            props: {},
            content: [{ type: "text", text: "Hi", styles: {} }],
            children: [],
          },
        ],
        revision: 1,
      });
      if (!live.ok) throw new Error("setup publish");
    });
    afterEach(async () => db.close());

    test("comments are off for a new site, and only people who manage the settings turn them on", async () => {
      expect(await commentsEnabled(db.runner, siteId)).toBe(false);
      expect(
        await addComment(db.runner, siteId, { entryId: postId, name: "Ann", content: "Hi" }),
      ).toMatchObject({
        ok: false,
        code: "closed",
      });
      expect(await saveCommentsEnabled(db.runner, writer, siteId, true)).toMatchObject({
        ok: false,
        code: "forbidden",
      });
      expect(await saveCommentsEnabled(db.runner, anna, siteId, "yes")).toMatchObject({
        ok: false,
        code: "invalid",
      });
      expect(await saveCommentsEnabled(db.runner, anna, siteId, true)).toEqual({
        ok: true,
        enabled: true,
      });
      expect(await commentsEnabled(db.runner, siteId)).toBe(true);
      // Saving again replaces the value (a second row would break the key).
      expect(await saveCommentsEnabled(db.runner, anna, siteId, false)).toEqual({
        ok: true,
        enabled: false,
      });
    });

    test("a comment waits, is approved, then shows; spam and the trash never show", async () => {
      await saveCommentsEnabled(db.runner, anna, siteId, true);
      const sent = await addComment(db.runner, siteId, {
        entryId: postId,
        name: "Ann",
        content: "<b>Nice</b>\npost",
      });
      expect(sent.ok).toBe(true);
      if (!sent.ok) return;
      expect((await approvedComments(db.runner, siteId, postId)).comments).toEqual([]);
      expect(await pendingCommentCount(db.runner, siteId)).toBe(1);
      const waiting = await listComments(db.runner, anna, siteId, "pending");
      expect(waiting.ok && waiting.comments.map((c) => [c.name, c.entryTitle])).toEqual([
        ["Ann", "Hello"],
      ]);
      expect(await moderateComment(db.runner, writer, siteId, sent.id, "approve")).toMatchObject({
        ok: false,
        code: "forbidden",
      });
      expect(await moderateComment(db.runner, anna, siteId, sent.id, "approve")).toMatchObject({
        ok: true,
        entryId: postId,
      });
      const shown = await approvedComments(db.runner, siteId, postId);
      // Stored as text, exactly as sent (the page draws it as text).
      expect(shown.comments.map((c) => c.content)).toEqual(["<b>Nice</b>\npost"]);
      await moderateComment(db.runner, anna, siteId, sent.id, "spam");
      expect((await approvedComments(db.runner, siteId, postId)).comments).toEqual([]);
      await moderateComment(db.runner, anna, siteId, sent.id, "restore");
      expect(await pendingCommentCount(db.runner, siteId)).toBe(1);
    });

    test("LIST-07 the moderation list comes in pages of 50, newest first, and every waiting comment is on one of them", async () => {
      const start = Date.now() - DAYS_AGO_120;
      for (let i = 1; i <= 120; i++)
        await db.run(
          "insert into comments (id, site_id, entry_id, author_name, content, status, created_at) values (?, ?, ?, ?, 'Hi', 'pending', ?)",
          [
            newId(),
            siteId,
            postId,
            `Visitor ${String(i).padStart(3, "0")}`,
            new Date(start + i * 60_000),
          ],
        );
      const names: string[] = [];
      for (const page of [1, 2, 3]) {
        const listed = await listComments(db.runner, anna, siteId, "pending", page);
        if (!listed.ok) throw new Error("not listed");
        expect(listed.page).toBe(page);
        expect(listed.counts.pending).toBe(120);
        expect(listed.comments).toHaveLength(page < 3 ? COMMENT_PAGE_SIZE : 20);
        names.push(...listed.comments.map((c) => c.name));
      }
      expect(new Set(names).size).toBe(120);
      expect([names[0], names.at(-1)]).toEqual(["Visitor 120", "Visitor 001"]);
      // A page past the end, as after the last comments of a page were decided on, gives the last one.
      expect(await listComments(db.runner, anna, siteId, "pending", 7)).toMatchObject({ page: 3 });
      expect(await listComments(db.runner, anna, siteId, "approved", 2)).toMatchObject({
        page: 1,
        comments: [],
      });
    });

    test("a comment is deleted for good only from the trash; turning comments off hides them", async () => {
      await saveCommentsEnabled(db.runner, anna, siteId, true);
      const sent = await addComment(db.runner, siteId, {
        entryId: postId,
        name: "Ann",
        content: "Hi",
      });
      if (!sent.ok) throw new Error("setup");
      expect(await moderateComment(db.runner, anna, siteId, sent.id, "delete")).toMatchObject({
        ok: false,
        code: "invalid",
      });
      await moderateComment(db.runner, anna, siteId, sent.id, "approve");
      await saveCommentsEnabled(db.runner, anna, siteId, false);
      expect(await approvedComments(db.runner, siteId, postId)).toMatchObject({
        enabled: false,
        comments: [],
      });
      await moderateComment(db.runner, anna, siteId, sent.id, "trash");
      expect(await moderateComment(db.runner, anna, siteId, sent.id, "delete")).toMatchObject({
        ok: true,
      });
      expect(await moderateComment(db.runner, anna, siteId, sent.id, "approve")).toMatchObject({
        ok: false,
        code: "not_found",
      });
    });

    const send = (extra: Record<string, unknown> = {}, content = "Hi") =>
      addComment(db.runner, siteId, { entryId: postId, name: "Ann", content, ...extra });
    const shown = async () =>
      (await approvedComments(db.runner, siteId, postId)).comments.map((c) => c.content);

    test("the rule decides whether a comment appears at once; every comment waits until it is chosen otherwise", async () => {
      await saveCommentsEnabled(db.runner, anna, siteId, true);
      expect(await commentSettings(db.runner, siteId)).toEqual({ enabled: true, hold: "all" });
      expect(await send()).toMatchObject({ ok: true, status: "pending" });
      expect(await saveCommentSettings(db.runner, writer, siteId, { hold: "none" })).toMatchObject({
        ok: false,
        code: "forbidden",
      });
      for (const bad of [{}, { hold: "later" }, { enabled: 1 }])
        expect(await saveCommentSettings(db.runner, anna, siteId, bad)).toMatchObject({
          ok: false,
          code: "invalid",
        });
      // The rule is saved by itself: the switch stays.
      expect(await saveCommentSettings(db.runner, anna, siteId, { hold: "links" })).toEqual({
        ok: true,
        enabled: true,
        hold: "links",
      });
      expect(await send({}, "One www.a.example")).toMatchObject({ status: "approved" });
      expect(await send({}, "Two www.a.example www.b.example")).toMatchObject({
        status: "pending",
      });
      await saveCommentsEnabled(db.runner, anna, siteId, false);
      expect(await commentSettings(db.runner, siteId)).toEqual({ enabled: false, hold: "links" });
    });

    test("replies go three levels deep, under an approved comment of the same post", async () => {
      await saveCommentSettings(db.runner, anna, siteId, { enabled: true, hold: "all" });
      const first = await send({}, "First");
      if (!first.ok) throw new Error("setup");
      // Nobody replies to a comment that does not show yet.
      expect(await send({ parentId: first.id })).toMatchObject({ ok: false, code: "invalid" });
      expect(await send({ parentId: newId() })).toMatchObject({ ok: false, code: "invalid" });
      await moderateComment(db.runner, anna, siteId, first.id, "approve");
      await saveCommentSettings(db.runner, anna, siteId, { hold: "none" });
      const second = await send({ parentId: first.id }, "Second");
      if (!second.ok) throw new Error("setup");
      const third = await send({ parentId: second.id }, "Third");
      if (!third.ok) throw new Error("setup");
      expect(await send({ parentId: third.id })).toMatchObject({ ok: false, code: "invalid" });
      const all = (await approvedComments(db.runner, siteId, postId)).comments;
      expect(all.map((c) => [c.content, c.parentId, c.byAuthor])).toEqual([
        ["First", null, false],
        ["Second", first.id, false],
        ["Third", second.id, false],
      ]);
      // A reply shows only while the comment above it shows.
      await moderateComment(db.runner, anna, siteId, second.id, "trash");
      expect(await shown()).toEqual(["First"]);
      // Deleted for good, its replies move up to where it was.
      await moderateComment(db.runner, anna, siteId, second.id, "delete");
      expect(
        (await approvedComments(db.runner, siteId, postId)).comments.map((c) => [
          c.content,
          c.parentId,
        ]),
      ).toEqual([
        ["First", null],
        ["Third", first.id],
      ]);
    });

    test("a moderator replies under their own name; a waiting comment is approved with the reply", async () => {
      await saveCommentSettings(db.runner, anna, siteId, { enabled: true, hold: "all" });
      const asked = await send({}, "A question");
      if (!asked.ok) throw new Error("setup");
      expect(await replyToComment(db.runner, writer, siteId, asked.id, "No")).toMatchObject({
        ok: false,
        code: "forbidden",
      });
      expect(await replyToComment(db.runner, anna, siteId, asked.id, "  ")).toMatchObject({
        ok: false,
        code: "invalid",
        field: "content",
      });
      const answer = await replyToComment(db.runner, anna, siteId, asked.id, "An answer");
      expect(answer).toMatchObject({ ok: true, entryId: postId, entrySlug: "blog/hello" });
      if (!answer.ok) return;
      expect(
        (await approvedComments(db.runner, siteId, postId)).comments.map((c) => [
          c.name,
          c.content,
          c.byAuthor,
        ]),
      ).toEqual([
        ["Ann", "A question", false],
        ["Anna", "An answer", true],
      ]);
      const listed = await listComments(db.runner, anna, siteId, "approved");
      expect(
        listed.ok &&
          listed.comments
            .map((c) => [c.content, c.replyTo, c.byAuthor, c.links])
            .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      ).toEqual([
        ["A question", null, false, 0],
        ["An answer", "Ann", true, 0],
      ]);
      // A reply to the deepest comment sits beside it.
      const deep = await replyToComment(db.runner, anna, siteId, answer.id, "Deeper");
      if (!deep.ok) throw new Error("setup");
      const deepest = await replyToComment(db.runner, anna, siteId, deep.id, "Beside");
      expect(deepest.ok).toBe(true);
      const beside = (await approvedComments(db.runner, siteId, postId)).comments.find(
        (c) => c.content === "Beside",
      )!;
      expect(beside.parentId).toBe(answer.id);
      await moderateComment(db.runner, anna, siteId, asked.id, "spam");
      expect(await replyToComment(db.runner, anna, siteId, asked.id, "Late")).toMatchObject({
        ok: false,
        code: "invalid",
      });
    });

    test("only a published post takes comments", async () => {
      await saveCommentsEnabled(db.runner, anna, siteId, true);
      const draft = await createDraft(db.runner, anna, siteId, { type: "post", title: "Later" });
      const page = await createDraft(db.runner, anna, siteId, { type: "page", title: "About" });
      if (!draft.ok || !page.ok) throw new Error("setup");
      for (const id of [draft.id, page.id, "01ARZ3NDEKTSV4RRFFQ69G5FAV"])
        expect(
          await addComment(db.runner, siteId, { entryId: id, name: "Ann", content: "Hi" }),
        ).toMatchObject({
          ok: false,
          code: "not_found",
        });
    });
  });
}
