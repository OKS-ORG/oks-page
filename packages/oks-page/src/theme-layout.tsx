// A public page drawn from a layout of the theme in use (spec 05, section 7). Ordinary content in the layout was written
// to HTML by the core's block writer; the site blocks are drawn here with live data: the site title and logo, menus,
// the page's title and content, post details, the newest posts, a search form, breadcrumbs, sections, and parts
// (headers and footers). The limits of the theme checker are kept here too, so even a changed row cannot loop or grow.
import { getLatestPosts, getTermList, getLook, getSiteInfo, getSiteMenu } from "@data";
import {
  MAX_EXPANDED_BLOCKS,
  MAX_PART_DEPTH,
  type DrawNode,
  type PublicMenuItem,
} from "@oks-page/core";
import { Fragment, cloneElement, type ReactElement, type ReactNode } from "react";

import { BlockBehaviour } from "./block-behaviour";
import { ConsentNotice } from "./consent-notice";
import { HIDE_CSS } from "./hide-css";
import { POPUP_CSS } from "./popup-css";
import { STICKY_CSS } from "./sticky-css";
import type { Look, PictureView, PostSummary, TermList } from "./data/types";
import { PostsList } from "./posts-list";
import { EntryPictures } from "./entry-pictures";
import { LINK, LookStyles, MenuList } from "./public-frame";
import { ModeButton } from "./color-mode-switch";
import { MenuIcon, SearchIcon } from "./site-icons";
import {
  BusinessContact,
  BusinessHoursList,
  Copyright,
  isoDay,
  readableDay,
  SiteCredit,
  SiteTagline,
  SocialLinks,
  TermLinks,
} from "./site-blocks-more";
import { styleFileUrl } from "./site-style";
import { splitMenu } from "./menu-half";

export { HIDE_CSS };

/** What the layout needs to know about the page it draws. */
export interface ThemedPageInfo {
  /** The page's main heading. */
  title: string;
  /** The page's own content (the entry's text, a list of posts, search results). */
  content: ReactNode;
  /** The parts of the text, and the text with an anchor on each: used when the layout lists them ("On this page"). */
  parts?: { list: { id: string; title: string }[]; content: ReactNode };
  /** The page numbers of a list; drawn by the layout's page-number block, or after the content without one. */
  pager?: ReactNode;
  /** The featured picture of the entry; drawn by the layout's picture block, or above the content without one. */
  picture?: PictureView | null;
  /** For a post: when it was published, by whom, and how long it takes to read. */
  meta: {
    publishedAt: number;
    authorName: string;
    readingMinutes?: number;
    /** The post's address: a list of the newest posts on it leaves the post itself out (step 342). */
    slug?: string;
  } | null;
  /** True on the front page (no breadcrumbs there). */
  isFront: boolean;
  /** The static export marks the content for its search index. */
  pagefind?: boolean;
}

const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
/**
 * Hiding a block on some screens (spec 06, PB-97), with the default breakpoints: phone up to 767 px, tablet 768 to
 * 1024 px, desktop from 1025 px. Mobile-first with min-width only (spec 06, section 4): a later rule wins, so a block
 * hidden on phone and tablet shows again from 1025 px. The wrapper takes no room of its own (display: contents).
 */
const SCREEN_WORDS: Record<string, string> = {
  phone: "phone",
  tablet: "tablet",
  desktop: "desktop",
};
const hiddenWords = (hide: string[]): string =>
  `Hidden on ${hide.map((s) => SCREEN_WORDS[s] ?? s).join(" and ")}`;
const SECTION_TAGS = new Set(["section", "header", "footer", "main", "aside", "nav", "div"]);
const text = (value: unknown, most: number): string | null =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, most) : null;
const placeOf = (props: Record<string, unknown>): string =>
  typeof props["place"] === "string" && NAME.test(props["place"]) ? props["place"] : "primary";
const MENU_LABELS: Record<string, string> = { primary: "Main menu", footer: "Footer menu" };
/** What the editor's preview shows for a block that draws nothing. */
/** A piece drawn by calling it (it has no state), with its place in the list; null when it has nothing to show. */
const keyed = (key: number, drawn: ReactElement | null): ReactElement | null =>
  drawn ? cloneElement(drawn, { key }) : null;

