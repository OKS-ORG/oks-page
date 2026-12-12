// The site's navigation menus (spec 01, `menus`). A menu is a tree of items kept as JSON in the `menus` table, with a
// name only the owner sees. Two places exist on every page: the top ("primary") and the bottom ("footer"). Which menu
// shows in which place is a site setting ("menus"); by default the Main menu (key "primary") is at the top and the
// Footer menu (key "footer") at the bottom, so sites made before named menus keep working. A menu may be in no place
// ("not on the website yet"). An item points at a page or post, at a category or tag, or at an address. Pages and terms
// are looked up when the menu is shown, so changing a page's address does not break the menu.
import { newId, type SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";

export const MENU_PLACES = [
  {
    key: "primary",
    label: "Main menu",
    where: "Top of every page",
    shows: "at the top of every page",
  },
  {
    key: "footer",
    label: "Footer menu",
    where: "Bottom of every page",
    shows: "at the bottom of every page",
  },
] as const;

export type MenuPlace = (typeof MENU_PLACES)[number]["key"];

export interface MenuItem {
  /** Kept as the person moves it around; unique inside one menu. */
  id: string;
  label: string;
  kind: "entry" | "term" | "url";
  /** For kind "entry": the page or post. */
  entryId?: string;
  /** For kind "term": the category or tag. */
  termId?: string;
  /** For kind "url": an address on this site ("/contact") or a full one ("https://example.com"). */
  url?: string;
  /** For kind "url": the link opens in a new tab. Only kept when true. */
  newTab?: boolean;
  children: MenuItem[];
}

export interface MenuView {
  /** The menu's key ("primary", "footer" or one the owner made). Named `place` from when menus were places. */
  place: string;
  /** The menu's name; only people in the admin see it. */
  label: string;
  /** The place it shows in ("primary" or "footer"), or null when it is not on the website. */
  shows: string | null;
  items: MenuItem[];
  /** Milliseconds; 0 when the menu was never saved. The save must send it back (the version check). */
  updatedAt: number;
}

export type MenuResult<T> =
  | ({ ok: true } & T)
  | { ok: false; code: "forbidden" | "invalid" | "conflict" | "not_found"; message: string };

const fail = (code: "forbidden" | "invalid" | "conflict" | "not_found", message: string) =>
  ({ ok: false, code, message }) as const;

export const MENU_LIMITS = { depth: 3, items: 100, label: 80, url: 500 } as const;

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const ADDRESS = /^(\/(?!\/)[^\s]*|https?:\/\/[^\s]+|mailto:[^\s]+|tel:[+0-9 ()-]+)$/i;

const time = (v: unknown): number => (v instanceof Date ? v.getTime() : Number(v));

const parseItems = (raw: unknown): MenuItem[] => {
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? (value as MenuItem[]) : [];
};

const BUILT_IN = new Set<string>(MENU_PLACES.map((p) => p.key));
const placeLabel = (key: string) => MENU_PLACES.find((p) => p.key === key)?.label ?? key;
/** The stored name, with the old default name of the top menu read as its new one. */
const nameOf = (key: string, stored: unknown): string => {
  const name = typeof stored === "string" && stored.trim() ? stored : placeLabel(key);
  return key === "primary" && name === "Header menu" ? "Main menu" : name;
};

// ----- which menu shows where

const SETTING = "menus";

interface MenuSetting {
  /** Place → menu key, or null for an empty place. A place left out shows the built-in menu of the same key. */
  places: Record<string, string | null>;
  /** Built-in menus ("primary", "footer") the owner deleted. */
  gone: string[];
}

async function readMenuSetting(runner: SqlRunner, siteId: string): Promise<MenuSetting> {
  const rows = await runner.all(
    `select "value" from "settings" where "site_id" = ? and "key" = ?`,
    [siteId, SETTING],
  );
  let raw: unknown = rows[0]?.["value"];
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const places: Record<string, string | null> = {};
  const given = value["places"];
  if (given && typeof given === "object")
    for (const p of MENU_PLACES) {
      const v = (given as Record<string, unknown>)[p.key];
      if (v === null || typeof v === "string") places[p.key] = v;
    }
  const gone = Array.isArray(value["gone"])
    ? value["gone"].filter((k): k is string => typeof k === "string" && BUILT_IN.has(k))
    : [];
  return { places, gone };
}

async function writeMenuSetting(runner: SqlRunner, siteId: string, setting: MenuSetting) {
  await runner.all(
    `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, 1, ?)
     on conflict ("site_id", "key") do update set "value" = excluded."value", "revision" = "settings"."revision" + 1, "updated_at" = excluded."updated_at"`,
    [siteId, SETTING, JSON.stringify(setting), new Date()],
  );
}

/** The key of the menu in a place, or null when the place is empty. */
const menuAt = (setting: MenuSetting, place: string): string | null =>
  Object.hasOwn(setting.places, place)
    ? (setting.places[place] ?? null)
    : setting.gone.includes(place)
      ? null
      : place;

const showsOf = (setting: MenuSetting, key: string): string | null =>
  MENU_PLACES.find((p) => menuAt(setting, p.key) === key)?.key ?? null;

async function menuExists(
  runner: SqlRunner,
  siteId: string,
  setting: MenuSetting,
  key: string,
): Promise<boolean> {
  if (BUILT_IN.has(key)) return !setting.gone.includes(key);
  const rows = await runner.all(
    `select 1 as found from "menus" where "site_id" = ? and "key" = ?`,
    [siteId, key],
  );
  return rows.length > 0;
}

const countAll = (items: MenuItem[]): number =>
  items.reduce((n, i) => n + 1 + countAll(i.children ?? []), 0);

export interface MenuSummary {
  key: string;
  label: string;
  /** How many items, sub-items included. */
  count: number;
  shows: string | null;
}

/** Every menu of the site: the built-in two first (unless deleted), then the owner's in the order they were made. */
export async function listMenus(runner: SqlRunner, siteId: string): Promise<MenuSummary[]> {
  const setting = await readMenuSetting(runner, siteId);
  const rows = await runner.all(
    `select "key", "label", "items" from "menus" where "site_id" = ? order by "id"`,
    [siteId],
  );
  const byKey = new Map(rows.map((r) => [String(r["key"]), r]));
  const out: MenuSummary[] = [];
  const add = (key: string, row: Record<string, unknown> | undefined) =>
    out.push({
      key,
      label: nameOf(key, row?.["label"]),
      count: row ? countAll(parseItems(row["items"])) : 0,
      shows: showsOf(setting, key),
    });
  for (const p of MENU_PLACES) if (!setting.gone.includes(p.key)) add(p.key, byKey.get(p.key));
  for (const [key, row] of byKey) if (!BUILT_IN.has(key)) add(key, row);
  return out;
}

/** The menus that are on the website, loaded (for "which menus link to this page"). */
export async function loadShownMenus(runner: SqlRunner, siteId: string): Promise<MenuView[]> {
  const shown = (await listMenus(runner, siteId)).filter((m) => m.shows !== null);
  return Promise.all(shown.map((m) => loadMenu(runner, siteId, m.key)));
}

/** A menu as saved, or an empty one that was never saved. */
export async function loadMenu(
  runner: SqlRunner,
  siteId: string,
  place: string,
): Promise<MenuView> {
  const rows = await runner.all(
    `select "label", "items", "updated_at" from "menus" where "site_id" = ? and "key" = ?`,
    [siteId, place],
  );
  const row = rows[0];
  return {
    place,
    label: nameOf(place, row?.["label"]),
    shows: showsOf(await readMenuSetting(runner, siteId), place),
    items: row ? parseItems(row["items"]) : [],
    updatedAt: row ? time(row["updated_at"]) : 0,
  };
}

/** Checks the whole tree and returns it cleaned, or the reason in words. */
async function checkItems(
  runner: SqlRunner,
  siteId: string,
  items: unknown,
): Promise<MenuResult<{ items: MenuItem[] }>> {
  if (!Array.isArray(items)) return fail("invalid", "The menu was not understood.");
  const seen = new Set<string>();
  let count = 0;
  const walk = async (list: unknown[], depth: number): Promise<MenuItem[] | string> => {
    if (list.length > 0 && depth > MENU_LIMITS.depth)
      return `A menu may go at most ${MENU_LIMITS.depth} levels deep.`;
    const out: MenuItem[] = [];
    for (const raw of list) {
      if (!raw || typeof raw !== "object") return "The menu was not understood.";
      const r = raw as Record<string, unknown>;
      if (++count > MENU_LIMITS.items) return `A menu may have at most ${MENU_LIMITS.items} items.`;
      const id = typeof r["id"] === "string" ? r["id"] : "";
      if (!ID.test(id) || seen.has(id)) return "The menu was not understood.";
      seen.add(id);
      const label = typeof r["label"] === "string" ? r["label"].trim() : "";
      if (!label) return "Every item needs a label.";
      if (label.length > MENU_LIMITS.label)
        return `A label may have at most ${MENU_LIMITS.label} characters.`;
      const children = r["children"] === undefined ? [] : r["children"];
      if (!Array.isArray(children)) return "The menu was not understood.";
      const item: MenuItem = { id, label, kind: "url", children: [] };
      if (r["kind"] === "entry") {
        const entryId = typeof r["entryId"] === "string" ? r["entryId"] : "";
        const found = entryId
          ? await runner.all(
              `select 1 as found from "entries" where "id" = ? and "site_id" = ? and "status" <> 'trash'`,
              [entryId, siteId],
            )
          : [];
        if (found.length === 0) return `“${label}” points to a page that does not exist.`;
        item.kind = "entry";
        item.entryId = entryId;
      } else if (r["kind"] === "term") {
        const termId = typeof r["termId"] === "string" ? r["termId"] : "";
        const found = termId
          ? await runner.all(
              `select 1 as found from "terms" t join "taxonomies" x on x."id" = t."taxonomy_id"
                where t."id" = ? and x."site_id" = ?`,
              [termId, siteId],
            )
          : [];
        if (found.length === 0)
          return `“${label}” points to a category or tag that does not exist.`;
        item.kind = "term";
        item.termId = termId;
      } else if (r["kind"] === "url") {
        const url = typeof r["url"] === "string" ? r["url"].trim() : "";
        if (!ADDRESS.test(url) || url.length > MENU_LIMITS.url)
          return `“${label}” needs an address that starts with /, https://, http://, mailto: or tel:.`;
        item.url = url;
        if (r["newTab"] === true) item.newTab = true;
      } else return "The menu was not understood.";
      const below = await walk(children, depth + 1);
      if (typeof below === "string") return below;
      item.children = below;
      out.push(item);
    }
    return out;
  };
  const cleaned = await walk(items, 1);
  return typeof cleaned === "string" ? fail("invalid", cleaned) : { ok: true, items: cleaned };
}

/**
 * Saves a menu. The caller sends the `updatedAt` it loaded: if someone saved in between, nothing is written and the
 * answer is "conflict", so one person never overwrites another's work without knowing.
 */
export async function saveMenu(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  place: string,
  input: { items: unknown; updatedAt: unknown },
): Promise<MenuResult<{ updatedAt: number; items: MenuItem[] }>> {
  if (!actor.can("menus.manage")) return fail("forbidden", "You may not change the menus.");
  if (!(await menuExists(runner, siteId, await readMenuSetting(runner, siteId), place)))
    return fail("not_found", "There is no such menu.");
  const expected = Number(input.updatedAt);
  if (!Number.isFinite(expected) || expected < 0)
    return fail("invalid", "The menu was not understood.");
  const checked = await checkItems(runner, siteId, input.items);
  if (!checked.ok) return checked;
  // The version always goes up, even when two saves fall in the same millisecond.
  const now = new Date(Math.max(Date.now(), expected + 1));
  const json = JSON.stringify(checked.items);
  const stale = fail(
    "conflict",
    "Someone saved this menu while you were editing. Reload it to see their changes.",
  );
  if (expected === 0) {
    const made = await runner.all(
      `insert into "menus" ("id", "site_id", "key", "label", "items", "updated_at") values (?, ?, ?, ?, ?, ?)
       on conflict ("site_id", "key") do nothing returning "id"`,
      [newId(), siteId, place, placeLabel(place), json, now],
    );
    if (made.length === 0) return stale;
  } else {
    const changed = await runner.all(
      `update "menus" set "items" = ?, "updated_at" = ? where "site_id" = ? and "key" = ? and "updated_at" = ? returning "id"`,
      [json, now, siteId, place, new Date(expected)],
    );
    if (changed.length === 0) return stale;
  }
  return { ok: true, updatedAt: now.getTime(), items: checked.items };
}

export const MENU_NAME_MAX = 60;
export const MENUS_MAX = 20;

async function checkName(
  runner: SqlRunner,
  siteId: string,
  raw: unknown,
  self: string | null,
): Promise<string | { error: string }> {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) return { error: "Give the menu a name." };
  if (name.length > MENU_NAME_MAX)
    return { error: `A menu name may have at most ${MENU_NAME_MAX} characters.` };
  const taken = (await listMenus(runner, siteId)).some(
    (m) => m.key !== self && m.label.toLowerCase() === name.toLowerCase(),
  );
  return taken ? { error: `There is already a menu called “${name}”.` } : name;
}

