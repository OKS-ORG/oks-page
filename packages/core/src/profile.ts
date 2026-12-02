// A person's own profile (the profile page of the admin): the name readers see, a photo from the library, a website, a short
// bio and a time zone of their own. The name and the photo live on the person (`users.name`, `users.image`); the rest is kept
// per person on the site, in the settings table under `profile:<user id>`. Anyone signed in may change their own; nobody can
// change another person's. The email address is not changed here: it is confirmed by a link (Your account > Sign-in).
import type { SqlRunner } from "@oks-page/db";
import { timeZoneNames } from "./timezone.js";
import { listMembers } from "./users.js";

const keyOf = (userId: string) => `profile:${userId}`;

export const PROFILE_LIMITS = { name: 80, website: 200, bio: 300 } as const;

export interface Profile {
  name: string;
  email: string;
  emailVerified: boolean;
  /** The id of the picture in the library, or "". */
  photo: string;
  website: string;
  bio: string;
  /** A time zone name of their own, or "" to follow the site. */
  timeZone: string;
  roleLabel: string;
  joinedAt: number | null;
  lastSignedInAt: number | null;
  /** The pages, posts and other entries they wrote that are not in the trash. */
  entries: number;
}

type Fail = { ok: false; code: "invalid"; message: string; field?: string };

const asText = (v: unknown): string => (typeof v === "string" ? v : "");

/** What is kept in the settings row, read without trusting it. */
function readKept(value: unknown): { website: string; bio: string; timeZone: string } {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  const o = (raw !== null && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { website: asText(o["website"]), bio: asText(o["bio"]), timeZone: asText(o["timeZone"]) };
}

export async function loadProfile(
  runner: SqlRunner,
  siteId: string,
  userId: string,
): Promise<Profile | null> {
  const users = await runner.all(
    `select "name", "email", "email_verified", "image" from "users" where "id" = ?`,
    [userId],
  );
  const user = users[0];
  if (!user) return null;
  const kept = await runner.all(
    `select "value" from "settings" where "site_id" = ? and "key" = ?`,
    [siteId, keyOf(userId)],
  );
  const member = (await listMembers(runner, siteId)).find((m) => m.userId === userId);
  return {
    name: String(user["name"]),
    email: String(user["email"]),
    emailVerified: user["email_verified"] === true || Number(user["email_verified"]) === 1,
    photo: asText(user["image"]),
    ...readKept(kept[0]?.["value"]),
    roleLabel: member?.roleLabel ?? "",
    joinedAt: member?.joinedAt ?? null,
    lastSignedInAt: member?.lastSignedInAt ?? null,
    entries: member?.entries ?? 0,
  };
}

/** An address a reader can follow: http or https, with a host. */
function websiteOk(text: string): boolean {
  try {
    const url = new URL(text);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".");
  } catch {
    return false;
  }
}

/**
 * Saves what a person changed, keeping the rest. Only the fields given change; a field that is not understood, or a value that
 * does not fit, is refused in plain words and nothing is saved.
 */
export async function saveProfile(
  runner: SqlRunner,
  siteId: string,
  userId: string,
  input: unknown,
): Promise<{ ok: true; profile: Profile } | Fail> {
  if (input === null || typeof input !== "object" || Array.isArray(input))
    return { ok: false, code: "invalid", message: "The request was not understood." };
  const given = input as Record<string, unknown>;
  const unknown = Object.keys(given).find(
    (k) => !["name", "photo", "website", "bio", "timeZone"].includes(k),
  );
  const bad = (field: string, message: string): Fail => ({
    ok: false,
    code: "invalid",
    message,
    field,
  });
  if (unknown) return bad(unknown, "This is not a profile setting.");
  const now = await loadProfile(runner, siteId, userId);
  if (!now) return bad("name", "This person does not exist.");

  let name = now.name;
  if ("name" in given) {
    if (typeof given["name"] !== "string") return bad("name", "The name must be text.");
    name = given["name"].trim();
    if (name === "") return bad("name", "Write the name readers should see.");
    if (name.length > PROFILE_LIMITS.name)
      return bad("name", `The name may have at most ${PROFILE_LIMITS.name} characters.`);
  }
  let photo = now.photo;
  if ("photo" in given) {
    if (typeof given["photo"] !== "string") return bad("photo", "The photo must be a file id.");
    photo = given["photo"];
    if (photo !== "") {
      const found = await runner.all(
        `select "mime_type" from "media" where "id" = ? and "site_id" = ?`,
        [photo, siteId],
      );
      if (!found[0]) return bad("photo", "That picture is not in the library.");
      if (!String(found[0]["mime_type"]).startsWith("image/"))
        return bad("photo", "The photo must be a picture.");
    }
  }
  let website = now.website;
  if ("website" in given) {
    if (typeof given["website"] !== "string") return bad("website", "The website must be text.");
    website = given["website"].trim();
    if (website.length > PROFILE_LIMITS.website)
      return bad("website", `The address may have at most ${PROFILE_LIMITS.website} characters.`);
    if (website !== "" && !websiteOk(website))
      return bad("website", "The website must be an address starting with https:// or http://.");
  }
  let bio = now.bio;
  if ("bio" in given) {
    if (typeof given["bio"] !== "string") return bad("bio", "The bio must be text.");
    bio = given["bio"].trim();
    if (bio.length > PROFILE_LIMITS.bio)
      return bad("bio", `The bio may have at most ${PROFILE_LIMITS.bio} characters.`);
  }
  let timeZone = now.timeZone;
  if ("timeZone" in given) {
    if (typeof given["timeZone"] !== "string") return bad("timeZone", "Choose a time zone.");
    timeZone = given["timeZone"];
    if (timeZone !== "" && !timeZoneNames().includes(timeZone))
      return bad("timeZone", "That is not a time zone.");
  }

  const at = new Date();
  await runner.all(`update "users" set "name" = ?, "image" = ?, "updated_at" = ? where "id" = ?`, [
    name,
    photo === "" ? null : photo,
    at,
    userId,
  ]);
  await runner.all(
    `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, 1, ?)
     on conflict ("site_id", "key") do update set "value" = excluded."value", "revision" = "settings"."revision" + 1, "updated_at" = excluded."updated_at"`,
    [siteId, keyOf(userId), JSON.stringify({ website, bio, timeZone }), at],
  );
  return { ok: true, profile: { ...now, name, photo, website, bio, timeZone } };
}