/** The tag of an empty theme block in the builder: its name ("More menu"), and what to do in its tooltip. */
function emptyTag(type: string, props: Record<string, unknown>): { name: string; hint: string } {
  const [name, hint] = (EMPTY_LABELS[type] ?? `${type} · nothing to show yet`).split(" · ");
  const label = typeof props["label"] === "string" ? props["label"].trim() : "";
  return {
    name: type === "menu" && label && label.toLowerCase() !== "menu" ? `${label} menu` : name!,
    hint: hint ?? "",
  };
}

/** What an empty theme block shows in the builder: what it is, and why it is empty or where to fill it (step 344). */
const EMPTY_LABELS: Record<string, string> = {
  "site-logo": "Logo · add one in Settings › General",
  menu: "Menu · no links yet: add them in Themes › Menus",
  "post-meta": "Date and author · shown on posts",
  "table-of-contents": "On this page · shown when the text has headings",
  "query-loop": "Latest posts · none published yet",
  breadcrumbs: "Breadcrumbs · shown on every page but Home",
  "post-featured-image": "Featured picture · shown when the item has one",
  pagination: "Page numbers · shown when there is more than one page",
  part: "Header or footer · empty",
  "linked-section": "Linked section · empty",
  "mode-button": "Light or dark switch · turned off in Settings",
  "menu-button": "Menu button · shown when the menu has links",
  "site-tagline": "Tagline · write one in Settings › General",
  "social-links": "Social pages · add them in Business details",
  "business-hours": "Opening hours · add them in Business details",
  "business-contact": "Address and phone · add them in Business details",
  "category-list": "Categories · none with posts yet",
  "tag-list": "Tags · none with posts yet",
};

/** The menu places and whether a list of posts is used, so the data is read once before drawing. */
function needs(nodes: DrawNode[], parts: Record<string, DrawNode[]>) {
  const places = new Set<string>();
  let posts = false;
  let picture = false;
  let pagination = false;
  let contents = false;
  let categories = false;
  let tags = false;
  let seen = 0;
  const walk = (list: DrawNode[], depth: number) => {
    for (const node of list) {
      if (node.kind !== "site" || ++seen > MAX_EXPANDED_BLOCKS) continue;
      if (node.type === "menu" || node.type === "menu-button") places.add(placeOf(node.props));
      if (node.type === "query-loop") posts = true;
      if (node.type === "post-featured-image") picture = true;
      if (node.type === "pagination") pagination = true;
      if (node.type === "table-of-contents") contents = true;
      if (node.type === "category-list") categories = true;
      if (node.type === "tag-list") tags = true;
      if (node.type === "section" || node.type === "linked-section") walk(node.children, depth);
      if (node.type === "part" && depth < MAX_PART_DEPTH) {
        const name = node.props["name"];
        if (typeof name === "string" && Object.hasOwn(parts, name)) walk(parts[name]!, depth + 1);
      }
    }
  };
  walk(nodes, 0);
  return { places: [...places], posts, picture, pagination, contents, categories, tags };
}

