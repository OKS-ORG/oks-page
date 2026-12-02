// The public address of the site, for canonical links (site-address.ts).
import { siteAddressNow } from "./site-address";

export function canonicalFor(slug: string): string {
  const base = siteAddressNow() ?? "http://localhost:3000";
  return new URL(slug === "home" ? "/" : `/${slug}`, base).toString();
}
