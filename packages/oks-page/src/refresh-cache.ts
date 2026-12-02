// After a save the public pages that show the entry are made fresh at once (decision D82: tags, not time).
import { revalidateTag } from "next/cache";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { executeRevalidates } from "next/dist/server/revalidation-utils";
import { slugTag } from "./cache-tags";
import { forgetSearchIndex } from "./search-index";

type TagHandler = { updateTags(tags: string[], durations?: { expire?: number }): Promise<void> };
type Pending = { tag: string };
const HANDLER = Symbol.for("oks.cache-handler");
let warned = false;

/**
 * Marks the tags out of date now. Next.js applies a route handler's `revalidateTag` only after the answer has been sent,
 * so a visitor (or the editor's own preview) opening the page at once could still get the old copy: under load the next
 * request can come before that late step. So the refresh Next.js has noted for these tags is applied here, inside the
 * request, with Next.js's own function: the cache handlers (ours: cache-handlers/shared-tags.cjs) and Next.js's store of
 * finished pages both learn it before the answer goes. Tested by SEO-04. If a later Next.js moves those internals, the
 * site's own handler is still told at once, and Next.js applies the rest after the answer, as it used to.
 */
export function refreshTags(...tags: string[]): void {
  if (tags.length === 0) return;
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  try {
    const store = workAsyncStorage.getStore() as
      | (Parameters<typeof executeRevalidates>[0] & { pendingRevalidatedTags?: Pending[] })
      | undefined;
    if (store?.pendingRevalidatedTags) {
      const mine = new Set(tags);
      const now = store.pendingRevalidatedTags.filter((p) => mine.has(p.tag));
      // Taken off Next.js's list, so the step after the answer does not write them a second time.
      store.pendingRevalidatedTags = store.pendingRevalidatedTags.filter((p) => !mine.has(p.tag));
      // The marks are made before the first wait inside; the shared table is written in the background.
      const done = executeRevalidates(store, {
        pendingRevalidatedTags: now as never,
        pendingRevalidates: {},
        pendingRevalidateWrites: [],
      });
      if (done) void done.catch((error: unknown) => console.error("[oks cache]", error));
      return;
    }
  } catch (error) {
    if (!warned) {
      warned = true;
      console.error(
        "[oks cache] Could not apply a refresh at once; it follows after the answer.",
        error,
      );
    }
  }
  const handler = (globalThis as Record<symbol, TagHandler | undefined>)[HANDLER];
  if (handler) void handler.updateTags(tags, { expire: 0 });
}

/** The header and footer menus on every page: a changed menu is shown on the next visit. */
export function refreshMenus(): void {
  refreshTags("menus");
}

/**
 * The category and tag archives list posts and show term names, and the menus point at pages and terms by their
 * current address, so any change to a post or a term refreshes both.
 */
export function refreshArchives(): void {
  // The archives; the sitemap lists every published address and the archives that have posts; the feeds hold the
  // newest posts with their text.
  refreshTags("archive:posts", "sitemap", "feed");
  refreshMenus();
  // The search index holds titles, texts and term names too: this process builds it again at the next search.
  forgetSearchIndex();
}

/** A plugin was added, switched on or off, or removed: the pages that show its blocks are made fresh. */
export function refreshPlugins(): void {
  refreshTags("plugins");
}

export function refreshEntry(id: string, ...slugs: string[]): void {
  refreshTags(`entry:${id}`, ...[...new Set(slugs)].map(slugTag));
  refreshArchives();
}
