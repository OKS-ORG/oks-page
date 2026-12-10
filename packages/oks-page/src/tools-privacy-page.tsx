// Tools > Privacy requests, for a signed-in member who manages the site's settings.
import { isSetupDone } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { PrivacyRequestsScreen } from "./privacy-requests-screen";
import { SettingsLinks } from "./settings-links";

export const metadata: Metadata = { title: "Privacy requests", robots: { index: false } };

export default async function ToolsPrivacyPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  return (
    <AdminFrame
      title="Privacy requests"
      breadcrumbs={[{ label: "Settings" }, { label: "Privacy requests" }]}
      ownHead
    >
      <SettingsLinks current="privacy-requests" />
      <PrivacyRequestsScreen />
    </AdminFrame>
  );
}
