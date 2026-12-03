"use strict";
// The cache handler for 'use cache' (Next.js 16 `cacheHandlers`, see the Next.js documentation "cacheHandlers").
//
// - The cached pages are kept IN THIS PROCESS (a size-limited Map).
// - Which tags were refreshed, and when, is SHARED through a store (the database table `cache_tags`, decision D82),
//   so a publish made through one server process reaches every other process:
//     updateTags()  writes the event to the store,
//     refreshTags() reads the events written since the last look, before each request.
// A failing store never fails a request: the handler keeps the last tag state it knows and tells `onError`.
//
// `store` has two functions:
//   write(tags, { stale, expired }, now): record that these tags were refreshed (milliseconds; `stale` and `expired` may be null)
//   readSince(sinceMs): the events with updatedAt >= sinceMs, as { tag, stale, expired, updatedAt }

const OVERLAP_MS = 5000;

function streamFromBytes(bytes) {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

function createHandler({
  store,
  now = Date.now,
  maxEntries = 1000,
  onError = () => {},
  startedAt = now(),
  // Told every tag state this handler learns, so Next.js's own store of finished pages (which keeps its tag list in
  // each process) hears of a refresh made through another process too. See shared-tags.cjs.
  onTag = () => {},
} = {}) {
  /** @type {Map<string, any>} */
  const entries = new Map();
  const pending = new Map();
  /**
   * tag -> times in milliseconds:
   *   stale    the last refresh (a copy made before it is served once more while a new one is made)
   *   expired  the last moment the tag expired at once (a copy made before it is never served again)
   *   later    an expiry still to come (a refresh with a lifetime, such as "max"), and when it was set
   * An expiry to come never hides one that already happened: before step 263 both were one number, kept at its
   * largest, so after a "max" refresh (a year away) every "expire now" refresh was ignored and the old page was served once more.
   */
  const tagTimes = new Map();
  let cursor = startedAt - 60_000;

  const merge = (tag, stale, expired, at) => {
    const t = tagTimes.get(tag) ?? {};
    const before = { stale: t.stale ?? 0, expired: t.expired ?? 0 };
    if (stale != null) t.stale = Math.max(t.stale ?? 0, stale);
    if (expired != null) {
      if (expired <= at) t.expired = Math.max(t.expired ?? 0, expired);
      // The newest refresh decides the expiry to come, as in Next.js's own handler.
      else if (t.laterSetAt == null || at >= t.laterSetAt) {
        t.later = expired;
        t.laterSetAt = at;
      }
    }
    tagTimes.set(tag, t);
    // Next.js's store of finished pages hears of a refresh once, when this process first learns it, dated the moment it
    // learns it: a page this process made before then may have been made from data it had cached before the refresh
    // (it did not know yet), even if the page itself is newer than the refresh. Measured with two servers: dated by the
    // refresh, 1 save in 5 was never shown on the other server.
    const learned = now();
    const news = {
      ...((t.stale ?? 0) > before.stale ? { stale: Math.max(t.stale, learned) } : {}),
      ...((t.expired ?? 0) > before.expired ? { expired: Math.max(t.expired, learned) } : {}),
    };
    if (news.stale === undefined && news.expired === undefined) return;
    try {
      onTag(tag, news);
    } catch (e) {
      onError(e);
    }
  };
  /** The last expiry of the tag that has happened by `time`. */
  const expiredBy = (tag, time) => {
    const { expired = 0, later = 0 } = tagTimes.get(tag) ?? {};
    return Math.max(expired, later <= time ? later : 0);
  };

  return {
    // Soft tags (from revalidatePath) reach us through getExpiration(), which Next.js asks for itself.
    async get(cacheKey) {
      const wait = pending.get(cacheKey);
      if (wait) await wait;
      const entry = entries.get(cacheKey);
      if (!entry) return undefined;
      // Most recently used goes last, so the oldest is first in line to be dropped.
      entries.delete(cacheKey);
      entries.set(cacheKey, entry);
      let revalidate = entry.revalidate;
      const time = now();
      for (const tag of entry.tags) {
        if (expiredBy(tag, time) > entry.timestamp) return undefined;
        if ((tagTimes.get(tag)?.stale ?? 0) > entry.timestamp) revalidate = -1;
      }
      return { ...entry, revalidate, value: streamFromBytes(entry.value) };
    },

    async set(cacheKey, pendingEntry) {
      let done;
      pending.set(cacheKey, new Promise((resolve) => (done = resolve)));
      try {
        const entry = await pendingEntry;
        // Keep the bytes, never the stream: the stream holds the request that made it.
        const value = new Uint8Array(await new Response(entry.value).arrayBuffer());
        entries.delete(cacheKey);
        entries.set(cacheKey, { ...entry, value });
        while (entries.size > maxEntries) entries.delete(entries.keys().next().value);
      } catch (e) {
        onError(e); // an incomplete value is dropped; the next request renders again
      } finally {
        done();
        pending.delete(cacheKey);
      }
    },

    async refreshTags() {
      try {
        const events = await store.readSince(cursor - OVERLAP_MS);
        for (const e of events) {
          merge(e.tag, e.stale, e.expired, e.updatedAt);
          if (e.updatedAt > cursor) cursor = e.updatedAt;
        }
      } catch (e) {
        onError(e); // keep serving with the tag state this process already knows
      }
    },

    async getExpiration(tags) {
      const time = now();
      return Math.max(...tags.map((tag) => expiredBy(tag, time)), 0);
    },

    async updateTags(tags, durations) {
      const t = now();
      const stale = durations ? t : null;
      const expired = durations
        ? durations.expire !== undefined
          ? t + durations.expire * 1000
          : null
        : t;
      for (const tag of tags) merge(tag, stale, expired, t);
      try {
        // The shared table keeps one expiry per tag: only one that has happened is written, so an expiry to come can
        // never hide it from the other processes (they treat such a refresh as "stale", which is what it means until then).
        await store.write(
          tags,
          { stale, expired: expired != null && expired <= t ? expired : null },
          t,
        );
      } catch (e) {
        onError(e); // this process still knows; the others will learn when the store is back and the tag is refreshed again
      }
    },
  };
}

module.exports = { createHandler };
