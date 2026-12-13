// Settings › Turn features on or off, for a signed-in member who manages the settings.
import { isSetupDone, loadHiddenMenus } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { FeaturesScreen } from "./features-screen";
import { listPlugins } from "./plugin-admin";
import { SettingsFrame } from "./settings-links";

export const metadata: Metadata = { title: "Turn features on or off", robots: { index: false } };

export default async function FeaturesPage() {
  await connection();
  const runner = getRunner();
  if (!(await isSetupDone(runner))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  if (!(await actorOf(member)).can("settings.manage")) redirect("/admin");
  const plugins = await listPlugins(runner, member.siteId).catch(() => []);
  return (
    <SettingsFrame current="features">
      <FeaturesScreen
        initial={await loadHiddenMenus(runner, member.siteId)}
        plugins={plugins.filter((p) => p.status === "enabled").map((p) => p.name)}
      />
    </SettingsFrame>
  );
}
