// POST /api/admin/starter-content: the setup wizard's step 4 (Batch 9). Adds the sample pages and a first post to a site
// that has none yet. Only people who manage the settings.
import { addStarterContent } from "@oks-page/core";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";
import { designSamplePages } from "./first-party-theme";
import { refreshTags } from "./refresh-cache";
import { kickMediaJobs, mediaContextFor } from "./uploads";

const STATUS = { forbidden: 403, has_content: 409 } as const;

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const done = await addStarterContent(
    getRunner(),
    await actorOf(member),
    member.siteId,
    member.user.id,
  );
  if (!done.ok) return reply(done, STATUS[done.code]);
  // The wizard's samples get Aurora's designed sections when Aurora is the theme in use (step 329).
  await designSamplePages(
    getRunner(),
    member.siteId,
    member.user.id,
    await mediaContextFor(member.siteId),
  );
  kickMediaJobs();
  refreshTags("archive:posts", "sitemap", "feed");
  return Response.json({ added: done.added });
}
