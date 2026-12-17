// First-run setup (installation guide, "First run: the setup wizard"; spec 02, section 3, rule 2): makes the site, its
// five default roles, the first account as Administrator, and the first settings. It runs once: after an Administrator
// exists it refuses, so the wizard cannot be opened again.
import { newId, type SqlRunner } from "@oks-page/db";
import { DEFAULT_ROLES } from "./roles.js";
import type { Actor } from "./content.js";
import { LANGUAGE_SETTINGS_KEY, readSiteLanguage } from "./reading-settings.js";
import { BUILT_IN_TYPES, starterBody, starterEntriesFor } from "./starter.js";
import { DEFAULT_READING, READING_SETTINGS_KEY } from "./reading-settings.js";
import { settingText } from "./theme-starter.js";
import { ensureDefaultTaxonomies } from "./taxonomies.js";
import { isValidTimeZone } from "./timezone.js";

export const SITE_PURPOSES = ["blog", "business", "portfolio", "other"] as const;
export type SitePurpose = (typeof SITE_PURPOSES)[number];

export interface SetupInput {
  siteName: string;
  tagline?: string;
  purpose?: SitePurpose;
  /** Make the sample pages (Home, About, Contact) and a first post. Default: no. */
  starterContent?: boolean;
  /** The site's time zone ("Asia/Kolkata"); the wizard sends the browser's. A name that is not a real zone is left out. */
  timeZone?: string;
  /** The language of the site's content ("en", "hi-IN"); a tag that is not valid is left out, and the site stays in English. */
  language?: string;
  admin: { name: string; email: string; password: string };
}

export interface SetupResult {
  siteId: string;
  userId: string;
}

/** Makes the account (with Better Auth in the real site) and returns its id. It throws a plain message when it refuses. */
export type CreateAccount = (account: {
  name: string;
  email: string;
  password: string;
}) => Promise<{ userId: string }>;

export type SetupErrorCode = "invalid" | "already_set_up" | "account";

export class SetupError extends Error {
  constructor(
    readonly code: SetupErrorCode,
    message: string,
    /** For `invalid`: the form field to show the message at. */
    readonly field?: string,
  ) {
    super(message);
    this.name = "SetupError";
  }
}

const MIN_PASSWORD = 10;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** True once an Administrator exists. Then the wizard is closed. */
export async function isSetupDone(runner: SqlRunner): Promise<boolean> {
  const rows = await runner.all(
    `select 1 as found from "site_members" m join "roles" r on r."id" = m."role_id" where r."key" = ? limit 1`,
    ["administrator"],
  );
  return rows.length > 0;
}

function check(input: SetupInput): void {
  const fail = (field: string, message: string): never => {
    throw new SetupError("invalid", message, field);
  };
  if (!input.siteName?.trim()) fail("siteName", "Enter a name for the site.");
  if (input.siteName.length > 200) fail("siteName", "The site name can be at most 200 characters.");
  if ((input.tagline ?? "").length > 300)
    fail("tagline", "The tagline can be at most 300 characters.");
  if (input.purpose !== undefined && !SITE_PURPOSES.includes(input.purpose))
    fail("purpose", "Choose what the site is for.");
  if (!input.admin?.name?.trim()) fail("name", "Enter your name.");
  if (!EMAIL.test(input.admin.email ?? "")) fail("email", "Enter a valid email address.");
  if ((input.admin.password ?? "").length < MIN_PASSWORD)
    fail("password", `The password needs at least ${MIN_PASSWORD} characters.`);
}

