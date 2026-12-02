// The site's one Better Auth instance, made on first use from the same database as the pages (spec 02).
import { createAuth, type OksAuth } from "@oks-page/auth";
import {
  emailWorks,
  loadGeneralSettings,
  loadSecuritySettings,
  recordPasskeyChange,
  sendAccountChangeEmail,
  sendAddressLinkEmail,
  sendNewDeviceEmail,
  sendPasswordResetEmail,
  sendSignInLinkEmail,
} from "@oks-page/core";
import { getDrizzle, getRunner, getSiteId } from "./db";
import { kickEmailJobs, siteSecrets } from "./mail";
import { passkeyOptions } from "./passkey-options";
import { siteAddressNow } from "./site-address";
import { trustedProxies } from "./visitor";

/** The header our auth wrapper reads for the client's address (the library's own forwarding headers are ignored). */
export const CLIENT_HEADER = "x-oks-client-ip";

const shared = globalThis as typeof globalThis & { __oksAuth?: OksAuth; __oksAuthBase?: string };
let refusedOnce = false;

/**
 * The address the visitor used, from the request's own headers. Next.js gives `request.url` its own idea of the host
 * ("localhost"), and Better Auth then refuses a browser that came from another name for the same machine (403).
 */
export function requestOrigin(request: Request): string {
  const host = request.headers.get("host");
  if (!host) return new URL(request.url).origin;
  const proto =
    request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  return `${proto}://${host}`;
}

/**
 * The sign-in system, for the site's own address (site-address.ts). `origin` is the address the visitor used: it is only
 * used while the site has no address yet (before setup), and then nothing is kept and no email with a link is sent, so a
 * request with a made-up host can neither become the site's address nor put its host in a link.
 */
export function getAuth(origin: string): OksAuth {
  const known = siteAddressNow();
  if (shared.__oksAuth && known && shared.__oksAuthBase === known) return shared.__oksAuth;
  const secret = process.env["OKS_SECRET"];
  if (!secret || secret.length < 32)
    throw new Error(
      "OKS_SECRET is not set. It must be a secret of at least 32 characters (the installer writes one).",
    );
  const baseUrl = known ?? origin;
  const site = new URL(baseUrl).origin;
  /** Emails with links go out only when the site's address is known (never with a host a request made up). */
  const linksSafe = (): boolean => {
    if (known) return true;
    if (!refusedOnce) {
      refusedOnce = true;
      console.error(
        "[oks] An email with a link was not sent: the site's address is not known yet. Open the admin once as an administrator, or set OKS_SITE_URL.",
      );
    }
    return false;
  };
  const siteName = async (siteId: string) =>
    (await loadGeneralSettings(getRunner(), siteId)).siteName;
  const made = createAuth({
    db: getDrizzle(),
    runner: getRunner(),
    secret,
    baseUrl,
    trustedProxies: trustedProxies(),
    // Accounts are made by the setup and by invitations; the test builds also make them directly.
    publicSignUp: process.env["OKS_TEST"] === "1" && process.env["OKS_TEST_SIGN_UP"] !== "off",
    ...(passkeyOptions(baseUrl) ? { passkey: passkeyOptions(baseUrl)! } : {}),
    passwordMinNow: async () => {
      try {
        return (await loadSecuritySettings(getRunner(), await getSiteId())).passwordMinLength;
      } catch {
        return 10; // a site that is not set up yet: the built-in shortest length
      }
    },
    onPasskeyChange: async ({ userId, change, name }) => {
      await recordPasskeyChange(getRunner(), await getSiteId(), userId, change, name);
    },
    // Password reset and the security emails (spec 13). When email is not set up, nothing is queued.
    sendResetPassword: async ({ email, name, token }) => {
      if (!linksSafe()) return;
      const siteId = await getSiteId();
      const sent = await sendPasswordResetEmail(getRunner(), siteId, siteSecrets(), {
        to: email,
        name,
        siteName: await siteName(siteId),
        link: `${site}/admin/reset-password?token=${encodeURIComponent(token)}`,
      });
      if (sent.sent) kickEmailJobs();
    },
    onAccountChange: async ({ email, name, change, previous, address }) => {
      if (!linksSafe()) return;
      const siteId = await getSiteId();
      const sent = await sendAccountChangeEmail(getRunner(), siteId, siteSecrets(), {
        to: email,
        name,
        siteName: await siteName(siteId),
        change,
        accountLink: `${site}/admin/account`,
        ...(previous ? { previous } : {}),
        ...(address ? { address } : {}),
      });
      if (sent.sent) kickEmailJobs();
    },
    // Confirming and changing an email address (spec 13, section 5); only while email works (EM-02).
    sendAddressLink: async ({ email, name, kind, url, address }) => {
      if (!linksSafe()) return;
      const siteId = await getSiteId();
      const sent = await sendAddressLinkEmail(getRunner(), siteId, siteSecrets(), {
        kind,
        to: email,
        name,
        siteName: await siteName(siteId),
        link: url,
        ...(address ? { address } : {}),
      });
      if (sent.sent) kickEmailJobs();
    },
    emailReady: async () => emailWorks(getRunner(), await getSiteId()),
    // Sign-in links (spec 13, section 5): only for a confirmed address without two-factor; otherwise the reason.
    sendSignInLink: async (data) => {
      if (!linksSafe()) return;
      const siteId = await getSiteId();
      const common = {
        to: data.email,
        name: data.name,
        siteName: await siteName(siteId),
        loginLink: `${site}/admin/login`,
      };
      const sent = await sendSignInLinkEmail(
        getRunner(),
        siteId,
        siteSecrets(),
        "url" in data ? { ...common, link: data.url } : { ...common, refused: data.refused },
      );
      if (sent.sent) kickEmailJobs();
    },
    onNewDevice: async ({ email, name, when, browser, address }) => {
      if (!linksSafe()) return;
      const siteId = await getSiteId();
      const sent = await sendNewDeviceEmail(getRunner(), siteId, siteSecrets(), {
        to: email,
        name,
        siteName: await siteName(siteId),
        when,
        browser,
        address,
        accountLink: `${site}/admin/account`,
      });
      if (sent.sent) kickEmailJobs();
    },
  });
  // Kept only for the site's own address: until it is known, each request gets its own short-lived instance.
  if (known) {
    shared.__oksAuth = made;
    shared.__oksAuthBase = known;
  }
  return made;
}
