// /admin/site-parts?key=parts/header: Site parts in the page builder (step 337). Loads the theme in use, its headers,
// footers and page layouts with where each shows and how many pages use it, the part to open, the rules and the words
// for every rule the owner can pick, and the items a layout can be previewed with. For people who may change the site
// design.
import {
  entriesLinking,
  SECTION_GROUP_LABELS,
  SECTION_GROUPS,
  getSavedSection,
  listSavedSections,
  getLayout,
  isSetupDone,
  layoutUsage,
  listLayouts,
  loadThemeLayouts,
  loadThemeVersion,
  typesWithoutLayout,
} from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { loadSectionLibrary } from "./section-library-data";
import {
  SitePartsScreen,
  type PartRow,
  type PreviewItem,
  type RuleChoice,
} from "./site-parts-screen";

export const metadata: Metadata = { title: "Site parts", robots: { index: false } };

/** Where a layout shows by its name, before any rule. */
function usualWords(key: string, typeLabels: Map<string, string>): string {
  const name = key.slice(key.indexOf("/") + 1);
  if (key.startsWith("parts/popup-")) return "Not shown yet: add a rule";
  if (key.startsWith("parts/")) return "Whole site";
  if (name === "single" || name === "single-post") return "All posts";
  if (name.startsWith("single-")) return `All ${typeLabels.get(name.slice(7)) ?? name.slice(7)}`;
  if (name === "page") return "All pages";
  if (name === "front-page") return "Home";
  if (name === "home") return "The list of newest posts";
  if (name === "archive") return "Blog, categories, tags";
  if (name.startsWith("list-"))
    return `The list of ${typeLabels.get(name.slice(5)) ?? name.slice(5)}`;
  if (name === "search") return "Search page";
  if (name === "index") return "Anything without its own layout";
  if (name.startsWith("custom-")) return "Pages that choose it";
  return "Pages that choose it";
}