const isPlace = (v: unknown): v is string => MENU_PLACES.some((p) => p.key === v);

/** Puts a menu in a place (taking the place from the menu that was there) or, with null, takes it off the website. */
function placeMenu(setting: MenuSetting, key: string, place: string | null) {
  for (const p of MENU_PLACES)
    if (menuAt(setting, p.key) === key && p.key !== place) setting.places[p.key] = null;
  if (place) setting.places[place] = key;
}

/**
 * Makes a menu with a name, in a place or in none, empty or as a copy of another menu's items. A place that is taken
 * is swapped: the menu that was there stays, with all its items, off the website.
 */
export async function createMenu(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  input: { name: unknown; place: unknown; copyOf?: unknown },
): Promise<MenuResult<{ key: string }>> {
  if (!actor.can("menus.manage")) return fail("forbidden", "You may not change the menus.");
  const name = await checkName(runner, siteId, input.name, null);
  if (typeof name !== "string") return fail("invalid", name.error);
  if (input.place !== null && !isPlace(input.place))
    return fail("invalid", "Choose where the menu shows.");
  if ((await listMenus(runner, siteId)).length >= MENUS_MAX)
    return fail("invalid", `A site may have at most ${MENUS_MAX} menus.`);
  const setting = await readMenuSetting(runner, siteId);
  let items: MenuItem[] = [];
  if (input.copyOf !== undefined && input.copyOf !== null && input.copyOf !== "") {
    const from = typeof input.copyOf === "string" ? input.copyOf : "";
    if (!(await menuExists(runner, siteId, setting, from)))
      return fail("not_found", "The menu to copy is gone.");
    items = (await loadMenu(runner, siteId, from)).items;
  }
  const key = `m${newId().slice(-12).toLowerCase()}`;
  await runner.all(
    `insert into "menus" ("id", "site_id", "key", "label", "items", "updated_at") values (?, ?, ?, ?, ?, ?)`,
    [newId(), siteId, key, name, JSON.stringify(items), new Date()],
  );
  if (input.place !== null) {
    placeMenu(setting, key, input.place);
    await writeMenuSetting(runner, siteId, setting);
  }
  return { ok: true, key };
}

