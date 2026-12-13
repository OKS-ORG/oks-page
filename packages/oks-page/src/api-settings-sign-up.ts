// /api/admin/settings/sign-up: GET who can join and how people sign in, PUT to change it (Settings › Users and sign-up).
// POST { id, yes } answers a request to join: yes sends the person an email link to choose a password, no removes it.
// Only people who manage users (and, to change the settings, the settings too).
import {
  answerSignUpRequest,
  loadGeneralSettings,
  listSignUpRequests,
  loadSignUpSettings,
  saveSignUpSettings,
  type SignUpSettings,
} from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";
import { kickEmailJobs, siteSecrets } from "./mail";
import { sendSignUpLink } from "./sign-up-mail";
import { siteOrigin } from "./site-origin";

const STATUS = { forbidden: 403, invalid: 400, not_found: 404, conflict: 409 } as const;

export async function GET() {
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const actor = await actorOf(member);
  if (!actor.can("users.manage"))
    return reply({ code: "forbidden", message: "You may not see who can join." }, 403);
  return NextResponse.json({
    settings: await loadSignUpSettings(getRunner(), member.siteId),
    requests: await listSignUpRequests(getRunner(), member.siteId),
  });
}

async function body(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const value = (await request.json()) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function PUT(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const input = await body(request);
  if (!input) return reply({ code: "invalid", message: "The request was not understood." }, 400);
  const patch: Partial<SignUpSettings> = {};
  for (const key of ["join", "roleKey", "inviteDays", "passkeys", "signInLink"] as const)
    if (key in input) (patch as Record<string, unknown>)[key] = input[key];
  const saved = await saveSignUpSettings(getRunner(), await actorOf(member), member.siteId, patch);
  if (!saved.ok) return reply(saved, STATUS[saved.code]);
  return NextResponse.json({ ok: true, settings: saved.settings });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const input = await body(request);
  if (!input || typeof input["id"] !== "string" || typeof input["yes"] !== "boolean")
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  const runner = getRunner();
  const answered = await answerSignUpRequest(
    runner,
    await actorOf(member),
    member.siteId,
    input["id"],
    input["yes"],
  );
  if (!answered.ok) return reply(answered, STATUS[answered.code]);
  let emailed = false;
  if (answered.kind === "invited") {
    emailed = await sendSignUpLink(runner, member.siteId, {
      origin: siteOrigin(request),
      token: answered.token,
      invitation: answered.invitation,
      siteName: (await loadGeneralSettings(runner, member.siteId)).siteName,
      secrets: siteSecrets(),
    });
    if (emailed) kickEmailJobs();
  }
  return NextResponse.json({
    ok: true,
    kind: answered.kind,
    emailed,
    requests: await listSignUpRequests(runner, member.siteId),
  });
}
