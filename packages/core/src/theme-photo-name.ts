// The address a theme's sample page uses for one of the theme's own photos (step 339): `/uploads/theme-photos/<file>`
// for the file `assets/<file>` in the package. Kept apart from the copying (theme-photos.ts), which needs the media code.

export const THEME_PHOTO_PREFIX = "/uploads/theme-photos/";
const PHOTO_FILE = /^[a-z0-9][a-z0-9-]{0,80}\.(?:jpe?g|png|webp)$/;

/** The file a sample page's address names (`hero.webp` for `/uploads/theme-photos/hero.webp`), or null. */
export function themePhotoName(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith(THEME_PHOTO_PREFIX)) return null;
  const file = value.slice(THEME_PHOTO_PREFIX.length);
  return PHOTO_FILE.test(file) ? file : null;
}
