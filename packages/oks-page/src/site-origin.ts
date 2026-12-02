// The site's address for links (the sitemap, robots.txt, emails): OKS_SITE_URL, else the one saved at setup, else (before
// setup) the one this request came to. (Kept apart
// from site-url.ts so the public pages and the static export do not load the sign-in code.)
import { requestOrigin } from "./auth";
import { siteAddressNow } from "./site-address";

export function siteOrigin(request: Request): string {
  // The setting or the saved address; the request's own address only before setup (site-address.ts).
  return siteAddressNow() ?? requestOrigin(request);
}
