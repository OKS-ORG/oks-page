// A theme's sample pages may show the theme's own photos (step 339). A block names one as `/uploads/theme-photos/<file>`
// for the file `assets/<file>` in the theme package, and a sample post may name one as its card picture ("picture" in its
// file). When the samples are added, each photo is copied into Media once, so the owner finds it there and can describe
// or replace it like any upload, and the addresses are pointed at the copy. A photo the theme does not hold, or one that
// cannot be stored, is left out: its address becomes empty and the block draws nothing for it.
import type { Block } from "@oks-page/content-safety";
import type { SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";
import { uploadMedia, type MediaContext } from "./media.js";
import type { ThemeLayout } from "./theme-package.js";
import { THEME_PHOTO_PREFIX, themePhotoName } from "./theme-photo-name.js";

export { THEME_PHOTO_PREFIX, themePhotoName };

/** Reads a photo of the theme by its file name in `assets/`; null when the theme has no such file. */
export type ThemePhotoReader = (file: string) => Promise<Uint8Array | null>;

/** Where the photos go: the site's Media and a way to read them from the theme. */
export interface ThemePhotos {
  media: MediaContext;
  read: ThemePhotoReader;
}

export interface PlacedStarterPage extends ThemeLayout {
  /** The Media id of a sample post's card picture, once copied. */
  pictureId?: string;
}

/** Copies the photos the sample pages name into Media (each one once) and points the pages at the copies. */
export async function placeThemePhotos(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  pages: ThemeLayout[],
  photos: ThemePhotos,
): Promise<PlacedStarterPage[]> {
  const copies = new Map<string, Promise<{ id: string; url: string } | null>>();
  const copy = (file: string) => {
    let made = copies.get(file);
    if (!made) {
      made = (async () => {
        try {
          const bytes = await photos.read(file);
          if (!bytes) return null;
          const uploaded = await uploadMedia(runner, photos.media, actor, siteId, {
            fileName: file,
            bytes,
          });
          return uploaded.ok ? { id: uploaded.id, url: uploaded.url } : null;
        } catch {
          return null;
        }
      })();
      copies.set(file, made);
    }
    return made;
  };
  const walk = async (value: unknown): Promise<unknown> => {
    if (typeof value === "string") {
      const file = themePhotoName(value);
      return file === null ? value : ((await copy(file))?.url ?? "");
    }
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (const item of value) out.push(await walk(item));
      return out;
    }
    if (value !== null && typeof value === "object") {
      const out: Record<string, unknown> = {};
      for (const [key, item] of Object.entries(value)) out[key] = await walk(item);
      return out;
    }
    return value;
  };
  const placed: PlacedStarterPage[] = [];
  for (const page of pages) {
    const blocks = (await walk(page.blocks)) as Block[];
    const file = themePhotoName(page.picture);
    const card = file ? await copy(file) : null;
    placed.push({ ...page, blocks, ...(card ? { pictureId: card.id } : {}) });
  }
  return placed;
}
