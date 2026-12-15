// /api/admin/settings/saved-styles (step 332): GET the site's saved styles and how many blocks use each (anyone signed
// in: the Style tab offers them), PUT the whole list (people who manage the settings).
import { loadSavedStyles, saveSavedStyles } from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";
import { refreshTags } from "./refresh-cache";

/** How many blocks on the site's pages use each saved style. */
async function countPlaces(siteId: string): Promise<Record<string, number>> {
  const rows = await getRunner().all(
    `select "body" from "entries" where "site_id" = ? and "status" <> 'trash'`,
    [siteId],
  );
  const places: Record<string, number> = {};
  for (const row of rows) {
    const body = typeof row["body"] === "string" ? row["body"] : JSON.stringify(row["body"] ?? "");
    for (const m of body.matchAll(/"savedStyle":"([a-z0-9]{8})"/g))
      places[m[1]!] = (places[m[1]!] ?? 0) + 1;
  }
  return places;
}

export async function GET() {
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const canChange = (await actorOf(member)).can("settings.manage");
  return NextResponse.json({
    list: await loadSavedStyles(getRunner(), member.siteId),
    places: await countPlaces(member.siteId),
    canChange,
  });
}

export async function PUT(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  const result = await saveSavedStyles(getRunner(), await actorOf(member), member.siteId, input);
  if (!result.ok) return reply(result, result.code === "forbidden" ? 403 : 400);
  // Every public page carries the saved styles, so all of them are written again at the next request.
  refreshTags("theme");
  return NextResponse.json({
    ok: true,
    list: result.list,
    places: await countPlaces(member.siteId),
    canChange: true,
  });
}
