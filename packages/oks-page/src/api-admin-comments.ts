// /api/admin/comments: GET the comments with one status (&q= words, &entry= one post; and whether comments are on); PUT { enabled, hold } to turn
// them on or off and to choose when they appear (people who manage the settings); PATCH { id, action } to approve, mark as
// spam, trash, restore or delete one, and { id, action: "reply", content } to reply to one. Only people who may moderate.
import {
  commentSettings,
  listComments,
  moderateComment,
  replyToComment,
  saveCommentSettings,
} from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";
import { refreshEntry, refreshTags } from "./refresh-cache";

const STATUS = { forbidden: 403, invalid: 400, not_found: 404, closed: 400 } as const;

export async function GET(request: Request) {
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const asked = new URL(request.url).searchParams;
  const status = asked.get("status") ?? "pending";
  const page = Number(asked.get("page") ?? "1");
  const listed = await listComments(
    getRunner(),
    await actorOf(member),
    member.siteId,
    status,
    Number.isFinite(page) ? page : 1,
    { q: asked.get("q") ?? "", entryId: asked.get("entry") ?? "" },
  );
  if (!listed.ok) return reply(listed, STATUS[listed.code]);
  return NextResponse.json({
    ...(await commentSettings(getRunner(), member.siteId)),
    comments: listed.comments,
    counts: listed.counts,
    found: listed.found,
    page: listed.page,
    entries: listed.entries,
  });
}

export async function PUT(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  let input: { enabled?: unknown; hold?: unknown };
  try {
    input = (await request.json()) as { enabled?: unknown; hold?: unknown };
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  const result = await saveCommentSettings(getRunner(), await actorOf(member), member.siteId, {
    enabled: input.enabled,
    hold: input.hold,
  });
  if (!result.ok) return reply(result, STATUS[result.code]);
  // Posts show the comment form and the comments (or not) from the settings.
  refreshTags("settings");
  return NextResponse.json({ ok: true, enabled: result.enabled, hold: result.hold });
}

export async function PATCH(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  let input: { id?: unknown; action?: unknown; content?: unknown };
  try {
    input = (await request.json()) as { id?: unknown; action?: unknown; content?: unknown };
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  if (input.action === "reply") {
    const answered = await replyToComment(
      getRunner(),
      await actorOf(member),
      member.siteId,
      String(input.id ?? ""),
      input.content,
    );
    if (!answered.ok) return reply(answered, STATUS[answered.code]);
    refreshEntry(answered.entryId, answered.entrySlug);
    return NextResponse.json({ ok: true, id: answered.id });
  }
  const result = await moderateComment(
    getRunner(),
    await actorOf(member),
    member.siteId,
    String(input.id ?? ""),
    input.action,
  );
  if (!result.ok) return reply(result, STATUS[result.code]);
  // The post shows its approved comments, so its page is made fresh.
  refreshEntry(result.entryId, result.entrySlug);
  return NextResponse.json({ ok: true });
}
