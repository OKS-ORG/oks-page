// Settings › Advanced (settings-advanced.html): the saved copies of pages and the less common settings. For a signed-in
// member who may manage the settings. Maintenance has its own page (and General's "Is your site open?").
import { isSetupDone } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { SettingsFrame } from "./settings-links";
import { AdvancedSettingsScreen } from "./advanced-settings-screen";
import { COPIES_CLEARED_KEY } from "./api-settings-advanced";

export const metadata: Metadata = { title: "Advanced settings", robots: { index: false } };

export default async function AdvancedSettingsPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  const rows = await getRunner().all(
    `select "value" from "settings" where "site_id" = ? and "key" = ?`,
    [member.siteId, COPIES_CLEARED_KEY],
  );
  const raw = rows[0]?.["value"];
  const cleared = (typeof raw === "string" ? JSON.parse(raw) : raw) as {
    at: number;
    by: string;
  } | null;
  return (
    <SettingsFrame current="advanced">
      <AdvancedSettingsScreen lastCleared={cleared ?? null} />
    </SettingsFrame>
  );
}
