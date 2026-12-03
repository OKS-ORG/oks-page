"use strict";
// Loaded by Next.js (next.config.mjs, `cacheHandlers.default`).
const { createHandler } = require("./create-handler.cjs");
const { dbStore } = require("./db-store.cjs");
const { nextTagsManifest, widenRefreshes } = require("./widen-refreshes.cjs");

// Next.js fills its own list of refreshed tags only with refreshes made in this process, so a save made through another
// server process would never reach the pages this one keeps. Every tag state the shared handler learns goes in too.
const manifest = nextTagsManifest();
const readPlain = manifest ? widenRefreshes(manifest) : null;

const handler = createHandler({
  store: dbStore(),
  onError: (e) => console.error("[oks cache] " + (e && e.message ? e.message : e)),
  onTag: (tag, { stale, expired }) => {
    if (!manifest) return;
    const known = readPlain(tag) ?? {};
    // An expiry still to come (Next.js writes one for a "max" refresh, a year away) never hides one that has happened.
    const past = known.expired != null && known.expired <= Date.now() ? known.expired : 0;
    manifest.set(tag, {
      ...known,
      ...(stale != null ? { stale: Math.max(known.stale ?? 0, stale) } : {}),
      ...(expired != null ? { expired: Math.max(past, expired) } : {}),
    });
  },
});

// The site's own code marks tags out of date through this same handler while the request is still running
// (refresh-cache.ts): Next.js applies a route handler's revalidateTag only after the answer has gone, so a page opened at
// once after a save could still be the old one. The request proxy asks it for the refreshes other processes made
// before each page (proxy.ts), because Next.js asks only when it makes a page, not when it serves a kept one.
globalThis[Symbol.for("oks.cache-handler")] = handler;

module.exports = handler;
