// The folders of the media library and the library's counts (spec 09 section 9; the Media boards). Folders are flat: a
// file is in one folder or in none. Deleting a folder never deletes a file.
import { newId, type SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";
import type { MediaResult } from "./media.js";

export const FOLDER_NAME_LIMIT = 60;

export interface MediaFolder {
  id: string;
  name: string;
  files: number;
}

/** What the library holds, as far as this person may see it. */
export interface MediaSummary {
  files: number;
  /** The room the files and their smaller sizes take. */
  bytes: number;
  images: number;
  videos: number;
  audio: number;
  documents: number;
  /** Pictures that say nothing to someone who cannot see them. */
  noDescription: number;
  folders: MediaFolder[];
}

const fail = (code: "forbidden" | "not_found" | "invalid", message: string) =>
  ({ ok: false, code, message }) as const;

const canSee = (actor: Actor) =>
  actor.can("media.upload") || actor.can("media.edit_own") || actor.can("media.edit_any");

export async function mediaSummary(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
): Promise<MediaResult<{ summary: MediaSummary }>> {
  if (!canSee(actor)) return fail("forbidden", "You may not see the media library.");
  const own = actor.can("media.edit_any") ? "" : ` and m."uploaded_by" = ?`;
  const params = own ? [siteId, actor.userId] : [siteId];
  const totals = (
    await runner.all(
      `select count(*) as "files", coalesce(sum(m."size_bytes"), 0) as "bytes",
       coalesce(sum(case when m."mime_type" like 'image/%' then 1 else 0 end), 0) as "images",
       coalesce(sum(case when m."mime_type" like 'video/%' then 1 else 0 end), 0) as "videos",
       coalesce(sum(case when m."mime_type" like 'audio/%' then 1 else 0 end), 0) as "audio",
       coalesce(sum(case when m."mime_type" = 'application/pdf' then 1 else 0 end), 0) as "documents",
       coalesce(sum(case when m."mime_type" like 'image/%' and trim(m."alt") = '' then 1 else 0 end), 0) as "nodesc"
       from "media" m where m."site_id" = ?${own}`,
      params,
    )
  )[0]!;
  const sizes = (
    await runner.all(
      `select coalesce(sum(v."size_bytes"), 0) as "bytes" from "media_variants" v
       join "media" m on m."id" = v."media_id" where m."site_id" = ?${own}`,
      params,
    )
  )[0]!;
  const folders = await runner.all(
    `select f."id", f."name", count(m."id") as "files" from "media_folders" f
     left join "media" m on m."folder_id" = f."id"${own}
     where f."site_id" = ? group by f."id", f."name"`,
    own ? [actor.userId, siteId] : [siteId],
  );
  return {
    ok: true,
    summary: {
      files: Number(totals["files"]),
      bytes: Number(totals["bytes"]) + Number(sizes["bytes"]),
      images: Number(totals["images"]),
      videos: Number(totals["videos"]),
      audio: Number(totals["audio"]),
      documents: Number(totals["documents"]),
      noDescription: Number(totals["nodesc"]),
      folders: folders
        .map((f) => ({ id: String(f["id"]), name: String(f["name"]), files: Number(f["files"]) }))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    },
  };
}

/** A name that is not empty, not too long and not taken by another folder of the site (whatever its capitals). */
async function checkName(
  runner: SqlRunner,
  siteId: string,
  given: unknown,
  except?: string,
): Promise<{ ok: true; name: string } | ReturnType<typeof fail>> {
  const name = typeof given === "string" ? given.replace(/\s+/g, " ").trim() : "";
  if (!name) return fail("invalid", "Give the folder a name.");
  if (name.length > FOLDER_NAME_LIMIT)
    return fail("invalid", `A folder name can be at most ${FOLDER_NAME_LIMIT} characters.`);
  // Compared here and not in the database: SQLite does not lower capitals outside English.
  const rows = await runner.all(`select "id", "name" from "media_folders" where "site_id" = ?`, [
    siteId,
  ]);
  const taken = rows.some(
    (r) => String(r["id"]) !== except && String(r["name"]).toLowerCase() === name.toLowerCase(),
  );
  if (taken) return fail("invalid", "There is already a folder with that name.");
  return { ok: true, name };
}

const folderExists = async (runner: SqlRunner, siteId: string, id: string): Promise<boolean> =>
  (
    await runner.all(`select 1 as found from "media_folders" where "id" = ? and "site_id" = ?`, [
      id,
      siteId,
    ])
  ).length > 0;

export async function createFolder(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  name: unknown,
): Promise<MediaResult<{ id: string }>> {
  if (!actor.can("media.upload")) return fail("forbidden", "You may not make folders.");
  const checked = await checkName(runner, siteId, name);
  if (!checked.ok) return checked;
  const id = newId();
  await runner.all(`insert into "media_folders" ("id", "site_id", "name") values (?, ?, ?)`, [
    id,
    siteId,
    checked.name,
  ]);
  return { ok: true, id };
}

export async function renameFolder(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  id: string,
  name: unknown,
): Promise<MediaResult<object>> {
  if (!actor.can("media.edit_any")) return fail("forbidden", "You may not change folders.");
  if (!(await folderExists(runner, siteId, id)))
    return fail("not_found", "That folder does not exist.");
  const checked = await checkName(runner, siteId, name, id);
  if (!checked.ok) return checked;
  await runner.all(`update "media_folders" set "name" = ? where "id" = ?`, [checked.name, id]);
  return { ok: true };
}

/** Removes the folder; its files stay in the library, in no folder. */
export async function deleteFolder(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  id: string,
): Promise<MediaResult<object>> {
  if (!actor.can("media.edit_any")) return fail("forbidden", "You may not delete folders.");
  if (!(await folderExists(runner, siteId, id)))
    return fail("not_found", "That folder does not exist.");
  await runner.transaction(async (tx) => {
    await tx.all(`update "media" set "folder_id" = null where "folder_id" = ?`, [id]);
    await tx.all(`delete from "media_folders" where "id" = ?`, [id]);
  });
  return { ok: true };
}

export const MOVE_LIMIT = 200;

/** Puts files into a folder, or takes them out of theirs (`null`). All of them move, or none does. */
export async function moveMedia(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  ids: string[],
  folderId: string | null,
): Promise<MediaResult<{ moved: number }>> {
  if (ids.length === 0) return fail("invalid", "Choose at least one file.");
  if (ids.length > MOVE_LIMIT)
    return fail("invalid", `At most ${MOVE_LIMIT} files can be moved at a time.`);
  if (folderId !== null && !(await folderExists(runner, siteId, folderId)))
    return fail("invalid", "That folder does not exist.");
  const marks = ids.map(() => "?").join(", ");
  const rows = await runner.all(
    `select "id", "uploaded_by" from "media" where "site_id" = ? and "id" in (${marks})`,
    [siteId, ...ids],
  );
  const any = actor.can("media.edit_any");
  const seen = rows.filter((r) => any || String(r["uploaded_by"]) === actor.userId);
  if (seen.length !== new Set(ids).size) return fail("not_found", "That file does not exist.");
  if (!any && !actor.can("media.edit_own"))
    return fail("forbidden", "You may not move these files.");
  await runner.all(
    `update "media" set "folder_id" = ? where "site_id" = ? and "id" in (${marks})`,
    [folderId, siteId, ...ids],
  );
  return { ok: true, moved: seen.length };
}
