// One page of a list screen (Pages, Posts, a content type), found by the database (audit gap R2): the view (a status), the
// words searched for, a category, an author, a stretch of time, the order and the page all go into the question, so a site
// with 3,000 posts lists, counts and finds every one of them, and the browser gets 50 at a time.
import type { SqlRunner } from "@oks-page/db";
import { listedFrom, type Actor, type ListedEntry } from "./content.js";

/** The rows a list page holds (spec 07, section 6). */
export const LIST_PAGE_SIZE = 50;
/** The page sizes a person can pick under a list (the approved board's "10 per page"). */
export const LIST_PAGE_SIZES = [10, 25, 50] as const;

/** The columns a list can be put in order by. "moment" is a post's own date: when it goes live, went live, or was changed. */
export type EntrySortColumn =
  "title" | "status" | "authorName" | "categories" | "comments" | "updated" | "moment";
export const ENTRY_SORT_COLUMNS: EntrySortColumn[] = [
  "title",
  "status",
  "authorName",
  "categories",
  "comments",
  "updated",
  "moment",
];

export interface EntryQuery {
  /** One status, or "all" for every one but the trash. */
  status?: string;
  /** Words the title or the address holds. */
  words?: string;
  /** The name of a category the entry is in. */
  category?: string;
  /** The name of the entry's author. */
  author?: string;
  /** A post's own date falls in [from, to). */
  between?: { from: Date; to: Date };
  sort?: { column: EntrySortColumn; descending: boolean };
  /** From 1. A page past the last one gives the last one. */
  page?: number;
  /** Rows on a page: one of LIST_PAGE_SIZES, else LIST_PAGE_SIZE. */
  perPage?: number;
}

export interface EntryPage {
  entries: ListedEntry[];
  /** How many match the question; the page holds at most LIST_PAGE_SIZE of them. */
  total: number;
  page: number;
  /** For the views: how many this person may see in each status, whatever else is chosen. */
  counts: Record<string, number>;
  /** For the filters: the categories and the authors of the entries this person may see, A to Z. */
  categories: string[];
  authors: string[];
  /** For the date filter: each entry's own date (an ISO moment), one per entry. The screen makes months of them in its time zone. */
  moments: string[];
}

const EMPTY: EntryPage = {
  entries: [],
  total: 0,
  page: 1,
  counts: {},
  categories: [],
  authors: [],
  moments: [],
};

/** A post's own date (list-words.ts, postMoment): when it goes live, when it went live, or when it was changed. */
const MOMENT = `case when e."status" = 'scheduled' and e."scheduled_at" is not null then e."scheduled_at"
  when e."status" = 'published' and e."published_at" is not null then e."published_at" else e."updated_at" end`;

/** Its first category's name, as the list shows it first. */
const FIRST_CATEGORY = `(select t."name" from "entry_terms" et join "terms" t on t."id" = et."term_id"
  join "taxonomies" x on x."id" = t."taxonomy_id"
  where et."entry_id" = e."id" and x."key" = 'category' order by et."position", t."name" limit 1)`;

const ORDER: Record<EntrySortColumn, string> = {
  title: `lower(e."title")`,
  status: `e."status"`,
  authorName: `lower(coalesce(u."name", ''))`,
  categories: FIRST_CATEGORY,
  comments: `(select count(*) from "comments" c where c."entry_id" = e."id" and c."status" = 'approved')`,
  updated: `e."updated_at"`,
  moment: MOMENT,
};

