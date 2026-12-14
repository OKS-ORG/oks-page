// /admin/forgot-password: ask for a link to choose a new password (spec 02; spec 13). Only when email works; otherwise
// it says how else to get back in (another administrator, or `oks user reset` on the server).
import { emailWorks, isSetupDone } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getRunner, getSiteId } from "./db";
import { EntryFrame } from "./entry-frame";
import { ForgotPasswordForm } from "./password-reset-forms";

export const metadata: Metadata = { title: "Reset your password", robots: { index: false } };

export default async function ForgotPasswordPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const works = await emailWorks(getRunner(), await getSiteId());
  return (
    <EntryFrame>
      <ForgotPasswordForm works={works} />
    </EntryFrame>
  );
}
