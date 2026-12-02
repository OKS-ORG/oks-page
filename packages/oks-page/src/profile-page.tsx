// /admin/account/profile: the name, photo, website, bio and time zone of the signed-in person.
import { isSetupDone, loadProfile, timeZoneNames } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AccountLayout } from "./account-layout";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { navFor } from "./admin-nav";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { ProfileScreen } from "./profile-screen";

export const metadata: Metadata = { title: "Your profile", robots: { index: false } };

export default async function ProfilePage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember({ allowSetup: true });
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  const profile = await loadProfile(getRunner(), member.siteId, member.user.id);
  if (!profile) redirect("/admin/login");
  return (
    <AdminFrame
      nav={member.mustSetUpTwoFactor ? [] : navFor((c) => actor.can(c))}
      user={member.user}
      product={process.env["OKS_PRODUCT"] ?? ""}
      version={process.env["OKS_VERSION"] ?? ""}
      selectedKey="account"
      title="Your profile"
      breadcrumbs={[{ label: "Your account", href: "/admin/account" }, { label: "Profile" }]}
    >
      <AccountLayout
        current="profile"
        line="Your name, photo and details. Readers see them next to what you write."
      >
        <ProfileScreen initial={profile} zones={timeZoneNames()} />
      </AccountLayout>
    </AdminFrame>
  );
}
