// `withOksPage(config)`: the Next.js settings a project of this package needs, added to the project's own config.
// Loaded by Node when Next.js reads next.config.mjs, so it imports only csp.ts and headers.ts, which import nothing.
import type { NextConfig } from "next";
import { BASE_POLICY, HSTS } from "./csp.js";
import { MISSING_HEADER } from "./headers.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// The package's own name, read from its package.json, so the product name is written in one place (D84).
const { name, version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { name: string; version: string };

const unique = <T>(list: T[]): T[] => [...new Set(list)];

/**
 * The rules every page and API answer carries (spec 05, section 5; step one of the content security policy). They
 * decide where a page may be framed, which address it is based on, where its forms may send data and that no plug-in
 * object runs: none of them needs a decision about scripts or styles, so they cannot break a page. The rule about
 * stylesheets (TH-49, ADR 0038) depends on a setting, so the proxy adds it for public pages (proxy.ts). Scripts come
 * only from the site itself (csp.ts, step 285), and a browser that reached the site over HTTPS keeps to HTTPS. Files
 * under /uploads and /fonts set their own, stricter policy and are left out.
 */
export const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: BASE_POLICY },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: HSTS },
];

/** Where the proxy runs: the matcher of a project's proxy.ts (the addresses it leaves alone are never marked). */
export const PROXY_PATHS =
  "(?!api|admin|_next|robots.txt|sitemap.xml|feed.xml|atom.xml|not-found-handler|maintenance-handler|test-form|uploads|fonts|site-style|page-style|favicon.ico)";

/** A request the proxy marked as missing is shown the page for a missing address (step 340). */
export const MISSING_REWRITE = {
  source: `/:path(${PROXY_PATHS}.*)`,
  has: [{ type: "header" as const, key: MISSING_HEADER, value: "1" }],
  destination: "/oks-not-found",
};

export function withOksPage(config: NextConfig = {}): NextConfig {
  // OKS_BUILD=export builds the public pages as plain files (static mode). The data module is the one file that differs.
  const exportBuild = process.env["OKS_BUILD"] === "export";
  const own = config as Record<string, unknown>;
  const turbopack = (config.turbopack ?? {}) as { resolveAlias?: Record<string, unknown> };
  const headers = config.headers;
  const rewrites = config.rewrites;
  return {
    // Cache components cannot be used with output: export (Next.js 16.4: "PPR cannot be enabled in export mode"), so
    // the export build turns them off; its data module does no caching anyway.
    // New projects should turn cacheComponents and partialPrefetching on together (Next.js 16.4 notice).
    ...(exportBuild ? {} : { cacheComponents: true, partialPrefetching: true }),
    poweredByHeader: false,
    // Next.js's development badge sits at the bottom left by default, on top of the admin's account button (the only way
    // to sign out). At the bottom right it covers nothing: the save bar of a settings screen moves up while it is there
    // (base.css). A project's own choice still wins.
    devIndicators: { position: "bottom-right" as const },
    // A static host has no image optimizer: images are plain files made at upload (spec 09, ST-07).
    ...(exportBuild ? { output: "export" as const, images: { unoptimized: true } } : {}),
    // Pages are kept in each process; "which tags changed" is shared through the database (decision D82).
    ...(exportBuild
      ? {}
      : {
          cacheHandlers: {
            default: fileURLToPath(new URL("../cache-handlers/shared-tags.cjs", import.meta.url)),
          },
          // Finished pages: Next.js's own store, but a page a save made out of date is made again while the visitor waits.
          cacheHandler: fileURLToPath(new URL("../cache-handlers/page-store.cjs", import.meta.url)),
        }),
    ...config,
    // Next.js 16.4 checks in development that every screen can show without waiting for the server, and reports each
    // one that cannot as an error, with the red badge. Every admin screen depends on who is signed in, so it waits by
    // design (and shows its outline meanwhile): only screens that ask for the check (`export const instant`) get it.
    experimental: {
      // A screen fetched ahead (the pointer on its link) is used for 30 seconds, the shortest Next.js allows; a save
      // fetches everything again.
      staleTimes: { static: 30 },
      ...config.experimental,
      instantInsights: {
        validationLevel: "manual-warning",
        ...(config.experimental as { instantInsights?: object } | undefined)?.instantInsights,
      },
    } as NonNullable<NextConfig["experimental"]>,
    // The admin footer shows these; OKS_STATIC tells the website's links that a static export has no server to ask.
    env: {
      ...config.env,
      OKS_PRODUCT: name,
      OKS_VERSION: version,
      OKS_STATIC: exportBuild ? "1" : "",
    },
    // A request the proxy marked as an address the site does not have goes to the page for it (step 340), inside the
    // server. Only where the proxy runs (the project's proxy matcher), so the mark is always the proxy's own.
    ...(exportBuild
      ? {}
      : {
          async rewrites() {
            const theirs = rewrites ? await rewrites() : [];
            const list = Array.isArray(theirs) ? { afterFiles: theirs } : theirs;
            return {
              beforeFiles: [MISSING_REWRITE, ...(list.beforeFiles ?? [])],
              afterFiles: list.afterFiles ?? [],
              fallback: list.fallback ?? [],
            };
          },
        }),
    // The admin and the API are for one person at a time: a CDN never stores them (decision D81). Not in an export.
    ...(exportBuild
      ? {}
      : {
          async headers() {
            const mine = ["/admin/:path*", "/api/:path*"].map((source) => ({
              source,
              headers: [{ key: "Cache-Control", value: "private, no-store" }],
            }));
            const everywhere = {
              source: "/((?!uploads/|fonts/|_next/).*)",
              headers: SECURITY_HEADERS,
            };
            return [everywhere, ...mine, ...(headers ? await headers() : [])];
          },
        }),
    // The database drivers are native or Node-only, so they are not bundled. The package is compiled code in
    // node_modules: Next.js must transpile it, or the build fails with "Cannot read properties of null (reading 'useContext')".
    serverExternalPackages: unique([
      ...((own["serverExternalPackages"] as string[] | undefined) ?? []),
      "better-sqlite3",
      "pg",
      "@oks-page/sandbox",
      "workerd",
      "ssh2",
      "sharp",
      "jsdom",
    ]),
    transpilePackages: unique([...(config.transpilePackages ?? []), name]),
    turbopack: {
      ...turbopack,
      resolveAlias: {
        ...turbopack.resolveAlias,
        "@data": exportBuild ? `${name}/data/export` : `${name}/data/server`,
      },
    },
  };
}