/** Renames a menu and/or moves it to a place (null: off the website). Answers with the menu's version. */
export async function updateMenu(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  key: string,
  input: { name?: unknown; place?: unknown },
): Promise<MenuResult<{ updatedAt: number }>> {
  if (!actor.can("menus.manage")) return fail("forbidden", "You may not change the menus.");
  const setting = await readMenuSetting(runner, siteId);
  if (!(await menuExists(runner, siteId, setting, key)))
    return fail("not_found", "There is no such menu.");
  if (input.place !== undefined && input.place !== null && !isPlace(input.place))
    return fail("invalid", "Choose where the menu shows.");
  if (input.name !== undefined) {
    const name = await checkName(runner, siteId, input.name, key);
    if (typeof name !== "string") return fail("invalid", name.error);
    const changed = await runner.all(
      `update "menus" set "label" = ? where "site_id" = ? and "key" = ? returning "id"`,
      [name, siteId, key],
    );
    if (changed.length === 0)
      await runner.all(
        `insert into "menus" ("id", "site_id", "key", "label", "items", "updated_at") values (?, ?, ?, ?, ?, ?)
         on conflict ("site_id", "key") do nothing`,
        [newId(), siteId, key, name, "[]", new Date()],
      );
  }
  if (input.place !== undefined) {
    placeMenu(setting, key, input.place as string | null);
    await writeMenuSetting(runner, siteId, setting);
  }
  return { ok: true, updatedAt: (await loadMenu(runner, siteId, key)).updatedAt };
}

