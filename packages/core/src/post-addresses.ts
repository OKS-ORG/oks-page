// Post addresses (Settings > Reading, decision of 3 Dec 2026): the owner chooses how the address of a post looks, as on
// WordPress's permalinks screen. Three shapes:
//   "word":  /blog/my-post (the default, with "blog" or a word of the owner's own: /news/my-post)
//   "plain": /my-post (posts share the address space with pages)
//   "dated": /2026/12/my-post (the year and month it went live, in the site's time zone)
// The shape is kept as the Post type's address rule ("/blog/{slug}", "/{slug}", "/{year}/{month}/{slug}"), and each post
// keeps its whole address in its slug, as every entry does. A change moves every post at once, in one transaction, and a
// published post's old address sends visitors to the new one (a 301, like any other address change), so links, bookmarks
// and search results keep working. Nothing moves when any post would end up at an address that is already taken.
import { newId, type SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";
import { loadGeneralSettings } from "./general-settings.js";
import { recordSlugChange } from "./redirects.js";
import { utcToZonedLocal } from "./timezone.js";

export type PostAddress = { shape: "word"; word: string } | { shape: "plain" } | { shape: "dated" };

export const DEFAULT_POST_ADDRESS: PostAddress = { shape: "word", word: "blog" };
export const DATED_RULE = "/{year}/{month}/{slug}";
const WORD = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const POST_WORD_MAX = 40;
/** The dated part at the start of a post's address ("2026/12/"). */
const DATED_PART = /^\d{4}\/\d{2}\//;
/** Words the site keeps for itself, or that already mean a list (categories, tags, later pages). */
const KEPT_WORDS = new Set([
  "admin",
  "api",
  "_next",
  "preview",
  "search",
  "feed",
  "fonts",
  "category",
  "tag",
  "page",
  "home",
  "uploads",
  "privacy-request",
  "collect",
  "test-form",
  "not-found-handler",
  "maintenance-handler",
]);

/** The address rule of a shape. */
export function ruleOfAddress(address: PostAddress): string {
  if (address.shape === "plain") return "/{slug}";
  if (address.shape === "dated") return DATED_RULE;
  return `/${address.word}/{slug}`;
}

/** The shape an address rule stands for; a rule of another form (several words) is read as its first word. */
export function addressOfRule(rule: string): PostAddress {
  if (rule === DATED_RULE) return { shape: "dated" };
  if (rule === "/{slug}") return { shape: "plain" };
  const m = /^\/([a-z0-9-]+)\/(?:[a-z0-9-]+\/)*\{slug\}$/.exec(rule);
  return m ? { shape: "word", word: m[1]! } : DEFAULT_POST_ADDRESS;
}

/** "2026/12/": the year and month of a moment in a time zone (UTC when the site has none). */
export function datedPrefix(ms: number, zone: string | null): string {
  const local = utcToZonedLocal(ms, zone ?? "UTC");
  return `${local.slice(0, 4)}/${local.slice(5, 7)}/`;
}

/**
 * What an entry of a type with this rule puts in front of its own part, or null for a rule that is not understood.
 * `when` is the moment a dated address counts by: when it went live, or when it will.
 */
export function prefixOfRule(rule: string, when: number, zone: string | null): string | null {
  if (rule === DATED_RULE) return datedPrefix(when, zone);
  const match = /^\/((?:[a-z0-9-]+\/)*)\{slug\}$/.exec(rule);
  return match ? match[1]! : null;
}

/** An entry's own part of its address: the slug without what its rule put in front ("my-post" of "blog/my-post"). */
export function partOfSlug(rule: string, slug: string): string {
  if (rule === DATED_RULE) return slug.replace(DATED_PART, "");
  const prefix = prefixOfRule(rule, 0, null) ?? "";
  return slug.startsWith(prefix) ? slug.slice(prefix.length) : slug;
}

/** The site's time zone, for dated addresses. */
export async function siteTimeZone(runner: SqlRunner, siteId: string): Promise<string | null> {
  return (await loadGeneralSettings(runner, siteId)).timeZone;
}

async function postRule(runner: SqlRunner, siteId: string): Promise<string | null> {
  const row = (
    await runner.all(
      `select "url_rule" from "content_types" where "site_id" = ? and "key" = 'post'`,
      [siteId],
    )
  )[0];
  return row ? String(row["url_rule"]) : null;
}

export interface PostAddressInfo {
  address: PostAddress;
  /** Posts that have an address (all but the trash). */
  posts: number;
  /** Of those, how many are live: their old addresses would send visitors on. */
  published: number;
}

/** The chosen shape, and how many posts a change would move. */
export async function loadPostAddress(runner: SqlRunner, siteId: string): Promise<PostAddressInfo> {
  const rule = await postRule(runner, siteId);
  const counts = (
    await runner.all(
      `select count(*) as "n", sum(case when "status" = 'published' then 1 else 0 end) as "live"
         from "entries" where "site_id" = ? and "type_key" = 'post' and "status" <> 'trash'`,
      [siteId],
    )
  )[0];
  return {
    address: rule ? addressOfRule(rule) : DEFAULT_POST_ADDRESS,
    posts: Number(counts?.["n"] ?? 0),
    published: Number(counts?.["live"] ?? 0),
  };
}

type Fail = {
  ok: false;
  code: "forbidden" | "invalid" | "conflict";
  message: string;
  field?: string;
};

/** Reads what a screen sent: a shape and, for "word", the word. */
export function readPostAddress(input: unknown): PostAddress | Fail {
  const v = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  if (v["shape"] === "plain") return { shape: "plain" };
  if (v["shape"] === "dated") return { shape: "dated" };
  if (v["shape"] !== "word")
    return {
      ok: false,
      code: "invalid",
      message: "Choose how post addresses look.",
      field: "postAddress",
    };
  const word = String(v["word"] ?? "")
    .trim()
    .toLowerCase();
  if (!WORD.test(word) || word.length > POST_WORD_MAX)
    return {
      ok: false,
      code: "invalid",
      message: `The word can have lower-case letters, numbers and single hyphens, at most ${POST_WORD_MAX} characters.`,
      field: "postWord",
    };
  if (KEPT_WORDS.has(word))
    return {
      ok: false,
      code: "invalid",
      message: `"${word}" is kept for the site itself. Choose another word.`,
      field: "postWord",
    };
  return { shape: "word", word };
}

const time = (v: unknown): number | null =>
  v == null ? null : v instanceof Date ? v.getTime() : Number(v);

export interface PostAddressChange {
  address: PostAddress;
  /** How many posts got a new address. */
  moved: number;
  /** Every address that changed, old and new, so the pages there can be made fresh. */
  slugs: string[];
}

/**
 * Moves every post to the chosen shape. Only people who manage the settings. Refused, with nothing changed, when a post
 * would get an address another entry has, or the address of a list or of the home page.
 */
export async function changePostAddress(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  input: unknown,
  now: () => number = Date.now,
): Promise<({ ok: true } & PostAddressChange) | Fail> {
  if (!actor.can("settings.manage"))
    return { ok: false, code: "forbidden", message: "You may not change the site settings." };
  const address = readPostAddress(input);
  if ("ok" in address) return address;
  const rule = ruleOfAddress(address);
  if (address.shape === "word") {
    const taken = await runner.all(
      `select "label" from "content_types" where "site_id" = ? and "key" <> 'post' and "url_rule" like ? limit 1`,
      [siteId, `/${address.word}/%`],
    );
    if (taken[0])
      return {
        ok: false,
        code: "invalid",
        message: `The content type "${String(taken[0]["label"])}" already uses /${address.word}/. Choose another word.`,
        field: "postWord",
      };
  }
  const zone = address.shape === "dated" ? await siteTimeZone(runner, siteId) : null;
  return runner.transaction(async (tx) => {
    const current = await postRule(tx, siteId);
    if (current === null)
      return { ok: false, code: "invalid", message: "This site has no posts type." } as Fail;
    if (current === rule) return { ok: true, address, moved: 0, slugs: [] };
    const posts = await tx.all(
      `select "id", "slug", "status", "locale", "published_at", "scheduled_at" from "entries"
        where "site_id" = ? and "type_key" = 'post'`,
      [siteId],
    );
    // The new address of each post: its own part after the new prefix. A dated address counts by when it went live,
    // or will (a scheduled post); one never published counts by today.
    const moves = posts.map((p) => {
      const part = partOfSlug(current, String(p["slug"]));
      const when = time(p["published_at"]) ?? time(p["scheduled_at"]) ?? now();
      return {
        id: String(p["id"]),
        from: String(p["slug"]),
        to: prefixOfRule(rule, when, zone)! + part,
        locale: String(p["locale"] ?? ""),
        live: String(p["status"]) === "published",
      };
    });
    // Nothing may land where another entry is, nor where a list or the home page is.
    const others = await tx.all(
      `select "slug", "locale" from "entries" where "site_id" = ? and "type_key" <> 'post' and "status" <> 'trash'`,
      [siteId],
    );
    const used = new Set(
      others.map((o) => `${String(o["locale"] ?? "")}\u0000${String(o["slug"])}`),
    );
    const lists = new Set(
      (
        await tx.all(
          `select "url_rule" from "content_types" where "site_id" = ? and "key" not in ('page', 'post')`,
          [siteId],
        )
      )
        .map((t) => /^\/((?:[a-z0-9-]+\/)*[a-z0-9-]+)\/\{slug\}$/.exec(String(t["url_rule"]))?.[1])
        .filter((b): b is string => !!b),
    );
    const seen = new Set<string>();
    const clashes: string[] = [];
    for (const m of moves) {
      const key = `${m.locale}\u0000${m.to}`;
      if (
        used.has(key) ||
        seen.has(key) ||
        lists.has(m.to) ||
        m.to === "home" ||
        KEPT_WORDS.has(m.to.split("/")[0]!)
      )
        clashes.push(`/${m.to}`);
      seen.add(key);
    }
    if (clashes.length > 0) {
      const shown = clashes.slice(0, 5).join(", ");
      const more = clashes.length > 5 ? ` and ${clashes.length - 5} more` : "";
      return {
        ok: false,
        code: "conflict",
        message: `Nothing was changed: these addresses would be used twice: ${shown}${more}. Give those posts or pages another address first.`,
        field: "postAddress",
      } as Fail;
    }
    await tx.all(
      `update "content_types" set "url_rule" = ?, "updated_at" = ? where "site_id" = ? and "key" = 'post'`,
      [rule, new Date(now()), siteId],
    );
    // Two posts may swap addresses on the way (rare, but possible): each moves to a free name first.
    const changed = moves.filter((m) => m.to !== m.from);
    for (const m of changed)
      await tx.all(`update "entries" set "slug" = ? where "id" = ?`, [`~moving~${m.id}`, m.id]);
    for (const m of changed)
      await tx.all(`update "entries" set "slug" = ? where "id" = ?`, [m.to, m.id]);
    // A live post's old address sends visitors to the new one (a 301, chains collapsed).
    for (const m of changed)
      if (m.live && m.locale === "") await recordSlugChange(tx, siteId, m.from, m.to);
    await tx.all(
      `insert into "audit_log" ("id", "site_id", "actor_type", "actor_id", "action", "target_type", "target_id",
        "detail", "created_at") values (?, ?, 'user', ?, 'settings.post_address', 'site', ?, ?, ?)`,
      [
        newId(),
        siteId,
        actor.userId,
        siteId,
        JSON.stringify({ from: current, to: rule, moved: changed.length }),
        new Date(now()),
      ],
    );
    return {
      ok: true,
      address,
      moved: changed.length,
      slugs: changed.flatMap((m) => [m.from, m.to]),
    } as { ok: true } & PostAddressChange;
  });
}
