// The Roles screen's rules: what each role may do, the site's own roles, and that nobody gives away a right they do not
// have (spec 02, section 6). On SQLite and PostgreSQL.
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Actor } from "./content.js";
import {
  createRole,
  deleteRole,
  listRoleViews,
  mayHandleRole,
  ROLE_RIGHTS,
  updateRole,
} from "./roles.js";
import { runSetup } from "./setup.js";
import { changeMemberRole, createInvitation, removeMember } from "./users.js";

const T = new Date(1_700_000_000_000);

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: roles`, () => {
    let db: TestDb;
    let siteId = "";
    let anna: Actor;

    const person = async (name: string) => {
      const id = newId();
      await db.run(
        "insert into users (id, name, email, created_at, updated_at) values (?, ?, ?, ?, ?)",
        [id, name, `${name.toLowerCase()}@example.com`, T, T],
      );
      return id;
    };
    /** The person as the real admin sees them: their rights are read from the database (as @oks-page/auth reads them). */
    const actor = async (userId: string): Promise<Actor> => {
      const rows = await db.run(
        "select r.key as role_key, c.capability, c.scope_type_key as scope from site_members m join roles r on r.id = m.role_id left join role_capabilities c on c.role_id = r.id where m.site_id = ? and m.user_id = ?",
        [siteId, userId],
      );
      const administrator = rows.some((r) => r["role_key"] === "administrator");
      return {
        userId,
        can: (capability, type) =>
          administrator ||
          rows.some(
            (r) =>
              r["capability"] === capability &&
              (String(r["scope"] ?? "") === "" || r["scope"] === type),
          ),
      };
    };
    const member = async (name: string, role: string) => {
      const id = await person(name);
      const row = await db.run("select id from roles where key = ?", [role]);
      await db.run(
        "insert into site_members (site_id, user_id, role_id, created_at) values (?, ?, ?, ?)",
        [siteId, id, String(row[0]!["id"]), T],
      );
      return id;
    };

    beforeEach(async () => {
      db = await open();
      const setup = await runSetup(
        db.runner,
        async ({ name }) => ({ userId: await person(name) }),
        {
          siteName: "S",
          admin: { name: "Anna", email: "anna@example.com", password: "a-long-password" },
        },
      );
      siteId = setup.siteId;
      anna = await actor(setup.userId);
    });
    afterEach(async () => {
      await db.close();
    });

    const view = async (key: string) =>
      (await listRoleViews(db.runner, siteId)).find((r) => r.key === key)!;
    const states = (cells: Record<string, { state: string }>) =>
      ROLE_RIGHTS.map((r) => cells[r.id]!.state);

    test("the built-in roles in their order, with their people and what they may do", async () => {
      await member("Eli", "editor");
      const all = await listRoleViews(db.runner, siteId);
      expect(all.map((r) => [r.key, r.system, r.people])).toEqual([
        ["administrator", true, 1],
        ["editor", true, 1],
        ["author", true, 0],
        ["contributor", true, 0],
        ["subscriber", true, 0],
        ["client", true, 0],
      ]);
      expect(states((await view("administrator")).cells)).toEqual(ROLE_RIGHTS.map(() => "yes"));
      expect(states((await view("subscriber")).cells)).toEqual(ROLE_RIGHTS.map(() => "no"));
      expect((await view("editor")).cells["manage"]!.state).toBe("no");
      expect((await view("author")).cells["publish_own"]!.state).toBe("yes");
      expect((await view("author")).cells["publish_any"]!.state).toBe("no");
    });

    test("a role of the site's own, limited to one kind of content, is made, changed and deleted", async () => {
      const made = await createRole(db.runner, anna, siteId, {
        name: "  Post   editor ",
        rights: ["write", "edit_any", "upload"],
        typeKey: "post",
      });
      if (!made.ok) throw new Error(made.message);
      const role = await view(made.key);
      expect(role).toMatchObject({ label: "Post editor", system: false, people: 0 });
      expect(role.cells["write"]).toEqual({ state: "yes", types: ["post"] });
      expect(role.cells["upload"]).toEqual({ state: "yes", types: [] });
      expect(role.cells["publish_any"]).toEqual({ state: "no", types: [] });
      // The rights are real: they hold for posts and for nothing else.
      const bo = await member("Bo", made.key);
      const can = await actor(bo);
      expect(can.can("content.edit_any", "post")).toBe(true);
      expect(can.can("content.edit_any", "page")).toBe(false);
      expect(can.can("content.edit_any")).toBe(false);
      expect(can.can("media.upload")).toBe(true);

      expect(
        await updateRole(db.runner, anna, siteId, made.key, {
          name: "Post editor",
          rights: ["write"],
        }),
      ).toMatchObject({ ok: true });
      expect((await actor(bo)).can("content.create", "page")).toBe(true);
      expect((await actor(bo)).can("media.upload")).toBe(false);

      expect(await deleteRole(db.runner, anna, siteId, made.key)).toMatchObject({
        ok: false,
        code: "conflict",
      });
      await changeMemberRole(db.runner, anna, siteId, bo, "author");
      expect(await deleteRole(db.runner, anna, siteId, made.key, [made.key])).toMatchObject({
        ok: false,
        code: "conflict",
      });
      expect(await deleteRole(db.runner, anna, siteId, made.key)).toEqual({ ok: true });
      expect((await listRoleViews(db.runner, siteId)).map((r) => r.key)).not.toContain(made.key);
      expect(
        (
          await db.run("select action from audit_log where target_type = 'role' order by action")
        ).map((r) => r["action"]),
      ).toEqual(["role.create", "role.delete", "role.update"]);
    });

    test("bad input is refused in plain words, and a built-in role stays as it is", async () => {
      const make = (input: object) => createRole(db.runner, anna, siteId, input);
      for (const [input, field] of [
        [{ name: " ", rights: [] }, "name"],
        [{ name: "x".repeat(61), rights: [] }, "name"],
        [{ name: "editor", rights: [] }, "name"],
        [{ name: "New", rights: "write" }, "rights"],
        [{ name: "New", rights: ["everything"] }, "rights"],
        [{ name: "New", rights: ["write"], typeKey: "recipe" }, "typeKey"],
      ] as const)
        expect(await make(input), JSON.stringify(input)).toMatchObject({ ok: false, field });
      for (const change of [
        updateRole(db.runner, anna, siteId, "editor", { name: "E", rights: [] }),
        deleteRole(db.runner, anna, siteId, "subscriber"),
      ])
        expect(await change).toMatchObject({ ok: false, code: "conflict" });
      expect(await deleteRole(db.runner, anna, siteId, "wizard")).toMatchObject({
        code: "not_found",
      });
    });

    test("nobody gives away, takes over or takes away a right they do not have", async () => {
      // Someone who manages users and nothing else.
      const made = await createRole(db.runner, anna, siteId, {
        name: "Helper",
        rights: ["manage"],
      });
      if (!made.ok) throw new Error(made.message);
      await db.run(
        "delete from role_capabilities where capability <> 'users.manage' and capability <> 'content.read_members' and role_id = (select id from roles where key = ?)",
        [made.key],
      );
      const hal = await member("Hal", made.key);
      const helper = await actor(hal);
      const eli = await member("Eli", "editor");
      expect(await mayHandleRole(db.runner, helper, siteId, "subscriber")).toBe(true);
      expect(await mayHandleRole(db.runner, helper, siteId, "editor")).toBe(false);
      for (const attempt of [
        createRole(db.runner, helper, siteId, { name: "Mine", rights: ["manage"] }),
        createRole(db.runner, helper, siteId, { name: "Mine", rights: ["write"] }),
        changeMemberRole(db.runner, helper, siteId, hal, "administrator"),
        changeMemberRole(db.runner, helper, siteId, eli, "subscriber"),
        removeMember(db.runner, helper, siteId, eli),
        createInvitation(db.runner, helper, siteId, {
          name: "New",
          email: "new@example.com",
          roleKey: "editor",
        }),
      ])
        expect(await attempt).toMatchObject({ ok: false, code: "forbidden" });
      // Within their own rights they may.
      expect(
        await createInvitation(db.runner, helper, siteId, {
          name: "Sue",
          email: "sue@example.com",
          roleKey: "subscriber",
        }),
      ).toMatchObject({ ok: true });
      // Someone who does not manage users makes no roles at all.
      expect(
        await createRole(db.runner, await actor(eli), siteId, { name: "Mine", rights: [] }),
      ).toMatchObject({ ok: false, code: "forbidden" });
    });
  });
}
