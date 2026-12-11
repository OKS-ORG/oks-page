// /api/admin/media: GET lists the library (with `summary=1`, its counts and folders too). POST uploads one file
// (multipart form, field "file", and "folder" to put it in one), or, with JSON, works on folders: `{folder: {id?, name}}`
// makes or renames one, `{deleteFolder: id}` removes one and keeps its files, `{move: {ids, folderId}}` moves files.
// Needs a signed-in member.
import {
  createFolder,
  deleteFolder,
  listMedia,
  MEDIA_SORTS,
  type MediaSort,
  mediaSummary,
  moveMedia,
  renameFolder,
  uploadMedia,
  type Actor,
  type ListOptions,
  type MediaErrorCode,
} from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";
import { kickMediaJobs, mediaContext, mediaContextFor } from "./uploads";

export const MEDIA_STATUS: Record<MediaErrorCode, number> = {
  invalid: 400,
  forbidden: 403,
  not_found: 404,
  in_use: 409,
};

const KINDS = new Set(["image", "pdf", "video", "audio", "other"]);

export async function GET(request: Request) {
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const q = new URL(request.url).searchParams;
  const options: ListOptions = {};
  const search = q.get("search");
  if (search) options.search = search;
  const kind = q.get("kind");
  if (kind && KINDS.has(kind)) options.kind = kind as NonNullable<ListOptions["kind"]>;
  if (q.get("unused") === "1") options.unused = true;
  if (q.get("nodesc") === "1") options.noDescription = true;
  const sort = q.get("sort");
  if ((MEDIA_SORTS as readonly string[]).includes(sort ?? "")) options.sort = sort as MediaSort;
  if (q.get("uses") === "1") options.withUses = true;
  const folderId = q.get("folder");
  if (folderId) options.folderId = folderId;
  if (q.has("limit")) options.limit = Number(q.get("limit")) || 60;
  if (q.has("offset")) options.offset = Number(q.get("offset")) || 0;
  const actor = await actorOf(member);
  const result = await listMedia(getRunner(), mediaContext(), actor, member.siteId, options);
  if (!result.ok) return reply(result, MEDIA_STATUS[result.code]);
  if (q.get("summary") !== "1")
    return NextResponse.json({ items: result.items, total: result.total });
  const counted = await mediaSummary(getRunner(), actor, member.siteId);
  if (!counted.ok) return reply(counted, MEDIA_STATUS[counted.code]);
  return NextResponse.json({ items: result.items, total: result.total, summary: counted.summary });
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};

/** The work on folders that a JSON request asks for. */
async function folders(request: Request, actor: Actor, siteId: string) {
  let input: Record<string, unknown>;
  try {
    input = record(await request.json());
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  const runner = getRunner();
  if (input["folder"] !== undefined) {
    const { id, name } = record(input["folder"]);
    if (typeof id === "string" && id) {
      const renamed = await renameFolder(runner, actor, siteId, id, name);
      if (!renamed.ok) return reply(renamed, MEDIA_STATUS[renamed.code]);
      return NextResponse.json({ ok: true, id });
    }
    const made = await createFolder(runner, actor, siteId, name);
    if (!made.ok) return reply(made, MEDIA_STATUS[made.code]);
    return NextResponse.json({ ok: true, id: made.id }, { status: 201 });
  }
  if (typeof input["deleteFolder"] === "string") {
    const gone = await deleteFolder(runner, actor, siteId, input["deleteFolder"]);
    if (!gone.ok) return reply(gone, MEDIA_STATUS[gone.code]);
    return NextResponse.json({ ok: true });
  }
  if (input["move"] !== undefined) {
    const { ids, folderId } = record(input["move"]);
    if (
      !Array.isArray(ids) ||
      !ids.every((i) => typeof i === "string") ||
      (folderId !== null && typeof folderId !== "string")
    )
      return reply({ code: "invalid", message: "The request was not understood." }, 400);
    const moved = await moveMedia(
      runner,
      actor,
      siteId,
      ids as string[],
      folderId as string | null,
    );
    if (!moved.ok) return reply(moved, MEDIA_STATUS[moved.code]);
    return NextResponse.json({ ok: true, moved: moved.moved });
  }
  return reply({ code: "invalid", message: "The request was not understood." }, 400);
}

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  if (request.headers.get("content-type")?.startsWith("application/json"))
    return folders(request, await actorOf(member), member.siteId);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return reply({ code: "invalid", message: "The upload was not understood." }, 400);
  }
  const file = form.get("file");
  if (!(file instanceof File))
    return reply({ code: "invalid", message: "Choose a file to upload." }, 400);
  const folder = form.get("folder");
  const result = await uploadMedia(
    getRunner(),
    await mediaContextFor(member.siteId),
    await actorOf(member),
    member.siteId,
    {
      fileName: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
      folderId: typeof folder === "string" && folder ? folder : null,
    },
  );
  if (!result.ok) return reply(result, MEDIA_STATUS[result.code]);
  if (result.status === "processing") kickMediaJobs();
  return NextResponse.json(
    { id: result.id, status: result.status, url: result.url, fileName: result.fileName },
    { status: 201 },
  );
}
