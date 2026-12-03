"use strict";
// Next.js's store of finished pages (next.config `cacheHandler`): Next.js's own file store, with two changes. Both keep
// Next.js from making a page in the background, because a visit that comes while such a page is being made is given it
// when it is done, and it was made from the content as it was before any save made meanwhile (measured: the visit after
// almost every second quick save, and after every save following a first visit, showed the old page).
//
// 1. A page a save made out of date: Next.js's file store answers "no such page", and Next.js sends a stand-in page and
//    makes the page to keep in the background. Here it is handed over marked "out of date" (lastModified -1) instead,
//    and Next.js makes the new page while the visitor waits.
// 2. An address not kept yet: Next.js would do the same with its stand-in page. Here the stand-in page is handed over
//    as this address's page, marked "out of date", so the page is made while the visitor waits too.
//
// Next.js bundles this file, so its own modules are named plainly (the ".external" one stays shared with Next.js).
const FileSystemCache = require("next/dist/server/lib/incremental-cache/file-system-cache").default;
const {
  areTagsExpired,
  tagsManifest,
} = require("next/dist/server/lib/incremental-cache/tags-manifest.external");
const { lookingUp, widenRefreshes } = require("./widen-refreshes.cjs");

widenRefreshes(tagsManifest); // from the first page on (shared-tags.cjs may load later)
const TAGS_HEADER = "x-next-cache-tags";
/** "…/$/about" → "…/$/[[...slug]]": the key of the route's stand-in page, next to the key of one of its addresses. */
const STAND_IN = (key) => key.replace(/\/\$\/.*$/, "/$/[[...slug]]");
const OUT_OF_DATE = (data) => ({ ...data, lastModified: -1 });

class PageStore extends FileSystemCache {
  async get(key, ctx, ...rest) {
    const data = await lookingUp.run(true, () => super.get(key, ctx, ...rest));
    if (!data) {
      if (ctx?.kind !== "APP_PAGE" || ctx.isFallback || typeof key !== "string") return data;
      const standIn = STAND_IN(key);
      if (standIn === key || !key.includes("/$/")) return data;
      const shell = await lookingUp.run(true, () => super.get(standIn, ctx, ...rest));
      return shell?.value?.kind === "APP_PAGE" ? OUT_OF_DATE(shell) : data;
    }
    const kind = data.value?.kind;
    if (kind !== "APP_PAGE" && kind !== "APP_ROUTE") return data;
    const tags = data.value.headers?.[TAGS_HEADER];
    if (typeof tags !== "string" || !areTagsExpired(tags.split(","), data.lastModified))
      return data;
    return OUT_OF_DATE(data);
  }
}

module.exports = PageStore;
