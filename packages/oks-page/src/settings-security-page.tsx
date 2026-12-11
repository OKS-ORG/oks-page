// Settings > Security, for a signed-in member who may manage the settings.
import {
  isSetupDone,
  listAdministrators,
  listBlockedStyles,
  loadSecuritySettings,
} from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { SecuritySettingsFormScreen } from "./security-settings-form";
import { SettingsFrame } from "./settings-links";

export const metadata: Metadata = { title: "Security settings", robots: { index: false } };

export default async function SecuritySettingsPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  const settings = await loadSecuritySettings(getRunner(), member.siteId);
  return (
    <SettingsFrame current="security">
      <SecuritySettingsFormScreen
        initial={settings}
        blocked={await listBlockedStyles(getRunner(), member.siteId)}
        administrators={await listAdministrators(getRunner(), member.siteId)}
      />
    </SettingsFrame>
  );
}
