// The list screens' extra columns (step 305, pages-list.html and posts-list.html): the visits of the last 30 days, the menus a
// page is in, which page is the home page or the blog, and a post's first tag. Read beside the list's own query, for the rows
// of the page shown only.
import {
  loadMenu,
  loadReadingSettings,
  MENU_PLACES,
  statisticsEnabled,
  type MenuItem,
} from "@oks-page/core";
import type { SqlRunner } from "@oks-page/db";

export interface ListExtra {
  /** Views in the last 30 days, or null when the person does not see the site's statistics or counting is off. */
  visits: number | null;
  /** The short names of the menus that hold it ("Header", "Footer"). */
  menus: string[];
  /** "home" for the page shown at "/", "posts" for the page that lists the posts. */
  role: "home" | "posts" | null;
  /** Its first tag, or "". */
  tag: string;
}

const DAY = 24 * 60 * 60 * 1000;

/** The extra columns of the rows shown, by entry id; `statsOn` says whether the Visits column is drawn at all. */
export async function listExtras(
  runner: SqlRunner,
  siteId: string,
  entries: { id: string; slug: string }[],
  options: { visits: boolean; now?: number },
): Promise<{ statsOn: boolean; extras: Record<string, ListExtra> }> {
  const extras: Record<string, ListExtra> = Object.fromEntries(
    entries.map((e) => [e.id, { visits: null, menus: [], role: null, tag: "" }]),
  );
  const statsOn = options.visits && (await statisticsEnabled(runner, siteId));
  if (entries.length === 0) return { statsOn, extras };

  for (const place of MENU_PLACES) {
    const menu = await loadMenu(runner, siteId, place.key);
    const name = place.label.replace(/ menu$/, "");
    const walk = (items: MenuItem[]) => {
      for (const item of items) {
        const extra = item.kind === "entry" && item.entryId ? extras[item.entryId] : undefined;
        if (extra && !extra.menus.includes(name)) extra.menus.push(name);
        walk(item.children);
      }
    };
    walk(menu.items);
  }

  const reading = await loadReadingSettings(runner, siteId);
  for (const e of entries) {
    const extra = extras[e.id]!;
    const home =
      reading.homeShows === "page" &&
      (reading.homePageId ? reading.homePageId === e.id : e.slug === "home");
    extra.role = home ? "home" : reading.postsPageId === e.id ? "posts" : null;
  }

  const ids = entries.map((e) => e.id);
  const tags = await runner.all(
    `select et."entry_id", t."name" from "entry_terms" et join "terms" t on t."id" = et."term_id"
       join "taxonomies" x on x."id" = t."taxonomy_id"
       where x."key" = 'tag' and et."entry_id" in (${ids.map(() => "?").join(", ")})
       order by et."position", t."name"`,
    ids,
  );
  for (const row of tags) {
    const extra = extras[String(row["entry_id"])];
    if (extra && !extra.tag) extra.tag = String(row["name"]);
  }

  if (statsOn) {
    // A page's visits are counted under its address; the home page's address is "/".
    const keyOf = (e: { id: string; slug: string }) =>
      extras[e.id]!.role === "home" ? "/" : `/${e.slug}`;
    const keys = [...new Set(entries.map(keyOf))];
    const first = new Date((options.now ?? Date.now()) - 29 * DAY).toISOString().slice(0, 10);
    const rows = await runner.all(
      `select "key", sum("count") as "n" from "stats_daily"
         where "site_id" = ? and "kind" = 'page' and "day" >= ? and "key" in (${keys.map(() => "?").join(", ")})
         group by "key"`,
      [siteId, first, ...keys],
    );
    const counted = new Map(rows.map((r) => [String(r["key"]), Number(r["n"])]));
    for (const e of entries) extras[e.id]!.visits = counted.get(keyOf(e)) ?? 0;
  }
  return { statsOn, extras };
}
