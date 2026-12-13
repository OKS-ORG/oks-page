// /admin/sign-up: a visitor asks to join (Settings › Users and sign-up). Shown only when the site takes sign-ups and
// email works, since the way in is an emailed link; otherwise the page says how people join instead.
import { emailWorks, isSetupDone, loadSignUpSettings } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { signedInMember } from "./admin-session";
import { getRunner, getSiteId } from "./db";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Join", robots: { index: false } };

export default async function SignUpPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  if (await signedInMember()) redirect("/admin");
  const siteId = await getSiteId();
  const settings = await loadSignUpSettings(getRunner(), siteId);
  const open = settings.join !== "invite" && (await emailWorks(getRunner(), siteId));
  return (
    <main>
      <h1>Join this site</h1>
      {open ? (
        <SignUpForm approve={settings.join === "approve"} />
      ) : (
        <p>This site takes new people by invitation. Ask the person who runs it to invite you.</p>
      )}
      <p>
        <a href="/admin/login">Already have an account? Sign in</a>
      </p>
    </main>
  );
}
