// Runs before every page request.
//  1. An address with no published entry gets a real 404 here, before any page work, so a draft, a private, a
//     trashed or a scheduled entry is not reachable (SEO-50), and a made-up address does not fill the cache.
//     The lookup is one indexed read (SEO-51: under 5 ms at the 95th percentile).
//  2. The cache headers for a CDN (decision D81): see headers.ts.
import { countRedirectHit, styleSrcElemRule } from "@oks-page/core";
import { NextResponse, type NextRequest } from "next/server";
import { findAddress, findTermArchive, listPages, slugOf } from "./data/entries";
import { publicPolicy } from "./csp";
import { getRunner, getSiteId, NO_SITE } from "./db";
import {
  MISSING_HEADER,
  PRIVATE,
  PRIVATE_PAGE,
  notFoundHeaders,
  pageHeaders,
  visitorOf,
} from "./headers";
import { maintenanceResponse } from "./maintenance-handler";
import { mayPassMaintenance } from "./maintenance-gate";
import { pagePath, pagingOf } from "./paging";
import { mayPreview, privateEntryFor } from "./preview-gate";
import { trackView } from "./stats-collect";
import {
  cdnEnabled,
  maintenanceSettings,
  readingRoutes,
  seoSettings,
  styleHosts,
} from "./settings";

type SharedTags = { refreshTags(): Promise<void> };

/** Asks the site's cache handler for the refreshes written by other processes (a failure never fails the page). */
async function refreshSharedTags(): Promise<void> {
  const handler = (globalThis as Record<symbol, SharedTags | undefined>)[
    Symbol.for("oks.cache-handler")
  ];
  await handler?.refreshTags().catch(() => undefined);
}

/** Every page shows the header and footer menus, so a CDN purge of a menu reaches every page. */
const MENU_TAGS = ["menu:primary", "menu:footer"];

