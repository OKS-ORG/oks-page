// The theme that ships with the product (step 329, approved boards website-*.html): Aurora is installed and used on
// every new site, so a site never shows an unstyled website. The theme file is kept in this package
// (`aurora-theme-file.json`, made by scripts/first-party-theme.mjs from packages/theme-default/aurora, and compared with it
// by a repository check). The owner can switch to another theme or back to the built-in design like with any theme.
import {
  checkThemePackage,
  createDraft,
  placeThemePhotos,
  setEntryCard,
  type MediaContext,
  type ThemeLayout,
  installTheme,
  loadMenu,
  saveContent,
  saveMenu,
  sitePurpose,
  starterBody,
  starterEntriesFor,
  startersFor,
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

/** Setup's sample entries (core STARTER_ENTRIES) that Aurora has a designed version of: its file name, kind and address. */
/** Setup's samples for a purpose, by the name of Aurora's file that designs each: its address without "blog/". */
const samplesFor = (purpose: string) =>
  starterEntriesFor(purpose).map((e) => ({
    name: e.slug.slice(e.slug.lastIndexOf("/") + 1),
    type: e.type,
    slug: e.slug,
  }));

/**
 * Gives setup's sample entries (Home, About, Contact, the first post) Aurora's designed sections, adds Aurora's other
 * sample posts, and fills the empty main menu, only for entries that still hold setup's own sample text (never over the
 * owner's work). The photos the samples show are copied into Media (step 339), so the owner can replace them there.
 * Called right after the samples are made. It never throws; whatever cannot be done is left as setup made it.
 */
export async function designSamplePages(
  runner: SqlRunner,
  siteId: string,
  userId: string,
  media: MediaContext,
): Promise<{ designed: number; posts: number }> {
  let designed = 0;
  let posts = 0;
  try {
    const actor = ownerActor(userId);
    const checked = checkThemePackage(AURORA_PACKAGE);
    if (!checked.ok) return { designed, posts };
    const theme = checked.theme;
    const purpose = await sitePurpose(runner, siteId);
    const SAMPLES = samplesFor(purpose);
    const starter = startersFor(theme.starter, purpose);
    const todo: { sample: ThemeLayout; row: { id: string; title: string; revision: number } }[] =
      [];
    for (const { name, type, slug } of SAMPLES) {
      const sample = starter.find((page) => (page.as ?? page.name) === name);
      const entry = starterEntriesFor(purpose).find((e) => e.type === type && e.slug === slug);
      const [row] = (await runner.all(
        `select "id", "title", "revision", "plain_text" from "entries" where "site_id" = ? and "type_key" = ? and "slug" = ? and "status" = 'published'`,
        [siteId, type, slug],
      )) as { id: string; title: string; revision: number | string; plain_text: string }[];
      // Only an entry that still holds setup's own sample words: the owner's work is never replaced.
      if (!sample || !entry || !row || row.plain_text !== starterBody(entry).plainText) continue;
      todo.push({ sample, row: { id: row.id, title: row.title, revision: Number(row.revision) } });
    }
    // Aurora's other sample posts come with the designed first post, so the blog and the home page show several.
    const extra = todo.some((t) => t.sample.type === "post")
      ? starter.filter(
          (p) => p.type === "post" && !SAMPLES.some((s) => s.name === (p.as ?? p.name)),
        )
      : [];
    const placed = await placeThemePhotos(
      runner,
      actor,
      siteId,
      [...todo.map((t) => t.sample), ...extra],
      { media, read: async (file) => theme.assets.get(`assets/${file}`) ?? null },
    );
    // The card of each sample: its photo and its short summary (lists and the page for a missing address show them).
    const card = async (id: string, sample: { pictureId?: string; excerpt?: string }) => {
      if (sample.pictureId || sample.excerpt)
        await setEntryCard(runner, actor, siteId, id, {
          ...(sample.pictureId ? { picture: sample.pictureId, pictureJustAdded: true } : {}),
          ...(sample.excerpt ? { excerpt: sample.excerpt } : {}),
        });
    };
    for (const [i, { row, sample }] of todo.entries()) {
      const saved = await saveContent(runner, actor, siteId, row.id, {
        title: row.title,
        slugPart: sample.as ?? sample.name,
        status: "published",
        blocks: placed[i]!.blocks,
        revision: row.revision,
      });
      if (!saved.ok) continue;
      designed++;
      await card(row.id, placed[i]!);
    }
    for (const [i, post] of placed.slice(todo.length).entries()) {
      const made = await createDraft(runner, actor, siteId, { type: "post", title: post.title });
      if (!made.ok) continue;
      const saved = await saveContent(runner, actor, siteId, made.id, {
        title: post.title,
        slugPart: extra[i]!.as ?? extra[i]!.name,
        status: "published",
        blocks: post.blocks,
        revision: made.revision,
      });
      if (!saved.ok) continue;
      posts++;
      await card(made.id, post);
    }
    // The sample pages go in as pages (not typed addresses), so a renamed page or a changed address follows, and the
    // editor's Menus card says where the page is. Only pages that exist are added; /blog always lists the posts.
    const pages = (await runner.all(
      `select "id", "slug" from "entries" where "site_id" = ? and "type_key" = 'page' and "status" = 'published' and "slug" in ('home', 'about', 'contact', 'work')`,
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
    // A blog's home page is its newest posts; a portfolio shows its work instead of a blog.
    const home: Omit<MenuItem, "id">[] =
      purpose === "blog"
        ? [{ label: "Home", kind: "url", url: "/", children: [] }]
        : page("home", "Home");
    const middle = purpose === "portfolio" ? page("work", "Work") : purpose === "blog" ? [] : blog;
    await fill("primary", "m", [
      ...home,
      ...(purpose === "portfolio" ? middle : []),
      ...page("about", "About"),
      ...(purpose === "portfolio" ? [] : middle),
      ...page("contact", "Contact"),
    ]);
    await fill("footer", "f", [
      ...page("about", "About"),
      ...middle,
      ...page("contact", "Contact"),
    ]);
  } catch (error) {
    console.error("[oks] Aurora's sample pages could not be designed:", error);
  }
  return { designed, posts };
}
