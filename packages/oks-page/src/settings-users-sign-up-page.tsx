// Settings › Users and sign-up, for a signed-in member who manages both the users and the settings.
import {
  emailWorks,
  isSetupDone,
  listSignUpRequests,
  loadSignUpSettings,
  signUpRoles,
} from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { SettingsFrame } from "./settings-links";
import { UsersSignUpScreen } from "./users-sign-up-screen";

export const metadata: Metadata = { title: "Users and sign-up", robots: { index: false } };

export default async function UsersSignUpPage() {
  await connection();
  const runner = getRunner();
  if (!(await isSetupDone(runner))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("users.manage") || !actor.can("settings.manage")) redirect("/admin");
  return (
    <SettingsFrame current="users-sign-up">
      <UsersSignUpScreen
        initial={await loadSignUpSettings(runner, member.siteId)}
        roles={await signUpRoles(runner, member.siteId)}
        waiting={(await listSignUpRequests(runner, member.siteId)).length}
        emailWorks={await emailWorks(runner, member.siteId)}
      />
    </SettingsFrame>
  );
}
