// The data module for the server build: answers are kept in the Next.js cache, tagged so a publish can refresh
// exactly the pages that changed. Pages import this as "@data"; the export build swaps in `export.ts`.
import { cacheTag } from "next/cache";
import { connection } from "next/server";
import type { PageFacts, PublicMenuItem, ThemeLayouts } from "@oks-page/core";
import { slugTag } from "../cache-tags";
import {
  loadComments,
  loadPostsPage,
  loadPublishedEntry,
  loadReading,
  loadSiteInfo,
  loadLatestPosts,
  loadLook,
  loadMenuCards,
  loadSiteMenu,
  loadTermArchive,
  loadTermList,
  loadThemeLayouts,
  loadEntryFacts,
  loadPicture,
  loadTypeList,
  slugOf,
} from "./entries";
import type { ReadingRoutes } from "@oks-page/core";
import type {
  EntryView,
  Look,
  MenuCard,
  PostsPage,
  PostSummary,
  SiteInfo,
  TermArchive,
  TermList,
  TypeList,
} from "./types";

export { slugOf };
export type {
  EntryView,
  Look,
  MenuCard,
  PostsPage,
  PostSummary,
  ReadingRoutes,
  SiteInfo,
  TermArchive,
  TermList,
  TypeList,
};

/** Where the home page and the posts page are. Tagged `settings` and `menus` (a page's address or status changes it). */
export async function getReading(): Promise<ReadingRoutes> {
  "use cache";
  cacheTag("site", "settings", "menus");
  return loadReading();
}

/** One page of the newest posts, for the home page or the posts page. Tagged "feed": every change to a post refreshes it. */
export async function getPostsPage(perPage: number, page: number): Promise<PostsPage> {
  "use cache";
  cacheTag("site", "feed");
  return loadPostsPage(perPage, page);
}

/** The site's name and tagline, for every page's title and tags. Tagged `settings`: refreshed when they are saved. */
export async function getSiteInfo(): Promise<SiteInfo> {
  "use cache";
  cacheTag("site", "settings");
  return loadSiteInfo();
}

/** The look (the theme in use, colors, fonts, logo). Tagged "theme": refreshed when the look or the theme changes. */
export async function getLook(): Promise<Look> {
  "use cache";
  cacheTag("site", "theme", "settings");
  return loadLook();
}

/** The layouts of the theme in use. Tagged "theme": refreshed when a theme is used, updated or rolled back. */
/** One picture of the library (the preview's featured picture). Never cached: the preview shows the saved state. */
export async function getPicture(id: string) {
  return loadPicture(id);
}

/** An entry's categories, tags and writer, for the rules of Site parts. Tagged "feed" like the posts. */
export async function getPageFacts(id: string): Promise<PageFacts> {
  "use cache";
  cacheTag("site", "feed");
  return loadEntryFacts(id);
}

export async function getThemeLayouts(): Promise<ThemeLayouts | null> {
  "use cache";
  cacheTag("site", "theme");
  return loadThemeLayouts();
}

/**
 * The page for a missing address is made when a visitor asks for one, never while the site is built (there is no
 * database then): Next.js draws a "not found" page at build time too.
 */
export async function forVisitor(): Promise<void> {
  await connection();
}

/**
 * The cards of the page for a missing address: a menu's pages with their pictures (step 340). Refreshed with the menus,
 * the settings, the posts (a link to the list shows the newest one) and each page a card shows.
 */
export async function getMenuCards(place: string): Promise<MenuCard[]> {
  "use cache";
  cacheTag("site", "menus", `menu:${place}`, "settings", "feed");
  const cards = await loadMenuCards(await loadSiteMenu(place));
  for (const card of cards) if (card.slug) cacheTag(slugTag(card.slug));
  return cards;
}

/** The newest posts, for a theme's list of latest posts. Tagged "feed": every change to a post refreshes it. */
export async function getLatestPosts(): Promise<PostSummary[]> {
  "use cache";
  cacheTag("site", "feed");
  return loadLatestPosts();
}

// Test builds count how often a page is really read from the database.
const loads = globalThis as typeof globalThis & { __oksLoads?: Record<string, number> };
const count = (key: string) => {
  if (process.env["OKS_TEST"])
    (loads.__oksLoads ??= {})[key] = ((loads.__oksLoads ??= {})[key] ?? 0) + 1;
};

export async function getPublishedEntry(slug: string): Promise<EntryView | null> {
  "use cache";
  // The page draws the blocks of plugins when it is shown, so a plugin that changes is seen at once (tag "plugins").
  cacheTag("site", "plugins", slugTag(slug));
  count(`entry:${slug}`);
  const entry = await loadPublishedEntry(slug);
  if (entry) {
    cacheTag(`entry:${entry.id}`);
    // A page that links to other entries is made fresh when one of them changes (one that is trashed, say).
    for (const link of entry.links) cacheTag(`entry:${link.id}`);
  }
  return entry;
}

/**
 * The header or footer menu. Tagged `menus` (refreshed whenever a menu, a page's address or status, or a term changes)
 * and `menu:<place>`.
 */
/** The approved comments of one post. Tagged with the entry, so approving a comment refreshes the post. */
export async function getComments(entryId: string) {
  "use cache";
  cacheTag("site", "settings", `entry:${entryId}`);
  return loadComments(entryId);
}

export async function getSiteMenu(place: string): Promise<PublicMenuItem[]> {
  "use cache";
  cacheTag("site", "menus", `menu:${place}`);
  count(`menu:${place}`);
  return loadSiteMenu(place);
}

/** One page of a category or tag archive ("category/travel"). Refreshed whenever a post or a term changes (tag "archive:posts"). */
export async function getTermArchive(
  slug: string,
  perPage = 10,
  page = 1,
): Promise<TermArchive | null> {
  "use cache";
  cacheTag("site", "archive:posts");
  count(`archive:${slug}`);
  const archive = await loadTermArchive(slug, perPage, page);
  if (archive) cacheTag(`term:${archive.id}`);
  return archive;
}

/** One page of the list of a custom type ("shop"). Refreshed whenever an entry changes (tag "archive:posts"). */
export async function getTypeList(base: string, perPage = 10, page = 1): Promise<TypeList | null> {
  "use cache";
  cacheTag("site", "archive:posts");
  count(`type-list:${base}`);
  return loadTypeList(base, perPage, page);
}

/** The categories or tags that hold published posts (step 342), for a theme's lists. */
export async function getTermList(kind: "category" | "tag"): Promise<TermList> {
  "use cache";
  cacheTag("site", "feed", "archive:posts", "settings");
  return loadTermList(kind);
}
