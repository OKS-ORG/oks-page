// /api/admin/inbox/replies: GET ?status=new|read|spam (&q= words, &form= one form, &after=) the Inbox's form replies;
// PATCH { key, action: done|new|spam|delete } marks or deletes one. Only people who manage plugins (what visitors send may
// be private). Export is the Forms plugin's own (/api/admin/plugin-pages?plugin=forms&page=messages&export=1).
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";
import { actOnFormReply, loadFormReplies } from "./inbox-replies";

const STATUS = { forbidden: 403, invalid: 400, not_found: 404 } as const;

export async function GET(request: Request) {
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const q = new URL(request.url).searchParams;
  const result = await loadFormReplies(getRunner(), await actorOf(member), member.siteId, {
    status: q.get("status") ?? "new",
    q: q.get("q") ?? "",
    form: q.get("form") ?? "",
    after: q.get("after"),
  });
  if (!result.ok) return reply(result, STATUS[result.code]);
  const body: Record<string, unknown> = { ...result };
  delete body["ok"];
  return NextResponse.json(body);
}

export async function PATCH(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  let input: { key?: unknown; action?: unknown };
  try {
    input = (await request.json()) as typeof input;
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  const result = await actOnFormReply(
    getRunner(),
    await actorOf(member),
    member.siteId,
    String(input.key ?? ""),
    String(input.action ?? ""),
  );
  if (!result.ok) return reply(result, STATUS[result.code]);
  return NextResponse.json({ ok: true });
}
