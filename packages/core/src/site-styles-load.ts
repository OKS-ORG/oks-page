// The site styles in use (step 332): the active theme's starting values with the owner's changes over them.
import type { SqlRunner } from "@oks-page/db";
import {
  BUILT_IN_SITE_STYLES,
  mergeSiteStyles,
  siteStylesToCss,
  type SiteStyleChanges,
  type SiteStyles,
} from "@oks-page/content-safety";
import { loadSiteStyleChanges } from "./site-styles.js";
import { loadActiveThemeVersion } from "./theme-install.js";

export interface SiteStylesInUse {
  /** The theme's values (what "Reset to theme" goes back to). */
  defaults: SiteStyles;
  /** The theme's name, for "From the theme Aurora". */
  themeName: string | null;
  changes: SiteStyleChanges;
  styles: SiteStyles;
}

export async function loadSiteStyles(runner: SqlRunner, siteId: string): Promise<SiteStylesInUse> {
  const theme = await loadActiveThemeVersion(runner, siteId);
  const defaults = theme?.siteStyles ?? BUILT_IN_SITE_STYLES;
  const changes = await loadSiteStyleChanges(runner, siteId);
  return {
    defaults,
    themeName: theme?.name ?? null,
    changes,
    styles: mergeSiteStyles(defaults, changes),
  };
}

/** The CSS every public page carries for the site styles. */
export async function loadSiteStylesCss(runner: SqlRunner, siteId: string): Promise<string> {
  return siteStylesToCss((await loadSiteStyles(runner, siteId)).styles);
}