export async function ThemedPage({
  layout,
  parts,
  page,
  before,
  editor = false,
  look: givenLook,
}: {
  /** A look chosen by the caller (the preview of a theme); the site's own look when left out. */
  look?: Look;
  layout: DrawNode[];
  parts: Record<string, DrawNode[]>;
  page: ThemedPageInfo;
  /** Drawn before the layout (the preview notice). */
  before?: ReactNode;
  /**
   * The site editor's preview: every block is wrapped in an element that carries its id, so a click can select it, and
   * a block that shows nothing here (no logo yet, an empty menu) shows its name instead.
   */
  editor?: boolean;
}) {
  const wanted = needs(layout, parts);
  const noTerms: TermList = { terms: [], total: 0, postsHref: null };
  const [site, look, latest, categoryList, tagList, ...menuLists] = await Promise.all([
    getSiteInfo(),
    givenLook ?? getLook(),
    wanted.posts ? getLatestPosts() : Promise.resolve([] as PostSummary[]),
    wanted.categories ? getTermList("category") : Promise.resolve(noTerms),
    wanted.tags ? getTermList("tag") : Promise.resolve(noTerms),
    ...wanted.places.map((place) => getSiteMenu(place)),
  ]);
  const menus = new Map<string, PublicMenuItem[]>(
    wanted.places.map((place, i) => [place, menuLists[i] as PublicMenuItem[]]),
  );

  let left = MAX_EXPANDED_BLOCKS;
  let searchForms = 0;
  // A light or dark switch drawn by the theme (step 341): the small floating one is then left out.
  let modeSwitches = 0;
  let hiding = false;
  // A header kept at the top of the screen (Site parts › Header options).
  let sticking = false;
  // A popup on the page (Site parts › Popups, step 338).
  let popping = false;
  const draw = (nodes: DrawNode[], depth: number, stack: string[]): ReactNode[] =>
    nodes.map((node, i) => {
      let drawn = drawNode(node, i, depth, stack);
      const hide = node.hide ?? [];
      if (!editor || !node.id) {
        if (hide.length === 0 || drawn === null) return drawn;
        hiding = true;
        return (
          <div key={i} className={["oks-hide", ...hide.map((s) => `oks-hide-${s}`)].join(" ")}>
            {drawn}
          </div>
        );
      }
      if (drawn === null && node.kind === "site") {
        const tag = emptyTag(node.type, node.props);
        drawn = (
          <span
            className="oks-editor-empty"
            title={tag.hint ? `${tag.name}: ${tag.hint}` : tag.name}
          >
            {tag.name}
          </span>
        );
      }
      // In the editor a hidden block stays in place, faded at the sizes it is hidden on, so it can still be selected.
      return (
        <div
          key={i}
          data-oks-block={node.id}
          data-oks-id={node.id}
          {...(node.kind === "site" ? { "data-oks-kind": node.type } : {})}
          className={["oks-editor-block", ...hide.map((s) => `oks-editor-hidden-${s}`)].join(" ")}
          {...(hide.length > 0 ? { title: hiddenWords(hide) } : {})}
        >
          {drawn}
        </div>
      );
    });
  const drawNode = (node: DrawNode, i: number, depth: number, stack: string[]): ReactNode => {
    if (--left < 0) return null;
    if (node.kind === "html")
      return <div key={i} className="oks-blocks" dangerouslySetInnerHTML={{ __html: node.html }} />;
    const props = node.props;
    switch (node.type) {
      case "site-title":
        return (
          <p key={i} className="oks-site-title">
            <a href="/" style={LINK}>
              {site.siteName}
            </a>
          </p>
        );
      case "site-logo":
        return look.logo ? (
          <a key={i} href="/" className="oks-site-logo" style={LINK}>
            <img
              src={look.logo.url}
              alt={look.logo.alt}
              {...(look.logo.width && look.logo.height
                ? { width: look.logo.width, height: look.logo.height }
                : {})}
              style={{ maxBlockSize: "4rem", inlineSize: "auto" }}
            />
          </a>
        ) : null;
      case "menu": {
        const place = placeOf(props);
        const items = menus.get(place) ?? [];
        if (items.length === 0) return null;
        const label = text(props["label"], 60) ?? MENU_LABELS[place] ?? `Menu: ${place}`;
        // A header can ask for the menu split around the site's name (step 339): still one menu, as two lists.
        if (props["split"] === true) {
          const [first, second] = splitMenu(items);
          return (
            <nav key={i} aria-label={label} className={`oks-menu oks-menu-${place} oks-menu-split`}>
              <MenuList items={first} />
              {second.length > 0 ? <MenuList items={second} /> : null}
            </nav>
          );
        }
        return (
          <nav key={i} aria-label={label} className={`oks-menu oks-menu-${place}`}>
            <MenuList items={items} />
          </nav>
        );
      }
      case "post-title":
        return (
          <h1 key={i} className="oks-title">
            {page.title}
          </h1>
        );
      case "post-content":
        return (
          <div
            key={i}
            className="oks-content"
            {...(page.pagefind ? { "data-pagefind-body": "" } : {})}
          >
            {!wanted.picture && page.picture && page.meta ? (
              <EntryPictures pictures={[page.picture]} />
            ) : null}
            {wanted.contents && page.parts && page.parts.list.length > 1
              ? page.parts.content
              : page.content}
            {!wanted.pagination ? page.pager : null}
          </div>
        );
      case "post-meta":
        return page.meta ? (
          <p key={i} className="oks-post-meta">
            <time dateTime={isoDay(page.meta.publishedAt)}>
              {readableDay(page.meta.publishedAt, site.lang)}
            </time>
            {page.meta.authorName ? ` · ${page.meta.authorName}` : null}
            {props["readingTime"] === true && page.meta.readingMinutes
              ? ` · ${page.meta.readingMinutes} min read`
              : null}
          </p>
        ) : null;
      case "query-loop": {
        const count = Number(props["count"]);
        // On a post, the post itself is not one of the others to read (step 342).
        const own = page.meta?.slug;
        const shown = (own ? latest.filter((post) => post.slug !== own) : latest).slice(
          0,
          Number.isInteger(count) && count >= 1 && count <= 20 ? count : 5,
        );
        if (shown.length === 0) return null;
        // A plain list of titles and dates, unless the layout asks for more.
        return (
          <PostsList
            key={i}
            posts={shown}
            className="oks-latest-posts"
            heading="h3"
            lang={site.lang}
            show={{
              pictures: props["pictures"] === true,
              categories: props["categories"] === true,
              excerpts: props["excerpts"] === true,
            }}
          />
        );
      }
      case "site-tagline":
        return keyed(i, SiteTagline({ tagline: site.tagline }));
      case "social-links":
        return keyed(i, SocialLinks({ business: site.business, props }));
      case "business-hours":
        return keyed(i, BusinessHoursList({ business: site.business, props, lang: site.lang }));
      case "business-contact":
        return keyed(i, BusinessContact({ business: site.business, props }));
      case "copyright":
        return <Copyright key={i} siteName={site.siteName} year={site.year} />;
      case "site-credit":
        return keyed(i, SiteCredit());
      case "category-list":
        return keyed(i, TermLinks({ list: categoryList, kind: "category", props }));
      case "tag-list":
        return keyed(i, TermLinks({ list: tagList, kind: "tag", props }));
      case "search-link":
        // The header's search icon (step 341): the search page, where the box waits.
        return (
          <a key={i} href="/search" className="oks-search-link" aria-label="Search the site">
            <SearchIcon />
          </a>
        );
      case "mode-button":
        // Only when the owner lets visitors choose (Settings › Appearance).
        if (!look.modeSwitch) return null;
        modeSwitches += 1;
        return <ModeButton key={i} />;
      case "menu-button": {
        // The phone's menu (step 341): a button that opens the menu below the header. A plain disclosure, so it works
        // before the page's scripts run; the site's links close it after a choice, a press outside it or Escape.
        const place = placeOf(props);
        const items = menus.get(place) ?? [];
        if (items.length === 0) return null;
        if (look.modeSwitch) modeSwitches += 1;
        return (
          <details key={i} className="oks-menu-panel">
            <summary aria-label="Menu">
              <MenuIcon />
            </summary>
            <nav aria-label="Menu" className={`oks-menu oks-menu-${place}`}>
              <MenuList items={items} />
              {look.modeSwitch ? <ModeButton labelled /> : null}
            </nav>
          </details>
        );
      }
      case "search-form": {
        const id = `oks-search-${++searchForms}`;
        return (
          <form key={i} role="search" action="/search" method="get" className="oks-search-form">
            <label htmlFor={id}>Search this site</label>{" "}
            <input id={id} type="search" name="q" maxLength={200} />{" "}
            <button type="submit">Search</button>
          </form>
        );
      }
      case "breadcrumbs":
        return page.isFront ? null : (
          <nav key={i} aria-label="Breadcrumb" className="oks-breadcrumbs">
            <ol>
              <li>
                <a href="/">Home</a>
              </li>
              <li aria-current="page">{page.title}</li>
            </ol>
          </nav>
        );
      case "section": {
        const tag =
          typeof props["tag"] === "string" && SECTION_TAGS.has(props["tag"]) ? props["tag"] : "div";
        const name =
          typeof props["name"] === "string" && NAME.test(props["name"]) ? props["name"] : null;
        const Tag = tag as "div";
        if (name === "sticky" || name === "sticky-shrink") sticking = true;
        return (
          <Tag key={i} className={name ? `oks-section oks-section-${name}` : "oks-section"}>
            {draw(node.children, depth, stack)}
          </Tag>
        );
      }
      case "popup": {
        // Hidden until block-behaviour opens it: when, how often and between which dates come with it as data.
        const name =
          typeof props["name"] === "string" && NAME.test(props["name"]) ? props["name"] : null;
        if (!name || editor) return null;
        popping = true;
        const label = name.slice("popup-".length).replace(/-\d+$/, "").replace(/-/g, " ");
        const word = (key: string) =>
          typeof props[key] === "string" ? String(props[key]) : undefined;
        return (
          <div
            key={i}
            className="oks-popup"
            hidden
            role="dialog"
            aria-modal="true"
            aria-label={label.charAt(0).toUpperCase() + label.slice(1)}
            data-oks-popup={name}
            data-open={word("open")}
            data-seconds={
              typeof props["seconds"] === "number" ? String(props["seconds"]) : undefined
            }
            data-often={word("often")}
            data-from={word("from")}
            data-to={word("to")}
            data-phone={props["phone"] === false ? "no" : "yes"}
          >
            <div className="oks-popup-box" tabIndex={-1}>
              <button type="button" className="oks-popup-close" aria-label="Close">
                ×
              </button>
              {draw(node.children, depth, stack)}
            </div>
          </div>
        );
      }
      case "part": {
        const name = props["name"];
        if (
          typeof name !== "string" ||
          !Object.hasOwn(parts, name) ||
          stack.includes(name) ||
          depth >= MAX_PART_DEPTH
        )
          return null;
        return (
          <div key={i} className={`oks-part oks-part-${name}`} style={{ display: "contents" }}>
            {draw(parts[name]!, depth + 1, [...stack, name])}
          </div>
        );
      }
      case "table-of-contents":
        // A list of one part helps nobody.
        return page.parts && page.parts.list.length > 1 ? (
          <nav key={i} aria-label="On this page" className="oks-contents">
            <p>On this page</p>
            <ul>
              {page.parts.list.map((part) => (
                <li key={part.id}>
                  <a href={`#${part.id}`} style={LINK}>
                    {part.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null;
      case "pagination":
        return page.pager ? <Fragment key={i}>{page.pager}</Fragment> : null;
      case "post-featured-image":
        return page.picture ? (
          <div key={i} className="oks-featured-picture">
            <EntryPictures pictures={[page.picture]} />
          </div>
        ) : null;
      case "linked-section":
        // A saved section placed by reference; public pages get its blocks in place already (like a copy), so this
        // is only reached in the site editor, where the whole section is one block to select.
        return node.children.length > 0 ? (
          <Fragment key={i}>{draw(node.children, depth, stack)}</Fragment>
        ) : null;
      default:
        // Unknown site blocks are kept as data and not drawn.
        return null;
    }
  };

  const drawn = draw(layout, 0, []);
  return (
    <div lang={site.lang} dir={site.dir} className="oks-site">
      <LookStyles look={look} floatingSwitch={modeSwitches === 0} />
      {hiding ? (
        look.styleFiles ? (
          <link rel="stylesheet" href={styleFileUrl(HIDE_CSS)} />
        ) : (
          <style dangerouslySetInnerHTML={{ __html: HIDE_CSS }} />
        )
      ) : null}
      {sticking ? (
        look.styleFiles ? (
          <link rel="stylesheet" href={styleFileUrl(STICKY_CSS)} />
        ) : (
          <style dangerouslySetInnerHTML={{ __html: STICKY_CSS }} />
        )
      ) : null}
      {popping ? (
        look.styleFiles ? (
          <link rel="stylesheet" href={styleFileUrl(POPUP_CSS)} />
        ) : (
          <style dangerouslySetInnerHTML={{ __html: POPUP_CSS }} />
        )
      ) : null}
      {editor ? null : <BlockBehaviour />}
      {before}
      {drawn}
      {/* Like the built-in frame: sliders, galleries and videos work, and the consent notice asks first (spec 18). */}
      {editor ? null : <ConsentNotice />}
    </div>
  );
}
