// The server side of the list screens: only a signed-in member who may edit this kind of content sees them. The database
// finds the page of the list (the view, the words searched for, the filters, the order and the page are in the address), so
// every entry of a large site can be listed and found (audit gap R2).
import {
  ENTRY_SORT_COLUMNS,
  findEntries,
  isSetupDone,
  listTrash,
  loadGeneralSettings,
  offeredTemplates,
  pendingCommentCount,
  STATUSES,
  type EntryQuery,
  type EntrySortColumn,
} from "@oks-page/core";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { signedInMember } from "./admin-session";
import { ContentList, type ListAddress } from "./content-list";
import { libraryPictures } from "./data/entries";
import { getRunner } from "./db";
import { listExtras } from "./list-extras";
import { monthOf, monthRange } from "./list-words";

export interface ContentKind {
  type: string;
  segment: string;
  singular: string;
  title: string;
  /** A type the site made: the word for many ("cakes") and what comes before its entries' names ("shop/"). */
  plural?: string;
  prefix?: string;
}

type Params = Partial<Record<keyof ListAddress | "view", string | string[]>>;

const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value)?.slice(0, 200) ?? "";

/** What the address asks for, with anything unknown left out. */
export function readListAddress(params: Params): ListAddress {
  const status = one(params.status);
  const sort = one(params.sort);
  const page = Number(one(params.page));
  return {
    status: (STATUSES as string[]).includes(status) ? status : "",
    q: one(params.q),
    category: one(params.category),
    author: one(params.author),
    month: /^\d{4}-\d{2}$/.test(one(params.month)) ? one(params.month) : "",
    sort: (ENTRY_SORT_COLUMNS as string[]).includes(sort) ? sort : "",
    dir: one(params.dir) === "asc" ? "asc" : "",
    page: Number.isInteger(page) && page > 1 ? String(page) : "",
    per: ["10", "25"].includes(one(params.per)) ? one(params.per) : "",
  };
}

export async function ContentListPage({
  kind,
  searchParams,
}: {
  kind: ContentKind;
  searchParams?: Promise<Params>;
}) {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  const params = (await searchParams) ?? {};
  const view = one(params.view) === "trash" ? "trash" : "all";
  const address = readListAddress(params);
  const { timeZone } = await loadGeneralSettings(getRunner(), member.siteId);
  // Months are counted in the site's time zone; a site without one counts them in UTC, as the server cannot know the browser's.
  const zone = timeZone ?? "UTC";
  const between = address.month ? monthRange(address.month, zone) : null;
  const query: EntryQuery = {
    status: address.status || "all",
    words: address.q,
    category: address.category,
    author: address.author,
    ...(between ? { between } : {}),
    ...(address.sort
      ? { sort: { column: address.sort as EntrySortColumn, descending: address.dir !== "asc" } }
      : {}),
    page: Number(address.page) || 1,
    ...(address.per ? { perPage: Number(address.per) } : {}),
  };
  const found = await findEntries(getRunner(), actor, member.siteId, kind.type, query);
  const trashed = await listTrash(getRunner(), actor, member.siteId, kind.type);
  // The extra columns of the board (step 305): visits, menus, the home page and the blog, a post's first tag.
  const { statsOn, extras } = await listExtras(getRunner(), member.siteId, found.entries, {
    visits: actor.can("settings.manage"),
  });
  const library = await libraryPictures(found.entries.map((e) => e.picture));
  const pictures = Object.fromEntries([...library].map(([id, picture]) => [id, picture.url]));
  const months = new Map(
    found.moments.map((iso) => {
      const m = monthOf(iso, zone);
      return [m.value, m.label] as const;
    }),
  );
  // Comments are on posts: the posts' own screen says how many wait, to those who may decide on them.
  const waiting =
    kind.type === "post" && actor.can("comments.moderate")
      ? await pendingCommentCount(getRunner(), member.siteId)
      : 0;
  return (
    <AdminFrame
      title={kind.title}
      ownHead
      // A type the site made shows the small trail "Content" above its title (content-cakes.html).
      breadcrumbs={
        kind.plural
          ? [{ label: "Content", href: "/admin/content" }, { label: kind.title }]
          : [{ label: kind.title }]
      }
    >
      <ContentList
        title={kind.title}
        type={kind.type}
        segment={kind.segment}
        singular={kind.singular}
        {...(kind.plural ? { plural: kind.plural, prefix: kind.prefix ?? "" } : {})}
        entries={found.entries}
        total={found.total}
        page={found.page}
        counts={found.counts}
        choices={{
          categories: found.categories,
          authors: found.authors,
          months: [...months]
            .sort(([a], [b]) => b.localeCompare(a))
            .map(([value, label]) => ({ value, label })),
        }}
        address={address}
        trashed={trashed}
        view={view}
        canAdd={actor.can("content.create", kind.type)}
        timeZone={timeZone}
        pictures={pictures}
        extras={extras}
        statsOn={statsOn}
        {...(kind.type === "page"
          ? { templates: await offeredTemplates(getRunner(), member.siteId) }
          : {})}
        waiting={waiting}
        canManageTerms={kind.type === "post" && actor.can("content.publish_any")}
      />
    </AdminFrame>
  );
}
