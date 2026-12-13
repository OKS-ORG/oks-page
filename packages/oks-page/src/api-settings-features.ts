// /api/admin/settings/features: PUT { hidden } saves the menus hidden in Settings › Turn features on or off.
import { saveHiddenMenus } from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";

export async function PUT(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  let input: { hidden?: unknown };
  try {
    input = (await request.json()) as typeof input;
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  const saved = await saveHiddenMenus(
    getRunner(),
    await actorOf(member),
    member.siteId,
    input.hidden,
  );
  if (!saved.ok) return reply(saved, saved.code === "forbidden" ? 403 : 400);
  return NextResponse.json({ ok: true, hidden: saved.hidden });
}