/** Deletes a menu and its items. The pages it linked to stay; its place, if it had one, is left empty. */
export async function deleteMenu(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  key: string,
): Promise<MenuResult<object>> {
  if (!actor.can("menus.manage")) return fail("forbidden", "You may not change the menus.");
  const setting = await readMenuSetting(runner, siteId);
  if (!(await menuExists(runner, siteId, setting, key)))
    return fail("not_found", "There is no such menu.");
  await runner.all(`delete from "menus" where "site_id" = ? and "key" = ?`, [siteId, key]);
  placeMenu(setting, key, null);
  if (BUILT_IN.has(key)) setting.gone.push(key);
  await writeMenuSetting(runner, siteId, setting);
  return { ok: true };
}

export interface MenuChoices {
  entries: { id: string; title: string; type: string; slug: string }[];
  terms: { id: string; name: string; kind: string; slug: string }[];
}

/** What can be put in a menu: published pages and posts (the newest 300) and every category and tag. */
export async function loadMenuChoices(runner: SqlRunner, siteId: string): Promise<MenuChoices> {
  const entries = await runner.all(
    `select "id", "title", "type_key", "slug" from "entries"
      where "site_id" = ? and "status" = 'published' and "locale" = ''
      order by "type_key", "title" limit 300`,
    [siteId],
  );
  const terms = await runner.all(
    `select t."id", t."name", t."slug", x."key" from "terms" t join "taxonomies" x on x."id" = t."taxonomy_id"
      where x."site_id" = ? and x."key" in ('category', 'tag') order by x."key", t."name"`,
    [siteId],
  );
  return {
    entries: entries.map((e) => ({
      id: String(e["id"]),
      title: String(e["title"]),
      type: String(e["type_key"]),
      slug: String(e["slug"]),
    })),
    terms: terms.map((t) => ({
      id: String(t["id"]),
      name: String(t["name"]),
      kind: String(t["key"]),
      slug: String(t["slug"]),
    })),
  };
}