export async function runSetup(
  runner: SqlRunner,
  createAccount: CreateAccount,
  input: SetupInput,
  now: () => number = Date.now,
): Promise<SetupResult> {
  check(input);
  if (await isSetupDone(runner))
    throw new SetupError("already_set_up", "This site is already set up.");

  // The account is made first, so a refused password or an email that is taken leaves no half-made site behind.
  let userId: string;
  try {
    userId = (await createAccount(input.admin)).userId;
  } catch (error) {
    throw new SetupError(
      "account",
      error instanceof Error ? error.message : "The account could not be created.",
    );
  }

  try {
    return await runner.transaction(async (tx) => {
      // Two people opening the wizard at the same moment: the second waits here, then finds the first one's site.
      if (tx.dialect === "postgres")
        await tx.exec(`lock table "sites" in share row exclusive mode`);
      if (await isSetupDone(tx))
        throw new SetupError("already_set_up", "This site is already set up.");
      const at = new Date(now());
      const siteId = newId();
      await tx.all(
        `insert into "sites" ("id", "name", "created_at", "updated_at") values (?, ?, ?, ?)`,
        [siteId, input.siteName.trim(), at, at],
      );
      let administratorRole = "";
      for (const role of DEFAULT_ROLES) {
        const roleId = newId();
        if (role.key === "administrator") administratorRole = roleId;
        await tx.all(
          `insert into "roles" ("id", "site_id", "key", "label", "is_system", "created_at") values (?, ?, ?, ?, ?, ?)`,
          [roleId, siteId, role.key, role.label, true, at],
        );
        for (const capability of role.capabilities)
          await tx.all(
            `insert into "role_capabilities" ("id", "role_id", "capability", "scope_type_key") values (?, ?, ?, ?)`,
            [newId(), roleId, capability, ""],
          );
      }
      await tx.all(
        `insert into "site_members" ("site_id", "user_id", "role_id", "created_at") values (?, ?, ?, ?)`,
        [siteId, userId, administratorRole, at],
      );
      // The two built-in content types, so Pages and Posts exist from the first minute.
      for (const type of BUILT_IN_TYPES)
        await tx.all(
          `insert into "content_types" ("id", "site_id", "key", "label", "url_rule", "has_body", "hierarchical", "options", "created_at", "updated_at") values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            siteId,
            type.key,
            type.label,
            type.urlRule,
            true,
            type.hierarchical,
            "{}",
            at,
            at,
          ],
        );
      if (input.starterContent)
        await insertStarter(tx, siteId, userId, at, input.purpose ?? "business");
      const settings: [string, unknown][] = [
        ["title", input.siteName.trim()],
        ["tagline", (input.tagline ?? "").trim()],
        ["purpose", input.purpose ?? "blog"],
        // The samples follow what the site is for when setup was told (step 346); a site made without the question
        // (the API, the installer) keeps the full set. A blog's home page lists its newest posts.
        ...(input.purpose !== undefined
          ? ([["samples", input.purpose]] as [string, unknown][])
          : []),
        ...(input.purpose === "blog"
          ? ([[READING_SETTINGS_KEY, { ...DEFAULT_READING, homeShows: "posts" }]] as [
              string,
              unknown,
            ][])
          : []),
        ...(input.timeZone && isValidTimeZone(input.timeZone)
          ? ([["timezone", input.timeZone]] as [string, unknown][])
          : []),
        ...(typeof input.language === "string" &&
        readSiteLanguage({ tag: input.language }).tag === input.language
          ? ([[LANGUAGE_SETTINGS_KEY, { tag: input.language, direction: "auto" }]] as [
              string,
              unknown,
            ][])
          : []),
      ];
      for (const [key, value] of settings)
        await tx.all(
          `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, ?, ?)`,
          [siteId, key, JSON.stringify(value), 1, at],
        );
      await ensureDefaultTaxonomies(tx, siteId);
      return { siteId, userId };
    });
  } catch (error) {
    // Nothing of the site was saved. The account is removed too, so the person can try again with the same email.
    await runner.all(`delete from "users" where "id" = ?`, [userId]);
    throw error;
  }
}

/** The sample pages and a first post for what the site is for, published, written by the given person. */
async function insertStarter(
  tx: SqlRunner,
  siteId: string,
  userId: string,
  at: Date,
  purpose: string,
): Promise<number> {
  const entries = starterEntriesFor(purpose);
  for (const entry of entries) {
    const text = starterBody(entry);
    await tx.all(
      `insert into "entries" ("id", "site_id", "type_key", "status", "title", "slug", "author_id", "fields", "body", "plain_text", "html", "seo", "meta", "published_at", "created_at", "updated_at") values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId(),
        siteId,
        entry.type,
        "published",
        entry.title,
        entry.slug,
        userId,
        "{}",
        text.body,
        text.plainText,
        text.html,
        "{}",
        "{}",
        at,
        at,
        at,
      ],
    );
  }
  return entries.length;
}

export type StarterResult =
  { ok: true; added: number } | { ok: false; code: "forbidden" | "has_content"; message: string };

/**
 * The setup wizard's starter content step (Batch 9, step 4): it comes after the site is made, so the sample pages are
 * added here. Only people who manage the settings, and only while the site has no pages or posts yet, so it never
 * mixes samples into real content or adds them twice.
 */
export async function addStarterContent(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  userId: string,
  now: () => number = Date.now,
): Promise<StarterResult> {
  if (!actor.can("settings.manage"))
    return { ok: false, code: "forbidden", message: "You may not add pages to this site." };
  return runner.transaction(async (tx) => {
    const [row] = (await tx.all(
      `select count(*) as "n" from "entries" where "site_id" = ? and "type_key" in ('page', 'post')`,
      [siteId],
    )) as { n: number | string }[];
    if (Number(row?.n ?? 0) > 0)
      return {
        ok: false as const,
        code: "has_content" as const,
        message: "Your site already has pages or posts, so no samples were added.",
      };
    const [purposeRow] = (await tx.all(
      `select "value" from "settings" where "site_id" = ? and "key" = 'samples'`,
      [siteId],
    )) as { value: unknown }[];
    // Samples that cannot be read: the full set.
    const purpose = settingText(purposeRow?.value) ?? "business";
    const added = await insertStarter(tx, siteId, userId, new Date(now()), purpose);
    return { ok: true as const, added };
  });
}
