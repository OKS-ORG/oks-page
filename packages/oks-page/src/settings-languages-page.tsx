// Settings > Languages (design batch 5), for a signed-in member who may manage the settings.
import { isSetupDone, loadSiteLanguage, SITE_LANGUAGES } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { LanguageSettingsScreen } from "./language-settings-screen";
import { SettingsFrame } from "./settings-links";

export const metadata: Metadata = { title: "Languages settings", robots: { index: false } };

export default async function LanguagesSettingsPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  return (
    <SettingsFrame current="languages">
      <LanguageSettingsScreen
        initial={await loadSiteLanguage(getRunner(), member.siteId)}
        languages={SITE_LANGUAGES}
      />
    </SettingsFrame>
  );
}
