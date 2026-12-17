// How an entry shows itself in lists and at the top of its own page: the featured picture and the excerpt (spec 03,
// "Settings panel"). Both are kept in the entry's `meta` (`picture`, a file of the library; `excerpt`, plain words). The
// picture is also noted in `entry_media`, so the library knows it is in use. They save by themselves, so choosing a
// picture does not make a new copy of the text.
import type { SqlRunner } from "@oks-page/db";
import { loadForEdit, type Actor } from "./content.js";

export const EXCERPT_MAX = 300;
/** The name of the picture's place in `entry_media`. */
export const PICTURE_FIELD = "featured";

export interface EntryCard {
  /** The id of the picture in the library, or "". */
  picture: string;
  /** The writer's own summary, or "" (lists then show the first words). */
  excerpt: string;
}

export type EntryCardResult<T> =
  | ({ ok: true } & T)
  | {
      ok: false;
      code: "forbidden" | "not_found" | "invalid";
      message: string;
      field?: "picture" | "excerpt";
    };

function asObject(raw: unknown): Record<string, unknown> {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** The card of an entry as kept in its `meta`; anything not understood reads as empty. */
export function readEntryCard(meta: unknown): EntryCard {
  const m = asObject(meta);
  const picture = m["picture"];
  const excerpt = m["excerpt"];
  return {
    picture: typeof picture === "string" && /^[0-9A-Za-z]{26}$/.test(picture) ? picture : "",
    excerpt:
      typeof excerpt === "string" ? Array.from(excerpt.trim()).slice(0, EXCERPT_MAX).join("") : "",
  };
}

const refused = (loaded: { code: string; message: string }) =>
  ({
    ok: false,
    code: loaded.code === "forbidden" ? "forbidden" : "not_found",
    message: loaded.message,
  }) as const;

export async function loadEntryCard(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  id: string,
): Promise<EntryCardResult<{ card: EntryCard }>> {
  const loaded = await loadForEdit(runner, actor, siteId, id);
  if (!loaded.ok) return refused(loaded);
  const rows = await runner.all(`select "meta" from "entries" where "id" = ? and "site_id" = ?`, [
    id,
    siteId,
  ]);
  return { ok: true, card: readEntryCard(rows[0]?.["meta"]) };
}

/**
 * Saves the picture, the excerpt or both; what is not given stays. Only people who may edit the entry. The picture must
 * be a picture of this site's library that is ready.
 */
export async function setEntryCard(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  id: string,
  /** `pictureJustAdded`: the picture was copied into the library a moment ago and may still be making its sizes. */
  input: { picture?: unknown; excerpt?: unknown; pictureJustAdded?: boolean },
  now: () => number = Date.now,
): Promise<EntryCardResult<{ card: EntryCard; slug: string }>> {
  const loaded = await loadForEdit(runner, actor, siteId, id);
  if (!loaded.ok) return refused(loaded);
  const rows = await runner.all(
    `select "meta", "slug" from "entries" where "id" = ? and "site_id" = ?`,
    [id, siteId],
  );
  const meta = asObject(rows[0]?.["meta"]);
  const card = readEntryCard(meta);
  if (input.excerpt !== undefined) {
    if (typeof input.excerpt !== "string")
      return {
        ok: false,
        code: "invalid",
        message: "The excerpt was not understood.",
        field: "excerpt",
      };
    const words = input.excerpt.replace(/\s+/g, " ").trim();
    if (Array.from(words).length > EXCERPT_MAX)
      return {
        ok: false,
        code: "invalid",
        message: `The excerpt can be at most ${EXCERPT_MAX} characters.`,
        field: "excerpt",
      };
    card.excerpt = words;
  }
  if (input.picture !== undefined) {
    const picture = input.picture;
    const bad = {
      ok: false,
      code: "invalid",
      message: "Choose a picture from the library.",
      field: "picture",
    } as const;
    if (typeof picture !== "string") return bad;
    if (picture !== "") {
      const found = await runner.all(
        `select 1 as "found" from "media"
          where "site_id" = ? and "id" = ? and "status" in (${input.pictureJustAdded === true ? "'ready', 'processing'" : "'ready'"}) and "mime_type" like 'image/%'`,
        [siteId, picture],
      );
      if (found.length === 0) return bad;
    }
    card.picture = picture;
  }
  const next: Record<string, unknown> = { ...meta };
  if (card.picture) next["picture"] = card.picture;
  else delete next["picture"];
  if (card.excerpt) next["excerpt"] = card.excerpt;
  else delete next["excerpt"];
  await runner.transaction(async (tx) => {
    await tx.all(
      `update "entries" set "meta" = ?, "updated_at" = ? where "id" = ? and "site_id" = ?`,
      [JSON.stringify(next), new Date(now()), id, siteId],
    );
    await tx.all(`delete from "entry_media" where "entry_id" = ? and "field" = ?`, [
      id,
      PICTURE_FIELD,
    ]);
    if (card.picture)
      await tx.all(`insert into "entry_media" ("entry_id", "media_id", "field") values (?, ?, ?)`, [
        id,
        card.picture,
        PICTURE_FIELD,
      ]);
  });
  return { ok: true, card, slug: String(rows[0]?.["slug"] ?? "") };
}
