// /admin/account/appearance: the look, light or dark, and the accent colour of the admin for the signed-in person.
import { isSetupDone, loadAppearance } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AccountLayout } from "./account-layout";
import { accountPerson } from "./account-person";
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
  const person = await accountPerson(member.siteId, member.user.id);
  if (!person) redirect("/admin/login");
  return (
    <AccountLayout
      current="appearance"
      line="How the admin looks for you, on every device."
      person={person}
    >
      <AppearanceScreen initial={mine} siteDefault={site} />
    </AccountLayout>
  );
}