export default async function SitePartsPage({
  searchParams,
}: {
  searchParams: Promise<{ key?: string }>;
}) {
  await connection();
  const runner = getRunner();
  if (!(await isSetupDone(runner))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("themes.manage")) redirect("/admin");
  const siteId = member.siteId;
  const active = await runner.all(
    `select "id" from "themes" where "site_id" = ? and "is_active" = ? and "source" = 'runtime'`,
    [siteId, true],
  );
  const themeId = active[0] ? String(active[0]["id"]) : null;
  const found = themeId ? await loadThemeVersion(runner, siteId, themeId) : null;
  const listed = themeId ? await listLayouts(runner, actor, siteId, themeId) : null;
  const layouts = themeId
    ? await loadThemeLayouts(runner, siteId, { themeId, drafts: true, split: true })
    : null;
  const savedAny = await listSavedSections(runner, actor, siteId);
  if (
    !themeId ||
    !found ||
    !listed?.ok ||
    ((!layouts || listed.layouts.length === 0) && !(savedAny.ok && savedAny.sections.length > 0))
  )
    return (
      <AdminFrame title="Site parts">
        <p>The theme in use has no parts to change. Choose a theme in Themes first.</p>
      </AdminFrame>
    );

  const typeRows = await runner.all(
    `select "key", "label" from "content_types" where "site_id" = ? order by "label"`,
    [siteId],
  );
  const typeLabels = new Map(
    typeRows.map((t) => [String(t["key"]), String(t["label"]).toLowerCase()]),
  );
  const rules = layouts?.rules ?? {};
  const rows: PartRow[] = [];
  for (const l of listed.layouts) {
    let count: number | null = null;
    if (l.kind === "template" && layouts) {
      const usage = await layoutUsage(runner, siteId, layouts, l.key);
      count = Object.values(usage.entries).reduce((a, b) => a + b, 0);
    }
    rows.push({
      key: l.key,
      title: l.title,
      usual: usualWords(l.key, typeLabels),
      count,
      replaces: rules[l.key]?.replaces ?? null,
      hasDraft: l.hasDraft,
      outdated: l.state === "owner-outdated",
      made: l.state === "owner-made",
    });
  }
  // Headers first, then their variants, then footers; page layouts: posts, pages, lists, then the rest.
  const order = (r: PartRow) => {
    const n = r.key.slice(r.key.indexOf("/") + 1);
    const family = r.replaces ?? n;
    if (n.startsWith("popup-")) return 50;
    if (r.key.startsWith("parts/"))
      return (family.includes("footer") ? 20 : 0) + (r.replaces ? 1 : 0);
    if (n === "single" || n.startsWith("single-")) return 30;
    if (n.startsWith("custom-")) return 31;
    if (n === "page" || n === "front-page") return 32;
    if (n === "home" || n === "archive" || n.startsWith("list-")) return 33;
    if (n === "search") return 34;
    return 40;
  };
  rows.sort((a, b) => order(a) - order(b) || a.title.localeCompare(b.title));
  // Synced sections (step 345): the same on every page that uses them, so they are changed here.
  const saved = savedAny;
  for (const s of saved.ok ? saved.sections : []) {
    const uses = await entriesLinking(runner, siteId, s.id);
    rows.push({
      key: `sections/${s.id}`,
      title: s.name,
      group: s.group,
      usual: uses.length > 0 ? "Synced" : !s.synced ? "Added as a copy" : "Not on a page yet",
      count: uses.length,
      replaces: null,
      hasDraft: s.hasDraft,
      outdated: false,
    });
  }

  const asked = (await searchParams).key ?? "";
  const first =
    rows.find((r) => r.key === asked) ?? rows.find((r) => r.key === "parts/header") ?? rows[0]!;
  const firstSection = first.key.startsWith("sections/")
    ? await getSavedSection(runner, actor, siteId, first.key.slice("sections/".length))
    : null;
  const detail = firstSection ? null : await getLayout(runner, actor, siteId, themeId, first.key);
  const initialBlocks = firstSection
    ? firstSection.ok
      ? (firstSection.section.draft ?? firstSection.section.published)
      : []
    : detail?.ok
      ? (detail.layout.draft ?? detail.layout.published ?? detail.layout.theme ?? [])
      : [];

  // The words of every rule the owner can pick.
  const [terms, pages, writers, entries] = await Promise.all([
    runner.all(
      `select x."key", t."slug", t."name" from "terms" t join "taxonomies" x on x."id" = t."taxonomy_id"
        where x."site_id" = ? and x."key" in ('category', 'tag') order by x."key", t."name" limit 200`,
      [siteId],
    ),
    runner.all(
      `select "id", "title", "type_key" from "entries" where "site_id" = ? and "status" = 'published'
        and "locale" = '' order by "type_key", "title" limit 300`,
      [siteId],
    ),
    runner.all(
      `select distinct u."id", u."name" from "users" u join "entries" e on e."author_id" = u."id"
        where e."site_id" = ? order by u."name" limit 100`,
      [siteId],
    ),
    runner.all(
      `select "slug", "title", "type_key" from "entries" where "site_id" = ? and "status" = 'published'
        and "locale" = '' order by "published_at" desc limit 300`,
      [siteId],
    ),
  ]);
  const ruleChoices: RuleChoice[] = [
    { value: "site", label: "Whole site" },
    { value: "posts", label: "All posts" },
    ...typeRows
      .filter((t) => !["post", "page"].includes(String(t["key"])))
      .map((t) => ({
        value: `type:${String(t["key"])}`,
        label: `All ${String(t["label"]).toLowerCase()}`,
      })),
    { value: "type:page", label: "All pages" },
    ...terms.map((t) => ({
      value: `${String(t["key"])}:${String(t["slug"])}`,
      label: `${String(t["key"]) === "category" ? "Category" : "Tag"} · ${String(t["name"])}`,
    })),
    ...pages.map((p) => ({
      value: `page:${String(p["id"])}`,
      label: `${String(p["type_key"]) === "post" ? "Post" : "Page"} · ${String(p["title"]) || "(no title)"}`,
    })),
    ...writers.map((w) => ({
      value: `author:${String(w["id"])}`,
      label: `Writer · ${String(w["name"])}`,
    })),
  ];
  const items: PreviewItem[] = [
    ...entries.map((e) => ({
      value: `entry:${String(e["slug"])}`,
      label: String(e["title"]) || "(no title)",
      type: String(e["type_key"]),
    })),
    ...terms.map((t) => ({
      value: `archive:${String(t["key"])}/${String(t["slug"])}`,
      label: `${String(t["key"]) === "category" ? "Category" : "Tag"}: ${String(t["name"])}`,
      type: "archive",
    })),
  ];
  const types = (await typesWithoutLayout(runner, siteId, themeId)).map((t) => ({
    value: t.key,
    label: t.label.toLowerCase(),
  }));

  return (
    <AdminFrame title="Site parts" rail ownBar>
      <SitePartsScreen
        themeId={themeId}
        themeName={found.version.name}
        rows={rows}
        initialKey={first.key}
        initialBlocks={initialBlocks as unknown[]}
        initialPlace={rules[first.key] ?? null}
        rules={rules}
        ruleChoices={ruleChoices}
        items={items}
        types={types}
        sectionGroups={SECTION_GROUPS.map((g) => ({ value: g, label: SECTION_GROUP_LABELS[g] }))}
        sectionLibrary={await loadSectionLibrary(siteId, actor)}
      />
    </AdminFrame>
  );
}