/** "50%_off" matches itself only: the signs LIKE reads are escaped. */
const likeOf = (words: string) => `%${words.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

const isoOf = (value: unknown): string =>
  (value instanceof Date ? value : new Date(Number(value))).toISOString();

/** One page of entries of a type, and what the screen's views and filters offer. */
export async function findEntries(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  type: string,
  query: EntryQuery = {},
): Promise<EntryPage> {
  const everyone = actor.can("content.edit_any", type);
  if (!everyone && !actor.can("content.edit_own", type)) return EMPTY;
  // What this person may see at all: not the trash, only their own if that is all they may edit, and a private entry only
  // when it is theirs or their role may read private content (content.ts, mayReadPrivate).
  const seen: string[] = [`e."site_id" = ?`, `e."type_key" = ?`, `e."status" <> 'trash'`];
  const seenArgs: unknown[] = [siteId, type];
  if (!everyone) {
    seen.push(`e."author_id" = ?`);
    seenArgs.push(actor.userId);
  }
  if (!actor.can("content.read_private", type)) {
    seen.push(`(e."status" <> 'private' or e."author_id" = ?)`);
    seenArgs.push(actor.userId);
  }
  const from = `from "entries" e left join "users" u on u."id" = e."author_id"`;

  // The views, the authors and the dates come from one light question over everything this person may see.
  const light = await runner.all(
    `select e."status", u."name" as author_name, ${MOMENT} as moment ${from} where ${seen.join(" and ")}`,
    seenArgs,
  );
  const counts: Record<string, number> = {};
  const authors = new Set<string>();
  const moments: string[] = [];
  for (const r of light) {
    const status = String(r["status"]);
    counts[status] = (counts[status] ?? 0) + 1;
    if (r["author_name"]) authors.add(String(r["author_name"]));
    if (r["moment"] != null) moments.push(isoOf(r["moment"]));
  }
  const categories = (
    await runner.all(
      `select distinct t."name" from "entry_terms" et join "terms" t on t."id" = et."term_id"
         join "taxonomies" x on x."id" = t."taxonomy_id" join "entries" e on e."id" = et."entry_id"
         left join "users" u on u."id" = e."author_id"
        where x."key" = 'category' and ${seen.join(" and ")}`,
      seenArgs,
    )
  ).map((r) => String(r["name"]));

  // The question itself.
  const where = [...seen];
  const args = [...seenArgs];
  if (query.status && query.status !== "all") {
    where.push(`e."status" = ?`);
    args.push(query.status);
  }
  const words = query.words?.trim() ?? "";
  if (words !== "") {
    where.push(`(lower(e."title") like ? escape '\\' or lower(e."slug") like ? escape '\\')`);
    args.push(likeOf(words), likeOf(words));
  }
  if (query.category) {
    where.push(`exists (select 1 from "entry_terms" et join "terms" t on t."id" = et."term_id"
      join "taxonomies" x on x."id" = t."taxonomy_id"
      where et."entry_id" = e."id" and x."key" = 'category' and t."name" = ?)`);
    args.push(query.category);
  }
  if (query.author) {
    where.push(`u."name" = ?`);
    args.push(query.author);
  }
  if (query.between) {
    where.push(`${MOMENT} >= ? and ${MOMENT} < ?`);
    args.push(query.between.from, query.between.to);
  }
  const total = Number(
    (await runner.all(`select count(*) as n ${from} where ${where.join(" and ")}`, args))[0]?.[
      "n"
    ] ?? 0,
  );
  const size = (LIST_PAGE_SIZES as readonly number[]).includes(query.perPage ?? 0)
    ? query.perPage!
    : LIST_PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(Math.trunc(query.page ?? 1) || 1, 1), pages);
  const sort = query.sort ?? { column: "updated", descending: true };
  const direction = sort.descending ? "desc" : "asc";
  // Empty values last either way, as the table put them; the id keeps equal values in a fixed order from page to page.
  const by = ORDER[sort.column] ?? ORDER.updated;
  const rows = await runner.all(
    `select e."id", e."title", e."slug", e."status", e."author_id", e."updated_at", e."published_at",
            e."scheduled_at", e."plain_text", e."meta", u."name" as author_name
       ${from} where ${where.join(" and ")}
      order by case when ${by} is null then 1 else 0 end, ${by} ${direction}, e."id"
      limit ${size} offset ${(page - 1) * size}`,
    args,
  );
  return {
    entries: await listedFrom(runner, rows),
    total,
    page,
    counts,
    categories: categories.sort((a, b) => a.localeCompare(b)),
    authors: [...authors].sort((a, b) => a.localeCompare(b)),
    moments,
  };
}
