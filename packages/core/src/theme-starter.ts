// A theme's sample pages (spec 05, section 17.3): added only when the owner ticks the box, only as drafts, and never over
// a page that exists (each one gets its own new address). The person who adds them needs to be allowed to add that kind of
// page; a page they may not add is left out. Every page goes through the same block checks as any save. The theme's
// photos the pages name are copied into Media first (step 339), and a sample post gets its card picture.
import type { SqlRunner } from "@oks-page/db";
import { createDraft, saveContent, type Actor } from "./content.js";
import { setEntryCard } from "./entry-card.js";
import type { ThemeLayout } from "./theme-package.js";
import { placeThemePhotos, type PlacedStarterPage, type ThemePhotos } from "./theme-photos.js";

/** Adds the sample pages as drafts and returns how many were added. */
/**
 * A theme's sample pages for a site made for this purpose (step 346): those for every site and those for this purpose,
 * where a page made for the purpose takes the place of the one for every site it stands in for ("as").
 */
/** Which samples the site gets: what it is for when setup asked ("What is it for?"); else "business", the full set. */
export async function sitePurpose(runner: SqlRunner, siteId: string): Promise<string> {
  const [row] = (await runner.all(
    `select "value" from "settings" where "site_id" = ? and "key" = 'samples'`,
    [siteId],
  )) as { value: unknown }[];
  return settingText(row?.value) ?? "business";
}

/** A setting that holds a word: SQLite gives it as JSON text ('"blog"'), PostgreSQL already parsed ("blog"). */
export function settingText(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return typeof value === "string" ? value : null;
  } catch {
    return raw;
  }
}

export function startersFor(pages: ThemeLayout[], purpose: string): ThemeLayout[] {
  const fits = pages.filter((p) => !p.for || p.for.length === 0 || p.for.includes(purpose));
  const replaced = new Set(
    fits.filter((p) => p.for && p.for.length > 0).map((p) => p.as ?? p.name),
  );
  return fits.filter((p) => (p.for && p.for.length > 0) || !replaced.has(p.as ?? p.name));
}

export async function addStarterPages(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  pages: ThemeLayout[],
  photos?: ThemePhotos,
): Promise<number> {
  const placed: PlacedStarterPage[] = photos
    ? await placeThemePhotos(runner, actor, siteId, pages, photos)
    : pages;
  let added = 0;
  for (const page of placed) {
    const type = page.type === "post" ? "post" : "page";
    const made = await createDraft(runner, actor, siteId, { type, title: page.title });
    if (!made.ok) continue;
    const saved = await saveContent(runner, actor, siteId, made.id, {
      title: page.title,
      slugPart: made.slug.slice(made.slug.lastIndexOf("/") + 1),
      status: "draft",
      blocks: page.blocks,
      revision: made.revision,
    });
    if (!saved.ok) continue;
    added++;
    if (page.pictureId || page.excerpt)
      await setEntryCard(runner, actor, siteId, made.id, {
        ...(page.pictureId ? { picture: page.pictureId, pictureJustAdded: true } : {}),
        ...(page.excerpt ? { excerpt: page.excerpt } : {}),
      });
  }
  return added;
}
