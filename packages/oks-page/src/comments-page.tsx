// /admin/comments, for a signed-in member who may moderate comments.
import { commentSettings, isSetupDone, listComments, loadGeneralSettings } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { navFor } from "./admin-nav";
import { signedInMember } from "./admin-session";
import { CommentsScreen } from "./comments-screen";
import { getRunner } from "./db";

export const metadata: Metadata = { title: "Comments", robots: { index: false } };

export default async function CommentsPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  const listed = await listComments(getRunner(), actor, member.siteId, "pending");
  if (!listed.ok) redirect("/admin");
  const { enabled, hold } = await commentSettings(getRunner(), member.siteId);
  const { timeZone } = await loadGeneralSettings(getRunner(), member.siteId);
  return (
    <AdminFrame
      nav={navFor((c) => actor.can(c))}
      user={member.user}
      product={process.env["OKS_PRODUCT"] ?? ""}
      version={process.env["OKS_VERSION"] ?? ""}
      selectedKey="comments"
      title="Comments"
      subtitle="Comments that wait for you appear here first."
      breadcrumbs={[{ label: "Comments" }]}
    >
      <CommentsScreen
        enabled={enabled}
        hold={hold}
        initial={{ comments: listed.comments, counts: listed.counts }}
        canSwitch={actor.can("settings.manage")}
        timeZone={timeZone}
      />
    </AdminFrame>
  );
}
