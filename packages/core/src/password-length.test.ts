// Settings > Security's shortest password, the list of administrators and the audit line, and Settings > Writing's
// accessibility switch, on SQLite and PostgreSQL.
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Actor } from "./content.js";
import { DEFAULT_ROLES } from "./roles.js";
import { listAdministrators, loadSecuritySettings, saveSecuritySettings } from "./security.js";
import { runSetup } from "./setup.js";
import { loadWritingSettings, saveWritingSettings } from "./site-settings.js";

const T = new Date(1_700_000_000_000);
const actorOf = (userId: string, role: string): Actor => {
  const caps = DEFAULT_ROLES.find((r) => r.key === role)!.capabilities;
  return { userId, can: (capability) => caps.includes(capability) };
};

for (const { kind, open, skip } of openers) {
  describe.skipIf(skip)(`${kind}: password length and administrators`, () => {
    let db: TestDb;
    let siteId = "";
    let anna: Actor;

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
    });
    afterEach(async () => db.close());

    const audit = async () =>
      (await db.run("select action from audit_log where action = 'security.changed'")).length;

    test("the shortest password is ten unless a longer choice is saved; other numbers are refused", async () => {
      expect((await loadSecuritySettings(db.runner, siteId)).passwordMinLength).toBe(10);
      for (const bad of [8, 11, 100, "14" as never])
        expect(
          (await saveSecuritySettings(db.runner, anna, siteId, { passwordMinLength: bad })).ok,
          String(bad),
        ).toBe(false);
      expect(
        (await saveSecuritySettings(db.runner, anna, siteId, { passwordMinLength: 14 })).ok,
      ).toBe(true);
      expect((await loadSecuritySettings(db.runner, siteId)).passwordMinLength).toBe(14);
    });

    test("a change is written in the audit log; saving the same again is not", async () => {
      await saveSecuritySettings(db.runner, anna, siteId, { passwordMinLength: 12 });
      expect(await audit()).toBe(1);
      await saveSecuritySettings(db.runner, anna, siteId, { passwordMinLength: 12 });
      expect(await audit()).toBe(1);
    });

    test("the administrators are listed with how they sign in", async () => {
      expect(await listAdministrators(db.runner, siteId)).toEqual([
        { userId: anna.userId, name: "Anna", twoFactor: false, passkeys: 0 },
      ]);
    });

    test("the accessibility check while writing is on until it is switched off", async () => {
      expect((await loadWritingSettings(db.runner, siteId)).checkAccessibility).toBe(true);
      expect(
        (await saveWritingSettings(db.runner, anna, siteId, { checkAccessibility: "no" })).ok,
      ).toBe(false);
      await saveWritingSettings(db.runner, anna, siteId, { checkAccessibility: false });
      expect((await loadWritingSettings(db.runner, siteId)).checkAccessibility).toBe(false);
    });
  });
}
