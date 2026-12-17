// The data module for the export build (static mode): no cache, read once while the files are made.
import type { PageFacts, PublicMenuItem, ThemeLayouts } from "@oks-page/core";
import {
  listPages,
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
  loadTypeList,
  loadThemeLayouts,
  loadEntryFacts,
  loadPicture,
  slugOf,
} from "./entries";
import type { ReadingRoutes } from "@oks-page/core";
import { pagePath } from "../paging";
import type {
  EntryView,
  Look,
  MenuCard,
  PostsPage,
  PostSummary,
  SiteInfo,
  TermArchive,
  TermList,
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
};

/** The export build has its database while it runs, so 404.html is made then. */
export async function forVisitor(): Promise<void> {}

/** The cards of the page for a missing address (404.html): a menu's pages with their pictures (step 340). */
export async function getMenuCards(place: string): Promise<MenuCard[]> {
  return loadMenuCards(await loadSiteMenu(place));
}

export async function getReading(): Promise<ReadingRoutes> {
  return loadReading();
}

export async function getPostsPage(perPage: number, page: number): Promise<PostsPage> {
  return loadPostsPage(perPage, page);
}

export async function getSiteInfo(): Promise<SiteInfo> {
  return loadSiteInfo();
}

export async function getLook(): Promise<Look> {
  // A static host has nothing to answer `/site-style/...`, so the page carries the CSS itself.
  return { ...(await loadLook()), cssUrl: null, styleFiles: false };
}

export async function getPicture(id: string) {
  return loadPicture(id);
}

export async function getPageFacts(id: string): Promise<PageFacts> {
  return loadEntryFacts(id);
}

export async function getThemeLayouts(): Promise<ThemeLayouts | null> {
  return loadThemeLayouts();
}

export async function getLatestPosts(): Promise<PostSummary[]> {
  return loadLatestPosts();
}

export async function getPublishedEntry(slug: string): Promise<EntryView | null> {
  const entry = await loadPublishedEntry(slug);
  if (!entry || !entry.pageStyle.link) return entry;
  // A static host has nothing to answer `/page-style/...`, so the page carries its CSS itself.
  const { css, link } = entry.pageStyle;
  return { ...entry, html: `<style>${css}</style>${entry.html.slice(link.length)}` };
}

import { listArchiveSlugs, listPublishedSlugs, listTypeListSlugs } from "./entries";

/** A static site has nothing to receive comments, so it shows none. */
export async function getComments(entryId: string) {
  void entryId;
  return {
    enabled: false,
    hold: "all" as "none" | "links" | "all",
    comments: [] as {
      id: string;
      parentId: string | null;
      name: string;
      content: string;
      createdAt: string;
      byAuthor: boolean;
    }[],
  };
}

export async function getSiteMenu(place: string): Promise<PublicMenuItem[]> {
  return loadSiteMenu(place);
}

export async function getTermArchive(
  slug: string,
  perPage = 10,
  page = 1,
): Promise<TermArchive | null> {
  return loadTermArchive(slug, perPage, page);
}

export async function getTypeList(base: string, perPage = 10, page = 1) {
  return loadTypeList(base, perPage, page);
}

/** The pages to write, as the route parameters of `[[...slug]]`: "home" is the empty list (the front page). */
export async function allSlugParams(): Promise<{ slug: string[] }[]> {
  const slugs = [...(await listPublishedSlugs())];
  // A term whose address is also an entry's address shows the entry, so it is not written twice.
  for (const archive of await listArchiveSlugs()) if (!slugs.includes(archive)) slugs.push(archive);
  // The list of each custom type ("shop" for the prefix "shop/").
  const typeLists = await listTypeListSlugs();
  for (const list of typeLists) if (!slugs.includes(list)) slugs.push(list);
  // The home page shows the newest posts, or a chosen page: "/" is written either way.
  if (!slugs.includes("home")) slugs.push("home");
  // The later pages of every list: the newest posts, the posts page and each archive.
  const reading = await loadReading();
  // The newest posts at the posts' word ("blog") when no posts page is chosen.
  if (reading.postsAuto && reading.postsSlug && !slugs.includes(reading.postsSlug))
    slugs.push(reading.postsSlug);
  for (const list of [
    "home",
    ...(reading.postsSlug ? [reading.postsSlug] : []),
    ...(await listArchiveSlugs()),
    ...typeLists,
  ]) {
    const info = await listPages(list, reading.perPage, reading);
    for (let page = 2; page <= (info?.pages ?? 1); page++) {
      const address = pagePath(list, page).slice(1);
      // An entry that has the address of a later page shows the entry, so it is not written twice.
      if (!slugs.includes(address)) slugs.push(address);
    }
  }
  return slugs.map((s) => ({ slug: s === "home" ? [] : s.split("/") }));
}

/** The categories or tags that hold published posts (step 342), for a theme's lists. */
export async function getTermList(kind: "category" | "tag"): Promise<TermList> {
  return loadTermList(kind);
}
