// /api/admin/menus: GET every menu (name, how many items, where it shows), POST to make one.
import { createMenu, listMenus } from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";
import { refreshMenus } from "./refresh-cache";

const STATUS = { forbidden: 403, invalid: 400, conflict: 409, not_found: 404 } as const;

export async function GET() {
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  if (!(await actorOf(member)).can("menus.manage"))
    return reply({ code: "forbidden", message: "You may not see the menus." }, 403);
  return NextResponse.json({ menus: await listMenus(getRunner(), member.siteId) });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  let input: Record<string, unknown>;
  try {
    input = (await request.json()) as Record<string, unknown>;
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  const result = await createMenu(getRunner(), await actorOf(member), member.siteId, {
    name: input["name"],
    place: input["place"] ?? null,
    copyOf: input["copyOf"],
  });
  if (!result.ok) return reply(result, STATUS[result.code]);
  refreshMenus();
  return NextResponse.json({ ok: true, key: result.key });
}
