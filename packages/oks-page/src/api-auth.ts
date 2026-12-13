// The sign-in routes of Better Auth (sessions, sign-in, sign-out). Not part of an export.
// A way of signing in that is switched off in Settings › Users and sign-up is refused here, before the library sees it.
import { loadSignUpSettings } from "@oks-page/core";
import { getAuth, requestOrigin } from "./auth";
import { getRunner, getSiteId } from "./db";
import { PEER_HEADER } from "./peer-stamp";

const PASSKEY =
  /\/api\/auth\/passkey\/(generate-authenticate-options|verify-authentication|generate-register-options|verify-registration)$/;
const LINK = /\/api\/auth\/(sign-in\/magic-link|magic-link\/verify)$/;

/** The words for a way that is off, or null when the request may go on. */
async function switchedOff(url: string): Promise<string | null> {
  const path = new URL(url).pathname;
  const passkey = PASSKEY.test(path);
  const link = LINK.test(path);
  if (!passkey && !link) return null;
  let siteId: string;
  try {
    siteId = await getSiteId();
  } catch {
    return null;
  }
  const settings = await loadSignUpSettings(getRunner(), siteId);
  if (passkey && !settings.passkeys)
    return "Passkeys are switched off on this site. Sign in with your password.";
  if (link && !settings.signInLink)
    return "Sign-in links are switched off on this site. Sign in with your password.";
  return null;
}

async function handle(request: Request) {
  const off = await switchedOff(request.url);
  if (off)
    return Response.json(
      { code: "SWITCHED_OFF", message: off },
      { status: 403, headers: { "cache-control": "no-store" } },
    );
  // Next.js gives a request of its own kind. Node 24 and 26 refuse to copy such a request ("Cannot read private member
  // #state"), and the auth wrapper copies it, so it is rebuilt here as a plain standard request first.
  const plain = new Request(request.url, {
    method: request.method,
    headers: [...request.headers],
    body:
      request.method === "GET" || request.method === "HEAD" ? null : await request.arrayBuffer(),
  });
  // The connection's address (peer-stamp.ts); the wrapper believes forwarding headers only from trusted proxies.
  const peer = request.headers.get(PEER_HEADER);
  return getAuth(requestOrigin(request)).handler(plain, peer ? { remoteAddress: peer } : {});
}

export { handle as GET, handle as POST };
