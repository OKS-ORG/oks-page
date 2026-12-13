// The email that lets someone who signed up choose their password: sent at once with "Anyone", or when their request is
// approved. The link is the invitation's own page (/admin/invite/...), which makes the account and signs them in.
import { sendSignUpEmail, type Invitation, type SiteSecrets } from "@oks-page/core";
import type { SqlRunner } from "@oks-page/db";

export async function sendSignUpLink(
  runner: SqlRunner,
  siteId: string,
  input: {
    origin: string;
    token: string;
    invitation: Invitation;
    siteName: string;
    secrets: SiteSecrets;
  },
): Promise<boolean> {
  const sent = await sendSignUpEmail(runner, siteId, input.secrets, {
    to: input.invitation.email,
    name: input.invitation.name,
    siteName: input.siteName,
    link: `${input.origin}/admin/invite/${input.token}`,
    expiresAt: new Date(input.invitation.expiresAt).getTime(),
  });
  return sent.sent;
}
