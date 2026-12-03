"use strict";
// Next.js dates a finished page when it has finished storing it, which can be a few milliseconds after the answer has
// gone. A save that lands in between (a visitor's page is still being stored when the owner presses Save) is then older
// than the page, so the page counts as fresh although it was made from the old content.
//
// So an expiry is read as a little later than it was: for WINDOW_MS after it, as "now" (every page kept so far is out
// of date, and is made again on its next visit); after that, as the end of the window. A page stored in that window is
// made once more than needed. Expiries still to come (a refresh with a lifetime) are left as they are.
const { AsyncLocalStorage } = require("node:async_hooks");

const WINDOW_MS = 1000;
/**
 * Set while Next.js's own file store looks a page up (page-store.cjs): it is told of no expiry there. One for the
 * process: Next.js bundles page-store.cjs and loads shared-tags.cjs as it is, so this file is loaded twice.
 */
const lookingUp = (globalThis[Symbol.for("oks.page-lookup")] ??= new AsyncLocalStorage());

/** The refreshed moment as read: `at` until it has happened, then the later of now and the window's end, whichever is first. */
function widened(at, now, windowMs = WINDOW_MS) {
  if (typeof at !== "number" || at > now) return at;
  return Math.min(now, at + windowMs);
}

/**
 * Makes every read of Next.js's tag list (a Map of tag -> { stale, expired }) return the widened times. Returns the
 * plain reader, for code that writes the list and must not store a widened time as a real one.
 */
function widenRefreshes(manifest, { now = Date.now, windowMs = WINDOW_MS } = {}) {
  if (manifest[PLAIN]) return manifest[PLAIN];
  const raw = manifest.get.bind(manifest);
  manifest[PLAIN] = raw;
  manifest.get = (tag) => {
    const entry = raw(tag);
    if (!entry) return entry;
    const time = now();
    const { expired, ...rest } = entry;
    // Only an expiry is widened. A page that is merely "stale" is served once more while a new one is made in the
    // background; widened, every visit for a second would start such a page, and a save landing meanwhile would be
    // answered with one of them.
    return {
      ...rest,
      ...(expired !== undefined && !lookingUp.getStore()
        ? { expired: widened(expired, time, windowMs) }
        : {}),
    };
  };
  return raw;
}

const PLAIN = Symbol.for("oks.plain-tag-reader");

/**
 * Next.js's own list of refreshed tags, which its store of finished pages checks before serving one, widened as above.
 * It lives in each process. Null when a later Next.js moves it: pages are then kept as Next.js decides.
 */
function nextTagsManifest() {
  try {
    const path = require.resolve("next/dist/server/lib/incremental-cache/tags-manifest.external", {
      paths: [process.cwd()],
    });
    const manifest = require(path).tagsManifest ?? null;
    if (manifest) widenRefreshes(manifest);
    return manifest;
  } catch {
    return null;
  }
}

module.exports = { widenRefreshes, widened, lookingUp, nextTagsManifest, WINDOW_MS };
