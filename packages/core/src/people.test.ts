import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Actor } from "./content.js";
import {
  blockMember,
  isBlocked,
  mayResetPassword,
  memberActivity,
  memberSignIn,
  saveMemberProfile,
  signOutEverywhere,
} from "./people.js";
import { loadProfile } from "./profile.js";
import { DEFAULT_ROLES } from "./roles.js";
import { runSetup, type CreateAccount } from "./setup.js";
import { changeMemberRole, listMembers, removeMember } from "./users.js";

const T = new Date(1_700_000_000_000);
const actorOf = (userId: string, role: string): Actor => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return { userId, can: (capability) => caps.includes(capability) };
};

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: one person's page (block, sign out, profile, removal)`, () => {
    let db: TestDb;
    let siteId = "";
    let anna: Actor;
    let annaId = "";

    const createAccount: CreateAccount = async ({ name, email }) => {
      const id = newId();
      await db.run(
        "insert into users (id, name, email, created_at, updated_at) values (?, ?, ?, ?, ?)",
        [id, name, email, T, T],
      );
      return { userId: id };
    };
    const addMember = async (name: string, email: string, role: string) => {
      const { userId } = await createAccount({ name, email, password: "x" });
      const roleRow = await db.run("select id from roles where key = ?", [role]);
      await db.run(
        "insert into site_members (site_id, user_id, role_id, created_at) values (?, ?, ?, ?)",
        [siteId, userId, String(roleRow[0]!["id"]), T],
      );
      return userId;
    };
    const addSession = async (userId: string) => {
      await db.run(
        "insert into auth_sessions (id, user_id, token, expires_at, created_at, updated_at) values (?, ?, ?, ?, ?, ?)",
        [newId(), userId, newId(), new Date(Date.now() + 86_400_000), T, T],
      );
    };
    const sessions = async (userId: string) =>
      Number(
        (await db.run("select count(*) as n from auth_sessions where user_id = ?", [userId]))[0]![
          "n"
        ],
      );
    const addPost = async (author: string, title: string) => {
      const id = newId();
      await db.run(
        `insert into entries (id, site_id, type_key, status, title, slug, author_id, fields, body, plain_text, html, seo, meta, created_at, updated_at)
         values (?, ?, 'post', 'draft', ?, ?, ?, '{}', '{"version":1,"blocks":[]}', '', '', '{}', '{}', ?, ?)`,
        [id, siteId, title, `blog/${id.toLowerCase()}`, author, T, T],
      );
      return id;
    };

    beforeEach(async () => {
      db = await open();
      const setup = await runSetup(db.runner, createAccount, {
        siteName: "S",
        admin: { name: "Anna", email: "anna@example.com", password: "a-long-password" },
      });
      siteId = setup.siteId;
      annaId = setup.userId;
      anna = actorOf(annaId, "administrator");
    });
    afterEach(async () => {
      await db.close();
    });

    test("blocking signs the person out everywhere, shows in the list, and unblocking lets them in again", async () => {
      const eli = await addMember("Eli", "eli@example.com", "editor");
      await addSession(eli);
      await addSession(eli);
      expect((await memberSignIn(db.runner, siteId, eli)).sessions).toBe(2);
      expect(await blockMember(db.runner, anna, siteId, eli, true)).toMatchObject({
        ok: true,
        blocked: true,
      });
      expect(await sessions(eli)).toBe(0);
      expect(await isBlocked(db.runner, eli)).toBe(true);
      expect(
        (await listMembers(db.runner, siteId)).find((m) => m.userId === eli)?.blockedAt,
      ).not.toBeNull();
      expect(await mayResetPassword(db.runner, anna, siteId, eli)).toMatchObject({
        ok: false,
        code: "conflict",
      });
      expect(await blockMember(db.runner, anna, siteId, eli, false)).toMatchObject({ ok: true });
      expect(await isBlocked(db.runner, eli)).toBe(false);
      const audit = await db.run(
        "select action from audit_log where target_id = ? order by created_at, action",
        [eli],
      );
      expect(audit.map((r) => r["action"]).sort()).toEqual(["user.block", "user.unblock"]);
    });

    test("nobody blocks themself, someone with more rights, or the last administrator who can sign in", async () => {
      expect(await blockMember(db.runner, anna, siteId, annaId, true)).toMatchObject({
        ok: false,
        code: "conflict",
      });
      const bo = await addMember("Bo", "bo@example.com", "editor");
      expect(
        await blockMember(db.runner, actorOf(bo, "editor"), siteId, annaId, true),
      ).toMatchObject({ ok: false, code: "forbidden" });
      // Two administrators: one may be blocked; then the other is the last one who can sign in.
      await changeMemberRole(db.runner, anna, siteId, bo, "administrator");
      const bob = actorOf(bo, "administrator");
      expect(await blockMember(db.runner, bob, siteId, annaId, true)).toMatchObject({ ok: true });
      // Bo cannot be demoted or removed now: the blocked Anna cannot look after the site.
      expect(await changeMemberRole(db.runner, anna, siteId, bo, "editor")).toMatchObject({
        ok: false,
        code: "conflict",
      });
      expect(await removeMember(db.runner, anna, siteId, bo)).toMatchObject({
        ok: false,
        code: "conflict",
      });
      // The blocked administrator may still be removed: Bo stays.
      expect(await removeMember(db.runner, bob, siteId, annaId)).toMatchObject({ ok: true });
    });

    test("sign out everywhere ends every session, not for yourself", async () => {
      const eli = await addMember("Eli", "eli@example.com", "author");
      await addSession(eli);
      expect(await signOutEverywhere(db.runner, anna, siteId, eli)).toMatchObject({
        ok: true,
        signedOut: 1,
      });
      expect(await sessions(eli)).toBe(0);
      expect(await signOutEverywhere(db.runner, anna, siteId, annaId)).toMatchObject({
        ok: false,
        code: "conflict",
      });
      expect(
        await signOutEverywhere(db.runner, actorOf(eli, "author"), siteId, annaId),
      ).toMatchObject({ ok: false, code: "forbidden" });
    });

    test("an administrator changes someone's profile: name, bio and address; a taken address is refused", async () => {
      const eli = await addMember("Eli", "eli@example.com", "editor");
      expect(
        await saveMemberProfile(db.runner, anna, siteId, eli, { email: "ANNA@example.com" }),
      ).toMatchObject({ ok: false, code: "conflict", field: "email" });
      expect(
        await saveMemberProfile(db.runner, anna, siteId, eli, { email: "not an address" }),
      ).toMatchObject({ ok: false, code: "invalid", field: "email" });
      expect(
        await saveMemberProfile(db.runner, anna, siteId, eli, { password: "x" }),
      ).toMatchObject({ ok: false, code: "invalid" });
      const saved = await saveMemberProfile(db.runner, anna, siteId, eli, {
        name: "Eli Stone",
        bio: "Bakes on Saturdays.",
        email: "eli.stone@example.com",
      });
      expect(saved).toMatchObject({ ok: true, previousEmail: "eli@example.com" });
      expect(await loadProfile(db.runner, siteId, eli)).toMatchObject({
        name: "Eli Stone",
        bio: "Bakes on Saturdays.",
        email: "eli.stone@example.com",
        emailVerified: false,
      });
      // The same address again is no change.
      expect(
        await saveMemberProfile(db.runner, anna, siteId, eli, { email: "eli.stone@example.com" }),
      ).not.toHaveProperty("previousEmail");
      expect(await saveMemberProfile(db.runner, anna, siteId, annaId, { name: "A" })).toMatchObject(
        { ok: false, code: "conflict" },
      );
    });

    test("removal gives the pages and posts to someone who may write, or keeps them", async () => {
      const eli = await addMember("Eli", "eli@example.com", "author");
      const sub = await addMember("Sam", "sam@example.com", "subscriber");
      const post = await addPost(eli, "Eli post");
      expect(await removeMember(db.runner, anna, siteId, eli, sub)).toMatchObject({
        ok: false,
        code: "invalid",
        field: "giveTo",
      });
      expect(await removeMember(db.runner, anna, siteId, eli, eli)).toMatchObject({
        ok: false,
        code: "invalid",
      });
      expect(await removeMember(db.runner, anna, siteId, eli, annaId)).toMatchObject({
        ok: true,
        given: 1,
      });
      expect((await db.run("select author_id from entries where id = ?", [post]))[0]).toMatchObject(
        { author_id: annaId },
      );
    });

    test("the activity: counts, and the newest things first", async () => {
      const eli = await addMember("Eli", "eli@example.com", "author");
      await addPost(eli, "One");
      await addPost(eli, "Two");
      const activity = await memberActivity(db.runner, siteId, eli);
      expect(activity).toMatchObject({ posts: 2, pages: 0, replies: 0 });
      expect(activity.items.map((i) => i.kind)).toEqual(["edited", "edited"]);
    });
  });
}
