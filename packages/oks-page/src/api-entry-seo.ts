// /api/admin/entries/[id]/seo: GET what the SEO box shows (the description and the "do not list" switch) and the entry's
// card (featured picture and excerpt), PUT to change one of the two: {"description", "noindex", "hideFromSearch"} or
// {"picture", "excerpt"}; only what is sent changes. Only people who may edit the entry. The public page, the sitemap, the
// search and the feeds show the change at once. (The card shares this address, so a site made before needs no new file.)
import { loadEntryCard, loadEntrySeo, setEntryCard, setEntrySeo } from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";
import { refreshEntry } from "./refresh-cache";

const STATUS = { forbidden: 403, not_found: 404, invalid: 400 } as const;

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const { id } = await context.params;
  const actor = await actorOf(member);
  const result = await loadEntrySeo(getRunner(), actor, member.siteId, id);
  if (!result.ok) return reply(result, STATUS[result.code]);
  const card = await loadEntryCard(getRunner(), actor, member.siteId, id);
  if (!card.ok) return reply(card, STATUS[card.code]);
  return NextResponse.json({ seo: result.seo, card: card.card });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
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
  if ("picture" in input || "excerpt" in input) {
    const saved = await setEntryCard(getRunner(), await actorOf(member), member.siteId, id, {
      ...("picture" in input ? { picture: input["picture"] } : {}),
      ...("excerpt" in input ? { excerpt: input["excerpt"] } : {}),
    });
    if (!saved.ok) return reply(saved, STATUS[saved.code]);
    refreshEntry(id, saved.slug);
    return NextResponse.json({ ok: true, card: saved.card });
  }
  const result = await setEntrySeo(getRunner(), await actorOf(member), member.siteId, id, {
    ...("description" in input ? { description: input["description"] } : {}),
    ...("noindex" in input ? { noindex: input["noindex"] } : {}),
    ...("hideFromSearch" in input ? { hideFromSearch: input["hideFromSearch"] } : {}),
  });
  if (!result.ok) return reply(result, STATUS[result.code]);
  refreshEntry(id, result.slug);
  return NextResponse.json({ ok: true, seo: result.seo });
}
