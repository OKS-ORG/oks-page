// The site's own address (https://example.com), for the links in emails, the sign-in checks, the sitemap and the feeds.
// It is OKS_SITE_URL when that is set; otherwise the address saved when the site was set up. It is never taken from the
// `Host` of a request once the site is set up: anyone can send any host, and a password-reset link built from it would
// lead to the sender's own site. A site set up before the address was saved gets it from the first visit of a signed-in
// administrator (admin-layout.tsx). Before setup there is no account to protect, so the request's own address is used.
import { getRunner, getSiteId } from "./db";

export const SITE_ADDRESS_KEY = "site_address";

const shared = globalThis as typeof globalThis & { __oksSiteAddress?: string | null };
let loading: Promise<string | null> | null = null;

/** "https://Example.com:443/x" -> "https://example.com"; null when it is not an http(s) address. */
export function originOf(address: string): string | null {
  try {
    const url = new URL(address);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

/** OKS_SITE_URL, as an origin, or null. */
export function configuredAddress(): string | null {
  const set = process.env["OKS_SITE_URL"]?.trim();
  return set ? originOf(set) : null;
}

/** Reads the saved address from the database (and keeps it for this process). */
export async function loadSiteAddress(): Promise<string | null> {
  const rows = await getRunner().all(
    `select "value" from "settings" where "site_id" = ? and "key" = ?`,
    [await getSiteId(), SITE_ADDRESS_KEY],
  );
  const raw = rows[0]?.["value"];
  const value = typeof raw === "string" ? (JSON.parse(raw) as unknown) : raw;
  const url =
    value && typeof value === "object" && typeof (value as { url?: unknown }).url === "string"
      ? originOf((value as { url: string }).url)
      : null;
  shared.__oksSiteAddress = url;
  return url;
}

/**
 * The address now, without waiting: OKS_SITE_URL, else the saved one, else null. When this process has not read the saved
 * address yet (or there was none), it is read again in the background, so a site set up through another process is
 * picked up at once.
 */
export function siteAddressNow(): string | null {
  const configured = configuredAddress();
  if (configured) return configured;
  if (!shared.__oksSiteAddress && !loading) {
    loading = loadSiteAddress()
      .catch(() => null)
      .finally(() => {
        loading = null;
      });
  }
  return shared.__oksSiteAddress ?? null;
}

/** The address, waiting for the database when it has not been read yet. */
export async function siteAddress(): Promise<string | null> {
  const now = siteAddressNow();
  if (now) return now;
  return loadSiteAddress().catch(() => null);
}

/** Saves the address (at setup, or the first administrator visit of an older site). OKS_SITE_URL still comes first. */
export async function saveSiteAddress(address: string, siteId?: string): Promise<void> {
  const url = originOf(address);
  if (!url) return;
  await getRunner().all(
    `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, 1, ?)
     on conflict ("site_id", "key") do update set "value" = excluded."value", "revision" = "settings"."revision" + 1, "updated_at" = excluded."updated_at"`,
    [siteId ?? (await getSiteId()), SITE_ADDRESS_KEY, JSON.stringify({ url }), new Date()],
  );
  shared.__oksSiteAddress = url;
}

/** Whether this process knows the address (the setting, or a saved one). */
export const hasSiteAddress = (): boolean => siteAddressNow() !== null;
