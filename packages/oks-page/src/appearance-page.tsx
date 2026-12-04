// /admin/account/appearance: the look, light or dark, and the accent colour of the admin for the signed-in person.
import { isSetupDone, loadAppearance } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AccountLayout } from "./account-layout";
import { AdminFrame } from "./admin-frame";
import { signedInMember } from "./admin-session";
import { AppearanceScreen } from "./appearance-screen";
import { getRunner } from "./db";
import { siteAppearance } from "./site-appearance";

export const metadata: Metadata = { title: "Appearance", robots: { index: false } };

export default async function AppearancePage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember({ allowSetup: true });
  if (!member) redirect("/admin/login");
  const site = await siteAppearance(member.siteId);
  const mine = await loadAppearance(getRunner(), member.siteId, member.user.id, site);
  return (
    <AdminFrame
      title="Appearance"
      breadcrumbs={[{ label: "Your account", href: "/admin/account" }, { label: "Appearance" }]}
    >
      <AccountLayout current="appearance" line="How the admin looks for you, on every device.">
        <AppearanceScreen initial={mine} siteDefault={site} />
      </AccountLayout>
    </AdminFrame>
  );
}