export async function proxy(request: NextRequest) {
  // The address as stored: decoded, and in the composed Unicode form (a browser may send the same word decomposed).
  // A broken percent-encoding is a bad request (400), not a server error (spec 08, section 4).
  let decoded: string;
  try {
    decoded = decodeURIComponent(request.nextUrl.pathname);
  } catch {
    return new NextResponse("Bad request", { status: 400, headers: { "x-robots-tag": "noindex" } });
  }
  // The mark for a missing address is the proxy's own: one a visitor sends is dropped, so nobody can make a real page
  // show (and a CDN keep) the "not found" page.
  const passOn = () => {
    if (!request.headers.has(MISSING_HEADER)) return NextResponse.next();
    const clean = new Headers(request.headers);
    clean.delete(MISSING_HEADER);
    return NextResponse.next({ request: { headers: clean } });
  };
  const path = decoded.normalize("NFC").replace(/\/+$/, "");
  const slug = slugOf(path === "" ? undefined : path.slice(1).split("/"));
  const started = performance.now();
  let found: Awaited<ReturnType<typeof findAddress>>["entry"];
  let archive: Awaited<ReturnType<typeof findTermArchive>> = null;
  let moved: Awaited<ReturnType<typeof findAddress>>["redirect"] = null;
  let paged: Awaited<ReturnType<typeof listPages>> = null;
  let typeList: Awaited<ReturnType<typeof findAddress>>["typeList"] = null;
  let address: Awaited<ReturnType<typeof findAddress>>;
  let cdn: boolean;
  let maintenance: Awaited<ReturnType<typeof maintenanceSettings>>;
  let seo: Awaited<ReturnType<typeof seoSettings>>;
  let reading: Awaited<ReturnType<typeof readingRoutes>>;
  let hosts: string[];
  try {
    [address, cdn, maintenance, seo, reading, hosts] = await Promise.all([
      // The entry and the redirect in one round trip.
      findAddress(slug, path),
      cdnEnabled(),
      maintenanceSettings(),
      seoSettings(),
      readingRoutes(),
      styleHosts(),
      // The refreshes other server processes made since the last look, so a finished page this process keeps is not
      // served after a save made elsewhere (cache-handlers/shared-tags.cjs). Alongside the reads above: no extra wait.
      refreshSharedTags(),
    ]);
    found = address.entry;
    // Not an entry: it may be a category or tag archive. Only addresses of that shape cost a second read.
    if (!found) archive = await findTermArchive(slug);
    // Still nothing: it may be an old address that was redirected (a page that got a new address, or one set by hand).
    if (!found && !archive && path !== "") moved = address.redirect;
    // Still nothing: it may be a later page of a list ("page/2", "category/news/page/2"). Only addresses ending in
    // "page/<number>" cost a read, and a page past the last one is a 404 like any made-up address.
    // It may also be the list of a custom type ("shop" for the address prefix "shop/").
    if (!found && !archive && !moved && path !== "") typeList = address.typeList;
    const paging = !found && !archive && !moved && !typeList ? pagingOf(slug) : null;
    if (paging) paged = await listPages(paging.base, reading.perPage, reading);
  } catch (error) {
    // A new install has no site yet: the first visit goes to the setup wizard (installation guide, "First run").
    if (error instanceof Error && error.message === NO_SITE)
      return NextResponse.redirect(new URL("/admin/setup", request.url));
    throw error;
  }
  if (process.env["OKS_TEST"])
    ((globalThis as { __oksProxyMs?: number[] }).__oksProxyMs ??= []).push(
      performance.now() - started,
    );
  const visitor = visitorOf(request.cookies.getAll().map((c) => c.name));

  // When the owner asked search engines to stay away, every public answer says so (robots.txt says it too).
  const stayAway: Record<string, string> = seo.discourageIndexing
    ? { "x-robots-tag": "noindex, nofollow" }
    : {};
  // The policy of a public page: stylesheets only from the site itself and the hosts an administrator named (TH-49).
  const policy = { "content-security-policy": publicPolicy(styleSrcElemRule(hosts)) };
  const apply = (response: NextResponse, headers: Record<string, string>) => {
    for (const [name, value] of Object.entries({ ...policy, ...stayAway, ...headers }))
      response.headers.set(name, value);
    return response;
  };
  // Maintenance mode: visitors get the 503 page. Only a signed-in administrator sees the real site, and the session is
  // checked for real (a made-up cookie does not pass). The admin and the API are not behind this proxy, so the owner
  // can always sign in and turn the mode off.
  if (maintenance.enabled && !(visitor === "signed-in" && (await mayPassMaintenance(request))))
    return apply(maintenanceResponse(maintenance.message), { "x-robots-tag": "noindex" });
  // A preview ("/preview/<id>") is for someone with a preview link or a signed-in editor of that entry. Anyone else falls
  // through to the plain 404 below, so nobody learns that a draft exists. Never cached, never indexed, and the link is
  // not passed on to other sites in a Referer header.
  const preview = /^preview\/([^/]+)$/.exec(slug);
  if (
    preview &&
    (await mayPreview(request.headers, preview[1]!, request.nextUrl.searchParams.get("t")))
  )
    return apply(passOn(), {
      "x-robots-tag": "noindex, nofollow",
      "cache-control": PRIVATE,
      "referrer-policy": "no-referrer",
    });
  // The search page is a route of its own. Its answers depend on the query, so they carry no cache tags, and search
  // engines are told not to index them (spec 08, section 9).
  if (slug === "search")
    return apply(passOn(), { "x-robots-tag": "noindex", "cache-control": PRIVATE });
  // A visitor's request about their personal data (spec 18, section 5) and the link in its confirmation email are routes of their
  // own. They are never cached or indexed, and the link is not passed on to other sites in a Referer header.
  // The page a client opens from a guided link (spec 11, section 8) is a route of its own, kept just as private.
  if (
    slug === "privacy-request" ||
    /^privacy-request\/confirm\/[^/]+$/.test(slug) ||
    /^collect\/[^/]+$/.test(slug)
  )
    return apply(passOn(), {
      "x-robots-tag": "noindex, nofollow",
      "cache-control": PRIVATE,
      "referrer-policy": "no-referrer",
    });
  // The feed of a category ("category/news/feed.xml" and ".../atom.xml") is a route of its own; only a category that exists
  // gets through, anything else is the plain 404 below.
  const categoryFeed = /^category\/([^/]+)\/(?:feed|atom)\.xml$/.exec(slug);
  if (categoryFeed && (await findTermArchive(`category/${categoryFeed[1]}`)))
    return apply(passOn(), {});
  // Settings > Reading: the chosen home page's own address leads to "/" (one address per page), and "/" is always a page
  // when the home page shows the newest posts or a chosen page.
  if (reading.homeShows === "page" && reading.homeSlug !== "home" && slug === reading.homeSlug)
    return apply(NextResponse.redirect(new URL("/", request.url), 308), {});
  if (slug === "home" && (reading.homeShows === "posts" || reading.homeSlug !== "home")) {
    const tags = [`site:${await getSiteId()}`, "feed", ...MENU_TAGS];
    void trackView(request, "/", visitor);
    return apply(passOn(), pageHeaders({ cdn, visitor, tags }));
  }
  if (found) {
    const tags = [
      `site:${await getSiteId()}`,
      `entry:${found.id}`,
      `type:${found.type}`,
      ...MENU_TAGS,
    ];
    // A page that is shown is counted (spec 18, section 3): no cookie, and nothing that points to a person is kept.
    void trackView(request, path, visitor);
    return apply(passOn(), pageHeaders({ cdn, visitor, tags }));
  }
  if (archive) {
    const tags = [`site:${await getSiteId()}`, `term:${archive.id}`, ...MENU_TAGS];
    void trackView(request, path, visitor);
    return apply(passOn(), pageHeaders({ cdn, visitor, tags }));
  }
  if (typeList) {
    const tags = [
      `site:${await getSiteId()}`,
      `type:${typeList.key}`,
      "archive:posts",
      ...MENU_TAGS,
    ];
    void trackView(request, path, visitor);
    return apply(passOn(), pageHeaders({ cdn, visitor, tags }));
  }
  // The word in front of every post's address ("blog" of /blog/my-post) lists the newest posts when no posts page is
  // chosen (Settings > Reading). When the home page or a chosen page lists them, the word leads there (one address per
  // list). A published page at that address, or a redirect set by hand, comes first.
  if (!moved && reading.postsWord !== null && slug === reading.postsWord) {
    if (reading.postsAuto) {
      const tags = [`site:${await getSiteId()}`, "feed", ...MENU_TAGS];
      void trackView(request, path, visitor);
      return apply(passOn(), pageHeaders({ cdn, visitor, tags }));
    }
    const to = reading.homeShows === "posts" ? "/" : `/${reading.postsSlug ?? ""}`;
    return apply(NextResponse.redirect(new URL(to, request.url), 308), {});
  }
  const paging = pagingOf(slug);
  if (paging && paged) {
    // Page 1 is the list's own address: one address per page.
    if (paging.page === 1)
      return apply(NextResponse.redirect(new URL(pagePath(paging.base, 1), request.url), 308), {});
    if (paging.page <= paged.pages) {
      const tags = [
        `site:${await getSiteId()}`,
        ...(paged.archiveId
          ? [`term:${paged.archiveId}`, "archive:posts"]
          : paged.typeKey
            ? [`type:${paged.typeKey}`, "archive:posts"]
            : ["feed"]),
        ...MENU_TAGS,
      ];
      void trackView(request, path, visitor);
      return apply(passOn(), pageHeaders({ cdn, visitor, tags }));
    }
  }
  // A private page or post, at its own address, for a signed-in member who may read it (the session is checked for
  // real). It is drawn like a preview: never cached or indexed. Anyone else gets the same 404 as a made-up address.
  if (visitor === "signed-in") {
    const own = await privateEntryFor(request.headers, slug);
    if (own)
      return apply(NextResponse.rewrite(new URL(`/preview/${own}`, request.url)), {
        "x-robots-tag": "noindex, nofollow",
        "cache-control": PRIVATE,
        "referrer-policy": "no-referrer",
      });
  }
  if (moved) {
    // Go to the new address and keep the query string ("?utm_source=..."), then count the use (never slows the answer).
    const to = new URL(moved.to, request.url);
    if (moved.to.startsWith("/")) to.search = request.nextUrl.search;
    void countRedirectHit(getRunner(), moved.id).catch(() => undefined);
    return NextResponse.redirect(to, moved.status);
  }
  // The page for a missing address (step 340): the request goes on, marked, and the rewrite in the Next.js settings
  // (next.ts) sends it to app/oks-not-found, drawn in the theme's look with a 404. Not a rewrite here: Next.js may take
  // its own address for another server and fetch it over HTTP (see not-found-handler.ts). The headers are chosen here:
  // never indexed, cached as this visitor may be.
  const wanted = notFoundHeaders({ cdn, visitor })["cache-control"];
  const marked = new Headers(request.headers);
  marked.set(MISSING_HEADER, "1");
  return apply(NextResponse.next({ request: { headers: marked } }), {
    "x-robots-tag": "noindex",
    "cache-control": wanted ?? PRIVATE_PAGE,
  });
}

export const config = {
  matcher: [
    "/((?!api|admin|_next|robots.txt|sitemap.xml|feed.xml|atom.xml|not-found-handler|maintenance-handler|test-form|favicon.ico).*)",
  ],
};
