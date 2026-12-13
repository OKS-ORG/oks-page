// Settings › Activity log (settings-activity.html): who changed what, and when. Only people who manage the settings.
import { isSetupDone, listActivity } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ActivityScreen } from "./activity-screen";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { SettingsFrame } from "./settings-links";

export const metadata: Metadata = { title: "Activity log", robots: { index: false } };

export default async function ActivitySettingsPage() {
  await connection();
  const runner = getRunner();
  if (!(await isSetupDone(runner))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  const page = await listActivity(runner, actor, member.siteId, { days: 30 });
  if (!page) redirect("/admin");
  return (
    <SettingsFrame current="activity">
      <ActivityScreen initial={page} />
    </SettingsFrame>
  );
}
