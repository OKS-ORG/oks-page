// Settings › Connected services, as the approved board (settings-connected.html): the service that sends the site's
// emails, the connection an agency's dashboard may use (spec 11, section 6), and what comes later. For a signed-in member
// who manages the site's settings.
import { isSetupDone, listConnectorKeys, loadEmailSettings, SMTP_PRESETS } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { ConnectorScreen } from "./connector-screen";
import { getRunner } from "./db";
import { SettingsFrame } from "./settings-links";

export const metadata: Metadata = { title: "Connected services", robots: { index: false } };

export default async function ToolsConnectorPage() {
  await connection();
  const runner = getRunner();
  if (!(await isSetupDone(runner))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  const keys = await listConnectorKeys(runner, actor, member.siteId);
  const email = await loadEmailSettings(runner, actor, member.siteId);
  const settings = email.ok ? email.settings : null;
  return (
    <SettingsFrame current="connector">
      <ConnectorScreen
        keys={keys}
        email={
          settings
            ? {
                provider:
                  SMTP_PRESETS.find((p) => p.key === settings.provider)?.label ?? settings.host,
                from: settings.fromAddress,
                working: settings.working,
              }
            : null
        }
      />
    </SettingsFrame>
  );
}
