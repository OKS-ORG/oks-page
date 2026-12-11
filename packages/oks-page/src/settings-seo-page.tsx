// Settings > Search engines, for a signed-in member who may manage the settings.
import { isSetupDone, loadSeoSettings } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { SeoSettingsFormScreen } from "./seo-settings-form";
import { SettingsFrame } from "./settings-links";

export const metadata: Metadata = { title: "Search engine settings", robots: { index: false } };

export default async function SeoSettingsPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  const settings = await loadSeoSettings(getRunner(), member.siteId);
  return (
    <SettingsFrame current="seo">
      <SeoSettingsFormScreen initial={settings} />
    </SettingsFrame>
  );
}
