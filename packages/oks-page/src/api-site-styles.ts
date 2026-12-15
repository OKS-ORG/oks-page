// /api/admin/settings/site-styles (step 332): GET the site styles in use (the theme's values, the owner's changes and
// how often each is used on the site's pages) for anyone signed in, PUT the owner's changes (people who manage the
// settings).
import { loadSiteStyles, saveSiteStyles } from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";
import { refreshTags } from "./refresh-cache";

/** How many blocks on the site's pages name each colour, text style and spacing size. */
async function countUses(siteId: string): Promise<Record<string, number>> {
  const rows = await getRunner().all(
    `select "body" from "entries" where "site_id" = ? and "status" <> 'trash'`,
    [siteId],
  );
  const uses: Record<string, number> = {};
  const find = /var\(--oks-(c-[a-z][a-z0-9-]*|t-[a-z]+-size|gap-(?:s|m|l|xl))\)/g;
  for (const row of rows) {
    const body = typeof row["body"] === "string" ? row["body"] : JSON.stringify(row["body"] ?? "");
    for (const m of body.matchAll(find)) {
      const name = m[1]!.replace(/-size$/, "");
      uses[name] = (uses[name] ?? 0) + 1;
    }
  }
  return uses;
}

export async function GET() {
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  // Everyone who builds pages sees the site styles (the Style tab offers them); changing them needs the settings right.
  const canChange = (await actorOf(member)).can("settings.manage");
  const inUse = await loadSiteStyles(getRunner(), member.siteId);
  return NextResponse.json({ ...inUse, uses: await countUses(member.siteId), canChange });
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
  const result = await saveSiteStyles(getRunner(), await actorOf(member), member.siteId, input);
  if (!result.ok) return reply(result, result.code === "forbidden" ? 403 : 400);
  // Every public page carries the site styles, so all of them are written again at the next request.
  refreshTags("theme");
  return NextResponse.json({
    ok: true,
    ...(await loadSiteStyles(getRunner(), member.siteId)),
    uses: await countUses(member.siteId),
    canChange: true,
  });
}
