// Who is looking at an admin page: the person signed in with Better Auth, who must also be a member of the site.
import { mustSetUpTwoFactor } from "@oks-page/core";
import { headers } from "next/headers";
import { getAuth } from "./auth";
import { getRunner, getSiteId } from "./db";

export interface SignedInMember {
  user: { id: string; name: string; email: string };
  siteId: string;
  /** True when the site requires two-factor for administrators and this administrator has not set it up yet. */
  mustSetUpTwoFactor: boolean;
  /** The sign-in session this request came with. */
  sessionId: string;
  /** True while the person has locked the admin (Lock now): the session stays, but nothing answers it. */
  locked: boolean;
}

/**
 * The signed-in member of the site, or null: no session, or a session of someone who is not a member.
 *
 * An administrator who must still set up two-factor (the site's rule, AU-37) is treated as not signed in everywhere,
 * so no screen and no API answers them, except the account screen and the sign-in page, which ask for `allowSetup`.
 * A locked session (Lock now, step 303) is treated the same way, except by the lock and unlock calls and the sign-in
 * page, which shows the lock card; they ask for `allowLocked`.
 */
export async function signedInMember(
  options: { allowSetup?: boolean; allowLocked?: boolean } = {},
): Promise<SignedInMember | null> {
  const requestHeaders = await headers();
  const origin = `${requestHeaders.get("x-forwarded-proto") ?? "http"}://${requestHeaders.get("host") ?? "localhost"}`;
  const session = await getAuth(origin).auth.api.getSession!({ headers: requestHeaders });
  if (!session?.user) return null;
  const sessionId = (session as { session?: { id?: string } }).session?.id ?? "";
  const siteId = await getSiteId();
  const member = await getRunner().all(
    `select (select "locked_at" from "auth_sessions" where "id" = ?) as locked_at
       from "site_members" where "site_id" = ? and "user_id" = ? and "blocked_at" is null limit 1`,
    [sessionId, siteId, session.user.id],
  );
  if (member.length === 0) return null;
  const locked = member[0]!["locked_at"] != null;
  if (locked && !options.allowLocked) return null;
  const { id, name, email } = session.user as { id: string; name: string; email: string };
  const mustSetUp = await mustSetUpTwoFactor(getRunner(), siteId, id);
  if (mustSetUp && !options.allowSetup) return null;
  return { user: { id, name, email }, siteId, mustSetUpTwoFactor: mustSetUp, sessionId, locked };
}
