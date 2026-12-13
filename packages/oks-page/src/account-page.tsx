// /admin/account: Your account › Sign-in and security (account-security.html): email address, password, two-factor and passkeys.
import { emailWorks, isSetupDone, loadSignUpSettings } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { signedInMember } from "./admin-session";
import { AccountEmail, AccountPassword } from "./account-email";
import { AccountLayout } from "./account-layout";
import { accountPerson } from "./account-person";
import { AccountPasskeys } from "./account-passkeys";
import { passkeyOptions } from "./passkey-options";
import { siteBase } from "./site-base";
import { AccountScreen } from "./account-screen";
import { getRunner } from "./db";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

type Props = { searchParams: Promise<{ email?: string; error?: string }> };

export default async function AccountPage({ searchParams }: Props) {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember({ allowSetup: true });
  if (!member) redirect("/admin/login");
  const row = (
    await getRunner().all(
      `select "two_factor_enabled", "email", "email_verified" from "users" where "id" = ?`,
      [member.user.id],
    )
  )[0];
  const verified = row?.["email_verified"] === true || Number(row?.["email_verified"]) === 1;
  const params = await searchParams;
  const enabled = row?.["two_factor_enabled"] === true || Number(row?.["two_factor_enabled"]) === 1;
  const person = await accountPerson(member.siteId, member.user.id);
  if (!person) redirect("/admin/login");
  const email = String(row?.["email"] ?? member.user.email);
  const works = await emailWorks(getRunner(), member.siteId);
  return (
    <AccountLayout current="account" line="Your email address and how you sign in." person={person}>
      <AccountEmail
        email={email}
        verified={verified}
        emailWorks={works}
        result={typeof params.email === "string" ? params.email : null}
        error={typeof params.error === "string" ? params.error : null}
      />
      <AccountPassword email={email} emailWorks={works} />
      <AccountScreen initialEnabled={enabled} required={member.mustSetUpTwoFactor} />
      {passkeyOptions(await siteBase()) &&
      (await loadSignUpSettings(getRunner(), member.siteId)).passkeys ? (
        <AccountPasskeys />
      ) : null}
    </AccountLayout>
  );
}
