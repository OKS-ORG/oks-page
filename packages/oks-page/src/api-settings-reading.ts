// /api/admin/settings/reading (Settings > Reading): GET the settings, the published pages to choose from and the post
// address shape; PUT to change them (only what is sent changes). Only people who manage the settings. Every public page
// shows the change at once. A new post address shape moves every post first; if that is refused, nothing is saved.
import {
  changePostAddress,
  listPageChoices,
  loadPostAddress,
  loadReadingSettings,
  saveReadingSettings,
} from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { slugTag } from "./cache-tags";
import { getRunner } from "./db";
import { forgetSetting } from "./settings";
import { refreshArchives, refreshTags } from "./refresh-cache";

export async function GET() {
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  if (!(await actorOf(member)).can("settings.manage"))
    return reply({ code: "forbidden", message: "You may not see the settings." }, 403);
  return NextResponse.json({
    settings: await loadReadingSettings(getRunner(), member.siteId),
    pages: await listPageChoices(getRunner(), member.siteId),
    postAddress: await loadPostAddress(getRunner(), member.siteId),
  });
}

export async function PUT(request: Request) {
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
  const actor = await actorOf(member);
  const { postAddress, ...reading } = input;
  // Checked before anything is saved: a refused move leaves the other settings unsaved too.
  if (!actor.can("settings.manage"))
    return reply({ code: "forbidden", message: "You may not change the site settings." }, 403);
  let moved: string[] = [];
  if (postAddress !== undefined) {
    const change = await changePostAddress(getRunner(), actor, member.siteId, postAddress);
    if (!change.ok) return reply(change, change.code === "forbidden" ? 403 : 400);
    moved = change.slugs;
  }
  const result = await saveReadingSettings(getRunner(), actor, member.siteId, reading);
  forgetSetting("reading");
  forgetSetting("reading-routes");
  refreshTags("settings", "sitemap");
  if (postAddress !== undefined) {
    // Every post's address may have changed: the pages at the old and new addresses, the lists, the feeds, the menus
    // and the search index are made fresh.
    refreshArchives();
    if (moved.length > 0) refreshTags(...[...new Set(moved)].map(slugTag));
  }
  if (!result.ok) return reply(result, result.code === "forbidden" ? 403 : 400);
  return NextResponse.json({
    ok: true,
    settings: result.settings,
    postAddress: await loadPostAddress(getRunner(), member.siteId),
  });
}
