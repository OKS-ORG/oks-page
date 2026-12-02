"use strict";
// Loaded by Next.js (next.config.mjs, `cacheHandlers.default`).
const { createHandler } = require("./create-handler.cjs");
const { dbStore } = require("./db-store.cjs");

const handler = createHandler({
  store: dbStore(),
  onError: (e) => console.error("[oks cache] " + (e && e.message ? e.message : e)),
});

// The site's own code marks tags out of date through this same handler while the request is still running
// (refresh-cache.ts): Next.js applies a route handler's revalidateTag only after the answer has gone, so a page opened at
// once after a save could still be the old one.
globalThis[Symbol.for("oks.cache-handler")] = handler;

module.exports = handler;
