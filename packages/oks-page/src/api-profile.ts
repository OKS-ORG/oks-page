// /api/admin/profile: the signed-in person's own profile.
//   GET   the profile.
//   PUT   { name?, photo?, website?, bio?, timeZone? } saves what was given and keeps the rest.
// Anyone signed in may change their own; nobody can change another person's.
import { loadProfile, saveProfile } from "@oks-page/core";
import { NextResponse } from "next/server";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";

export async function GET() {
  const who = await signedInMember({ allowSetup: true });
  if (!who) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const profile = await loadProfile(getRunner(), who.siteId, who.user.id);
  if (!profile) return reply({ code: "not_found", message: "This person does not exist." }, 404);
  return NextResponse.json({ profile });
}

export async function PUT(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const who = await signedInMember({ allowSetup: true });
  if (!who) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  const done = await saveProfile(getRunner(), who.siteId, who.user.id, input);
  if (!done.ok) return reply(done, 400);
  return NextResponse.json({ ok: true, profile: done.profile });
}
