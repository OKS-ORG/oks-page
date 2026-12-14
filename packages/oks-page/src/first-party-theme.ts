// The theme that ships with the product (step 329, approved boards website-*.html): Aurora is installed and used on
// every new site, so a site never shows an unstyled website. The theme file is kept in this package
// (`aurora-theme-file.json`, made by scripts/first-party-theme.mjs from packages/theme-default/aurora, and compared with it
// by a repository check). The owner can switch to another theme or back to the built-in design like with any theme.
import {
  checkThemePackage,
  installTheme,
  loadMenu,
  saveContent,
  saveMenu,
  STARTER_ENTRIES,
  starterBody,
  useTheme as activateTheme,
  type Actor,
  type MenuItem,
} from "@oks-page/core";
import type { SqlRunner } from "@oks-page/db";
import type { StorageAdapter } from "@oks-page/media";
import auroraFile from "./aurora-theme-file.json";

/** The packed theme, as an owner would upload it. */
export const AURORA_PACKAGE: Buffer = Buffer.from(auroraFile.base64, "base64");

export type DefaultThemeResult = { ok: true } | { ok: false; message: string };

/** The person who set the site up, with every right (like the bundled plugins, D133). */
const ownerActor = (userId: string): Actor => ({ userId, can: () => true });

/**
 * Installs Aurora and uses it. It never throws: a theme that cannot be installed must not stop a site from being made;
 * the site then shows the built-in design and the owner can add a theme in Themes.
 */
export async function installDefaultTheme(
  runner: SqlRunner,
  storage: StorageAdapter,
  siteId: string,
  userId: string,
): Promise<DefaultThemeResult> {
  try {
    const actor = ownerActor(userId);
    const installed = await installTheme(runner, storage, actor, siteId, AURORA_PACKAGE);
    if (!installed.ok) return { ok: false, message: installed.message };
    const used = await activateTheme(runner, actor, siteId, installed.theme.id);
    return used.ok ? { ok: true } : { ok: false, message: used.message };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

/** The sample pages setup makes (core STARTER_ENTRIES) that Aurora has a designed version of, by address. */
const SAMPLE_SLUGS = ["home", "about", "contact"] as const;

/**
 * Gives setup's sample pages (Home, About, Contact) Aurora's designed sections and fills the empty main menu, only for
 * pages that still hold setup's own sample text (never over the owner's work). Called right after the samples are
 * made. It never throws; whatever cannot be done is left as setup made it.
 */
export async function designSamplePages(
  runner: SqlRunner,
  siteId: string,
  userId: string,
): Promise<{ designed: number }> {
  let designed = 0;
  try {
    const actor = ownerActor(userId);
    const checked = checkThemePackage(AURORA_PACKAGE);
    if (!checked.ok) return { designed };
    for (const slug of SAMPLE_SLUGS) {
      const sample = checked.theme.starter.find((page) => page.name === slug);
      const entry = STARTER_ENTRIES.find((e) => e.type === "page" && e.slug === slug);
      const [row] = (await runner.all(
        `select "id", "title", "revision", "plain_text" from "entries" where "site_id" = ? and "type_key" = 'page' and "slug" = ? and "status" = 'published'`,
        [siteId, slug],
      )) as { id: string; title: string; revision: number | string; plain_text: string }[];
      // Only a page that still holds setup's own sample words: the owner's work is never replaced.
      if (!sample || !entry || !row || row.plain_text !== starterBody(entry).plainText) continue;
      const saved = await saveContent(runner, actor, siteId, row.id, {
        title: row.title,
        slugPart: slug,
        status: "published",
        blocks: sample.blocks,
        revision: Number(row.revision),
      });
      if (saved.ok) designed++;
    }
    // The sample pages go in as pages (not typed addresses), so a renamed page or a changed address follows, and the
    // editor's Menus card says where the page is. Only pages that exist are added; /blog always lists the posts.
    const pages = (await runner.all(
      `select "id", "slug" from "entries" where "site_id" = ? and "type_key" = 'page' and "status" = 'published' and "slug" in ('home', 'about', 'contact')`,
      [siteId],
    )) as { id: string; slug: string }[];
    const page = (slug: string, label: string): Omit<MenuItem, "id">[] => {
      const found = pages.find((p) => p.slug === slug);
      return found ? [{ label, kind: "entry", entryId: found.id, children: [] }] : [];
    };
    const blog: Omit<MenuItem, "id">[] = [
      { label: "Blog", kind: "url", url: "/blog", children: [] },
    ];
    const fill = async (
      place: "primary" | "footer",
      prefix: string,
      list: Omit<MenuItem, "id">[],
    ) => {
      const menu = await loadMenu(runner, siteId, place);
      if (menu.items.length > 0) return;
      const items = list.map((item, i) => ({ id: `${prefix}${i + 1}`, ...item }) as MenuItem);
      await saveMenu(runner, actor, siteId, place, { items, updatedAt: menu.updatedAt });
    };
    await fill("primary", "m", [
      ...page("home", "Home"),
      ...page("about", "About"),
      ...blog,
      ...page("contact", "Contact"),
    ]);
    await fill("footer", "f", [...page("about", "About"), ...blog, ...page("contact", "Contact")]);
  } catch (error) {
    console.error("[oks] Aurora's sample pages could not be designed:", error);
  }
  return { designed };
}
