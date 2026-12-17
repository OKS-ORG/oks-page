// /admin/builder/frame?layout=<key>&with=<item>: a part (header, footer) or a page layout of the theme in use, drawn for
// the page builder's Site parts canvas (step 337, boards builder-site-parts and builder-post-layout). The layout is drawn
// by the server with the owner's drafts and every block's id, inside the slot marked data-oks-builder-content; the
// builder saves the draft a moment after each change and swaps the newly drawn slot in place, so the frame is never
// loaded again. Parts filled from each item (title, date, main photo...) are drawn from the item chosen in "Preview
// with" and marked purple; the item's own content shows as a dashed "goes here" box. A part is shown with a box for
// the page's content and the other part faded. Only for people who may change the site design.
import {
  loadThemeLayouts,
  loadPageFacts,
  partsFor,
  type DrawNode,
  type PageKind,
} from "@oks-page/core";
import { notFound } from "next/navigation";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { ArchiveContent, archiveTitle } from "./archive-view";
import { BuilderFrameReady } from "./builder-frame-ready";
import { loadPublishedEntry, loadTermArchive } from "./data/entries";
import { getRunner } from "./db";
import { ThemedPage, type ThemedPageInfo } from "./theme-layout";

const KEY = /^(templates|parts)\/([a-z0-9][a-z0-9-]{0,63})$/;

/** What a page layout is for, from its name: the kind of item that fills it by default. */
export function layoutItemType(
  name: string,
): "post" | "page" | "archive" | "search" | "home" | string {
  if (name === "single" || name.startsWith("single-post")) return "post";
  if (name.startsWith("single-")) return name.slice("single-".length).split("-")[0]!;
  if (name === "archive" || name === "category" || name === "tag" || name.startsWith("list-"))
    return "archive";
  if (name === "search") return "search";
  if (name === "home" || name === "index") return "home";
  return "page";
}

const FILLED = [
  "post-title",
  "post-meta",
  "breadcrumbs",
  "post-featured-image",
  "table-of-contents",
];

const css = (word: string) => `
${FILLED.map((t) => `[data-oks-kind="${t}"]`).join(",")}{outline:1.5px dashed #7c3aed;outline-offset:3px;border-radius:6px;background-color:rgba(124,58,237,.14)}
[data-oks-kind="post-featured-image"]{position:relative;min-height:120px}
[data-oks-kind="post-featured-image"]::after,[data-oks-kind="post-title"]::after{content:"Filled from each ${word}";position:absolute;top:8px;right:8px;z-index:5;padding:1px 8px;border-radius:6px;background:#7c3aed;color:#fff;font:600 12px/18px system-ui,sans-serif;letter-spacing:0;text-transform:none;pointer-events:none}
[data-oks-kind="post-title"]{position:relative}
[data-oks-kind="post-title"]::after{top:-26px;right:0}
.oks-builder-fill{box-sizing:border-box;margin:28px auto;max-width:1100px;padding:56px 24px;border:2px dashed #c4c4cc;border-radius:12px;text-align:center;color:#6b7280;font:15px/1.5 system-ui,sans-serif}
.oks-builder-fill b{display:block;margin-bottom:4px;color:#111827;font-size:16px;font-weight:600}
.oks-section-builder-other{opacity:.5;filter:grayscale(1);pointer-events:none}
.oks-builder-other-note{margin:0;padding:6px 24px 14px;text-align:end;color:#6b7280;font:13px/1.4 system-ui,sans-serif}
.oks-editor-empty{display:inline-block;margin:0;padding:2px 8px;border:1px dashed currentColor;border-radius:4px;font:500 12px/18px system-ui,sans-serif;letter-spacing:0;text-transform:none;white-space:nowrap;opacity:.6;inline-size:max-content;max-inline-size:100%;justify-self:start;align-self:start;margin:2px 6px 2px 0}
.oks-section-builder-popup-stage{display:grid;place-items:center;min-height:560px;padding:56px 24px;background:linear-gradient(rgba(17,19,24,.55),rgba(17,19,24,.55)),repeating-linear-gradient(135deg,#e5e7eb 0 14px,#f3f4f6 14px 28px)}
.oks-section-builder-popup-box{position:relative;box-sizing:border-box;width:min(720px,100%);padding:40px 56px 40px 40px;background-color:var(--oks-site-background,var(--oks-color-surface,#fff));color:var(--oks-site-text,#111827);box-shadow:0 24px 64px rgba(0,0,0,.3)}
.oks-builder-popup-x{position:absolute;top:10px;right:14px;z-index:2;font:400 26px/1 system-ui,sans-serif;color:#6b7280}
`;

const fill = (title: string, line: string) =>
  `<div class="oks-builder-fill"><b>${title}</b>${line}</div>`;

