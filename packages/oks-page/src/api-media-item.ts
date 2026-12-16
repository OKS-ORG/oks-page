// /api/admin/media/[id]: GET one file with the pages that use it, PATCH its descriptions, POST a new file in its place, DELETE it.
import {
  cropMedia,
  deleteMedia,
  getMedia,
  replaceMedia,
  updateMedia,
  type MediaPatch,
} from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { MEDIA_STATUS } from "./api-media";
import { getRunner } from "./db";
import { refreshEntry } from "./refresh-cache";
import { kickMediaJobs, mediaContext, mediaContextFor } from "./uploads";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const { id } = await context.params;
  const result = await getMedia(
    getRunner(),
    mediaContext(),
    await actorOf(member),
    member.siteId,
    id,
  );
  if (!result.ok) return reply(result, MEDIA_STATUS[result.code]);
  return NextResponse.json({ item: result.item, usedIn: result.usedIn, canEdit: result.canEdit });
}

const FIELDS = ["alt", "caption", "title", "description"] as const;

export async function PATCH(request: Request, context: Context) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const { id } = await context.params;
  let input: Record<string, unknown>;
  try {
    input = (await request.json()) as Record<string, unknown>;
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  const patch: MediaPatch = {};
  for (const key of FIELDS) if (key in input) patch[key] = input[key] as string;
  if ("focalX" in input) patch.focalX = input["focalX"] as number | null;
  if ("focalY" in input) patch.focalY = input["focalY"] as number | null;
  const result = await updateMedia(getRunner(), await actorOf(member), member.siteId, id, patch);
  if (!result.ok) return reply(result, MEDIA_STATUS[result.code]);
  // Pages that use the file may show its description: their cached copies are refreshed.
  for (const entryId of result.usedIn) {
    const row = (
      await getRunner().all(`select "slug" from "entries" where "id" = ?`, [entryId])
    )[0];
    if (row) refreshEntry(entryId, String(row["slug"]));
  }
  return NextResponse.json({ ok: true });
}

/** POST with a multipart form (field "file") puts a new file in place of this one; the address stays the same. */
export async function POST(request: Request, context: Context) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const { id } = await context.params;
  // JSON with "crop" makes a cropped copy (step 335); the original stays.
  if (request.headers.get("content-type")?.startsWith("application/json")) {
    let body: { crop?: { x: number; y: number; width: number; height: number } };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return reply({ code: "invalid", message: "The request was not understood." }, 400);
    }
    if (!body?.crop || typeof body.crop !== "object")
      return reply({ code: "invalid", message: "Choose the part of the picture to keep." }, 400);
    const made = await cropMedia(
      getRunner(),
      await mediaContextFor(member.siteId),
      await actorOf(member),
      member.siteId,
      id,
      body.crop,
    );
    if (!made.ok) return reply(made, MEDIA_STATUS[made.code]);
    if (made.status === "processing") kickMediaJobs();
    return NextResponse.json(
      { id: made.id, status: made.status, url: made.url, fileName: made.fileName },
      { status: 201 },
    );
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return reply({ code: "invalid", message: "The upload was not understood." }, 400);
  }
  const file = form.get("file");
  if (!(file instanceof File))
    return reply({ code: "invalid", message: "Choose a file to upload." }, 400);
  const result = await replaceMedia(
    getRunner(),
    await mediaContextFor(member.siteId),
    await actorOf(member),
    member.siteId,
    id,
    { fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
  );
  if (!result.ok) return reply(result, MEDIA_STATUS[result.code]);
  if (result.status === "processing") kickMediaJobs();
  // Pages that use the file show the new picture at once.
  for (const entryId of result.usedIn) {
    const row = (
      await getRunner().all(`select "slug" from "entries" where "id" = ?`, [entryId])
    )[0];
    if (row) refreshEntry(entryId, String(row["slug"]));
  }
  return NextResponse.json({ ok: true, status: result.status });
}

export async function DELETE(request: Request, context: Context) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const { id } = await context.params;
  const result = await deleteMedia(
    getRunner(),
    mediaContext(),
    await actorOf(member),
    member.siteId,
    id,
  );
  if (!result.ok) {
    return NextResponse.json(
      { error: { code: result.code, message: result.message }, usedIn: result.usedIn ?? [] },
      { status: MEDIA_STATUS[result.code] },
    );
  }
  return NextResponse.json({ ok: true });
}