/** An item as the public site draws it: a label, an address and the items under it. */
export interface PublicMenuItem {
  id: string;
  label: string;
  href: string;
  /** Opens in a new tab (links the owner marked so). */
  newTab?: boolean;
  children: PublicMenuItem[];
}

/**
 * A saved menu as visitors see it. A page or post is looked up now, so a changed address is followed; one that is not
 * published (a draft, private, scheduled or trashed page) is left out together with the items under it. A category or
 * tag that was deleted is left out the same way.
 */
export async function loadPublicMenu(
  runner: SqlRunner,
  siteId: string,
  place: string,
): Promise<PublicMenuItem[]> {
  const key = menuAt(await readMenuSetting(runner, siteId), place);
  if (key === null) return [];
  const items = (await loadMenu(runner, siteId, key)).items;
  const entryIds: string[] = [];
  const termIds: string[] = [];
  const collect = (list: MenuItem[]) => {
    for (const item of list) {
      if (item.kind === "entry" && item.entryId) entryIds.push(item.entryId);
      if (item.kind === "term" && item.termId) termIds.push(item.termId);
      collect(item.children ?? []);
    }
  };
  collect(items);
  const marks = (ids: string[]) => ids.map(() => "?").join(", ");
  const slugs = new Map<string, string>();
  if (entryIds.length > 0)
    for (const r of await runner.all(
      `select "id", "slug" from "entries" where "site_id" = ? and "status" = 'published' and "locale" = ''
         and "id" in (${marks(entryIds)})`,
      [siteId, ...entryIds],
    ))
      slugs.set(String(r["id"]), String(r["slug"]));
  const terms = new Map<string, string>();
  if (termIds.length > 0)
    for (const r of await runner.all(
      `select t."id", t."slug", x."key" from "terms" t join "taxonomies" x on x."id" = t."taxonomy_id"
        where x."site_id" = ? and t."id" in (${marks(termIds)})`,
      [siteId, ...termIds],
    ))
      terms.set(String(r["id"]), `/${String(r["key"])}/${String(r["slug"])}`);
  const hrefOf = (item: MenuItem): string | null => {
    if (item.kind === "entry") {
      const slug = slugs.get(item.entryId ?? "");
      return slug === undefined ? null : slug === "home" ? "/" : `/${slug}`;
    }
    if (item.kind === "term") return terms.get(item.termId ?? "") ?? null;
    return item.url ?? null;
  };
  const draw = (list: MenuItem[]): PublicMenuItem[] => {
    const out: PublicMenuItem[] = [];
    for (const item of list) {
      const href = hrefOf(item);
      if (href === null) continue;
      out.push({
        id: item.id,
        label: item.label,
        href,
        ...(item.kind === "url" && item.newTab ? { newTab: true } : {}),
        children: draw(item.children ?? []),
      });
    }
    return out;
  };
  return draw(items);
}
