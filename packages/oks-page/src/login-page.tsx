// /admin/login: the sign-in page. A signed-in member goes straight to the dashboard; a new install goes to the wizard.
// A sign-in cookie that no longer opens a session means the session ended on its own: the page then says "Sign in again".
import { emailWorks, isSetupDone, loadGeneralSettings, loadSignUpSettings } from "@oks-page/core";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { signedInMember } from "./admin-session";
import { getRunner, getSiteId } from "./db";
import { EntryFrame } from "./entry-frame";
import { LockPage } from "./lock-screen";
import { LoginScreen } from "./login-form";
import { photoOf } from "./person-photo";
import { passkeyOptions } from "./passkey-options";
import { siteBase } from "./site-base";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

type Props = { searchParams: Promise<{ link?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  // An administrator who must still set up two-factor (the site's rule) goes to their account screen to do it.
  const member = await signedInMember({ allowSetup: true, allowLocked: true });
  // A locked admin (Lock now) that was loaded again: the lock card, and nothing of the admin behind it.
  if (member?.locked) {
    const general = await loadGeneralSettings(getRunner(), member.siteId).catch(() => null);
    const ways = await loadSignUpSettings(getRunner(), member.siteId);
    return (
      <main>
        <LockPage
          siteName={general?.siteName ?? ""}
          person={{ ...member.user, photo: await photoOf(member.siteId, member.user.id) }}
          passkeys={ways.passkeys && passkeyOptions(await siteBase()) !== null}
        />
      </main>
    );
  }
  if (member) redirect(member.mustSetUpTwoFactor ? "/admin/account" : "/admin");
  const again = (await cookies()).getAll().some((c) => /session_token$/.test(c.name) && c.value);
  const siteId = await getSiteId();
  const email = await emailWorks(getRunner(), siteId);
  const ways = await loadSignUpSettings(getRunner(), siteId);
  const failed = (await searchParams).link === "failed";
  const passkeys = ways.passkeys && passkeyOptions(await siteBase()) !== null;
  const general = await loadGeneralSettings(getRunner(), siteId).catch(() => null);
  return (
    <EntryFrame>
      <LoginScreen
        site={general?.siteName || "your site"}
        passkeys={passkeys}
        again={again}
        forgot={email}
        signInLink={email && ways.signInLink}
        linkFailed={failed}
        join={email && !again && ways.join !== "invite"}
      />
    </EntryFrame>
  );
}
