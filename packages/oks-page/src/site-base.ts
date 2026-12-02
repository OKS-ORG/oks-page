// The address the site is reached at: OKS_SITE_URL, else the one saved at setup, else (before setup) this request's.
import { headers } from "next/headers";
import { siteAddressNow } from "./site-address";

export async function siteBase(): Promise<string> {
  const set = siteAddressNow();
  if (set) return set;
  const head = await headers();
  return `${head.get("x-forwarded-proto") ?? "http"}://${head.get("host") ?? "localhost"}`;
}
