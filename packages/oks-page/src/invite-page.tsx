// /admin/invite/[token]: where an invited person lands from their link. Not behind a sign-in. A link that is wrong, used,
// cancelled or expired gets one plain message, so nobody can tell which it was.
import {
  isSetupDone,
  loadGeneralSettings,
  loadSecuritySettings,
  readInvitation,
} from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getRunner, getSiteId } from "./db";
import { EntryFrame } from "./entry-frame";
import { EntryHero, EntryNote, Icon, ICONS } from "./entry-parts";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = {
  title: "Join the site",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const { token } = await params;
  const siteId = await getSiteId();
  const invitation = await readInvitation(getRunner(), siteId, token);
  if (!invitation)
    return (
      <EntryFrame>
        <EntryHero d={ICONS.linkOff} tone="warn" />
        <h1>This invitation cannot be used</h1>
        <p className="oks-gate-lead">
          It may have expired, or it was already used to create an account.
        </p>
        <EntryNote title="The link is no longer valid." tone="amber" d={ICONS.warn}>
          Ask the person who invited you to send a new one.
        </EntryNote>
        <a className="oks-gate-button" data-main="true" href="/admin/login">
          Go to sign in
          <Icon d={ICONS.forward} size={18} />
        </a>
      </EntryFrame>
    );
  const { siteName } = await loadGeneralSettings(getRunner(), siteId);
  return (
    <EntryFrame>
      <EntryHero d={ICONS.userAdd} tone="accent" />
      <h1>You are invited</h1>
      <p className="oks-gate-lead">
        You are invited to join <b>{siteName}</b> as <b>{invitation.roleLabel}</b>. Choose a
        password to start.
      </p>
      <InviteForm
        token={token}
        name={invitation.name}
        email={invitation.email}
        shortest={(await loadSecuritySettings(getRunner(), siteId)).passwordMinLength}
      />
    </EntryFrame>
  );
}