/** The item that fills the layout: the one asked for, else the newest of the layout's kind. */
async function itemFor(
  siteId: string,
  name: string,
  asked: string,
): Promise<{ info: ThemedPageInfo; kind: PageKind; word: string; entryId?: string }> {
  const runner = getRunner();
  const type = layoutItemType(name);
  let pick = asked;
  if (!pick) {
    if (type === "search") pick = "search";
    else if (type === "archive") {
      const term = await runner.all(
        `select x."key", t."slug" from "terms" t join "taxonomies" x on x."id" = t."taxonomy_id"
          where x."site_id" = ? and x."key" = 'category' order by t."name" limit 1`,
        [siteId],
      );
      pick = term[0] ? `archive:category/${String(term[0]["slug"])}` : "search";
    } else if (type === "home") pick = "entry:home";
    else {
      const row = await runner.all(
        `select "slug" from "entries" where "site_id" = ? and "type_key" = ? and "status" = 'published'
          and "locale" = '' order by "published_at" desc limit 1`,
        [siteId, type],
      );
      pick = row[0] ? `entry:${String(row[0]["slug"])}` : "entry:home";
    }
  }
  if (pick === "search")
    return {
      info: {
        title: "Search",
        content: fill("Search results go here", "Each search fills this space."),
        meta: null,
        isFront: false,
      },
      kind: { kind: "search" },
      word: "search",
    };
  if (pick.startsWith("archive:")) {
    const archive = await loadTermArchive(pick.slice("archive:".length));
    if (archive)
      return {
        info: {
          title: archiveTitle(archive),
          content: <ArchiveContent archive={archive} />,
          meta: null,
          isFront: false,
        },
        kind: { kind: "archive", termKind: archive.kind, slug: archive.slug },
        word: "list",
      };
  }
  const slug = pick.startsWith("entry:") ? pick.slice("entry:".length) : "home";
  const entry = (await loadPublishedEntry(slug)) ?? (await loadPublishedEntry("home"));
  if (!entry) notFound();
  const word = entry.type === "post" ? "post" : entry.type === "page" ? "page" : "item";
  const own =
    word === "post"
      ? fill(
          "The post's own writing goes here",
          "Written in the post editor. The layout around it stays the same for every post.",
        )
      : fill(
          `The ${word}'s own content goes here`,
          `Each ${word} fills this space with its own sections.`,
        );
  return {
    info: {
      title: entry.title,
      content: <div dangerouslySetInnerHTML={{ __html: own }} />,
      meta:
        entry.type === "post"
          ? {
              publishedAt: entry.publishedAt,
              authorName: entry.authorName,
              readingMinutes: entry.readingMinutes,
            }
          : null,
      isFront: entry.slug === "home",
    },
    kind: { kind: "entry", type: entry.type, slug: entry.slug, chosen: entry.layout, id: entry.id },
    word,
    entryId: entry.id,
  };
}

export async function BuilderLayoutFrame({
  layoutKey,
  asked,
}: {
  layoutKey: string;
  asked: string;
}) {
  const member = await signedInMember();
  if (!member || !(await actorOf(member)).can("themes.manage")) notFound();
  const match = KEY.exec(layoutKey);
  if (!match) notFound();
  const [, folder, name] = match as unknown as [string, "templates" | "parts", string];
  const runner = getRunner();
  const [edit, plain] = await Promise.all([
    loadThemeLayouts(runner, member.siteId, { drafts: true, split: true }),
    loadThemeLayouts(runner, member.siteId, { drafts: true }),
  ]);
  if (!edit || !plain) notFound();
  const item = await itemFor(member.siteId, folder === "templates" ? name : "home", asked);
  const facts = item.entryId ? await loadPageFacts(runner, item.entryId) : {};
  const parts = partsFor(plain, item.kind, facts);
  let layout: DrawNode[];
  if (folder === "templates") {
    if (!Object.hasOwn(edit.templates, name)) notFound();
    layout = edit.templates[name]!;
  } else if (name.startsWith("popup-")) {
    if (!Object.hasOwn(edit.parts, name)) notFound();
    // A popup (step 338): its box over the page, dimmed, with the header faded behind.
    const header = Object.keys(plain.parts).find(
      (p) =>
        p.includes("header") && !p.startsWith("popup-") && !plain.rules?.[`parts/${p}`]?.replaces,
    );
    layout = [
      ...(header
        ? [
            {
              kind: "site",
              type: "section",
              props: { name: "builder-other", tag: "div" },
              children: [{ kind: "site", type: "part", props: { name: header }, children: [] }],
            } satisfies DrawNode,
          ]
        : []),
      {
        kind: "site",
        type: "section",
        props: { name: "builder-popup-stage", tag: "div" },
        children: [
          {
            kind: "site",
            type: "section",
            props: { name: "builder-popup-box", tag: "div" },
            children: [
              {
                kind: "html",
                html: '<span class="oks-builder-popup-x" aria-hidden="true">×</span>',
              },
              ...edit.parts[name]!,
            ],
          },
        ],
      },
    ];
  } else {
    if (!Object.hasOwn(edit.parts, name)) notFound();
    // The part itself, a box for the page's content, and the other part (header or footer) faded.
    const base = plain.rules?.[`parts/${name}`]?.replaces ?? name;
    const footer = base.includes("footer");
    const other = footer
      ? Object.keys(plain.parts).find(
          (p) =>
            p.includes("header") &&
            !p.startsWith("popup-") &&
            !plain.rules?.[`parts/${p}`]?.replaces,
        )
      : Object.keys(plain.parts).find(
          (p) =>
            p.includes("footer") &&
            !p.startsWith("popup-") &&
            !plain.rules?.[`parts/${p}`]?.replaces,
        );
    const faded: DrawNode[] = other
      ? [
          {
            kind: "site",
            type: "section",
            props: { name: "builder-other", tag: "div" },
            children: [{ kind: "site", type: "part", props: { name: other }, children: [] }],
          },
          {
            kind: "html",
            html: `<p class="oks-builder-other-note">${footer ? "Header" : "Footer"} · edit it in Site parts</p>`,
          },
        ]
      : [];
    const box: DrawNode = {
      kind: "html",
      html: fill("Page content goes here", "Each page fills this space with its own sections."),
    };
    layout = footer ? [...faded, box, ...edit.parts[name]!] : [...edit.parts[name]!, box, ...faded];
  }
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: css(item.word) }} />
      <BuilderFrameReady />
      <div data-oks-builder-content="" data-oks-layout={layoutKey}>
        <ThemedPage layout={layout} parts={parts} page={item.info} editor />
      </div>
    </>
  );
}
