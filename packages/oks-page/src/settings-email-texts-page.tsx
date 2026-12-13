// Settings > Email > Email texts (spec 13, section 6), for a signed-in member who may manage the settings.
import { emailWorks, isSetupDone, listEmailTexts } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { EmailTextsScreen } from "./email-texts-screen";
import { SettingsFrame } from "./settings-links";

export const metadata: Metadata = { title: "Email texts", robots: { index: false } };

export default async function EmailTextsPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[] }>;
}) {
  const asked = (await searchParams).email;
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  const texts = await listEmailTexts(getRunner(), actor, member.siteId);
  return (
    <SettingsFrame
      current="email"
      trail={[
        { label: "Settings" },
        { label: "Emails and email texts", href: "/admin/settings/email" },
        { label: "Email texts" },
      ]}
    >
      <EmailTextsScreen
        initial={texts.ok ? texts.texts : []}
        {...(typeof asked === "string" ? { initialKey: asked } : {})}
        emailWorks={await emailWorks(getRunner(), member.siteId)}
        you={member.user.email}
      />
    </SettingsFrame>
  );
}
