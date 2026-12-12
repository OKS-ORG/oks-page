// /admin/inbox (the approved boards inbox-comments.html and inbox-forms.html), for a signed-in member who may moderate
// comments. ?tab=replies opens Form replies, for people who may manage plugins.
import { commentSettings, isSetupDone, listComments, loadGeneralSettings } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { formRepliesOpen, newFormReplies } from "./inbox-replies";
import { InboxScreen } from "./inbox-screen";

export const metadata: Metadata = { title: "Inbox", robots: { index: false } };

export default async function InboxPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  const listed = await listComments(getRunner(), actor, member.siteId, "pending");
  if (!listed.ok) redirect("/admin");
  const { enabled, hold } = await commentSettings(getRunner(), member.siteId);
  const { timeZone, siteName } = await loadGeneralSettings(getRunner(), member.siteId);
  const replies = await formRepliesOpen(getRunner(), actor, member.siteId);
  const fresh = replies === "yes" ? await newFormReplies(getRunner(), actor, member.siteId) : 0;
  const asked = (await searchParams) ?? {};
  return (
    <AdminFrame title="Inbox" breadcrumbs={[{ label: "People" }, { label: "Inbox" }]} ownHead>
      <InboxScreen
        enabled={enabled}
        hold={hold}
        initial={{
          comments: listed.comments,
          counts: listed.counts,
          found: listed.found,
          page: listed.page,
          entries: listed.entries,
        }}
        canSwitch={actor.can("settings.manage")}
        siteName={siteName || "your site"}
        replies={replies}
        freshReplies={fresh}
        firstTab={asked["tab"] === "replies" ? "replies" : "comments"}
        timeZone={timeZone}
      />
    </AdminFrame>
  );
}
