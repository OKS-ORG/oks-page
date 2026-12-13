// Settings > Admin look (settings-admin-look.html): the team's starting look for the admin. Light or dark, the main colour
// and the logo need an Agency licence key (founder, 13 December 2026); without one the screen shows them locked.
import { agencyActive, isSetupDone, listLicences, loadWhiteLabel, logoOf } from "@oks-page/core";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminLookScreen } from "./admin-look-screen";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { licencePublicKeys } from "./licence-keys";
import { SettingsFrame } from "./settings-links";
import { mediaContext } from "./uploads";

export const metadata: Metadata = { title: "Admin look", robots: { index: false } };

export default async function AdminLookSettingsPage() {
  await connection();
  const runner = getRunner();
  if (!(await isSetupDone(runner))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  const host = ((await headers()).get("host") ?? "").replace(/:\d+$/, "");
  const agency = agencyActive(
    await listLicences(runner, member.siteId, licencePublicKeys()),
    host,
    new Date(),
  );
  const wl = await loadWhiteLabel(runner, member.siteId);
  const found = wl.logoId ? await logoOf(runner, member.siteId, wl.logoId) : null;
  const logo =
    found && wl.logoId
      ? {
          id: wl.logoId,
          name: found.key.split("/").pop() ?? "Logo",
          url: mediaContext().storage.publicUrl(found.key),
        }
      : null;
  return (
    <SettingsFrame current="admin-look">
      <AdminLookScreen initial={wl} agency={agency} logo={logo} />
    </SettingsFrame>
  );
}
