import type { TextPart } from "@oks-page/core";
import type { BusinessInfo } from "@oks-page/core";
export interface EntryView {
  id: string;
  title: string;
  slug: string;
  type: string;
  html: string;
  /** The CSS of the blocks' responsive styles, and the link to its file that starts `html` (empty when there are none). */
  pageStyle: { css: string; link: string };
  plainText: string;
  updatedAt: number;
  /** When it was first published. */
  publishedAt: number;
  /** The author's name (empty when unknown). */
  authorName: string;
  /** What search results and link previews say: the one written in the SEO box, or one made from the text. */
  description: string;
  /** True when the page asks search engines not to list it. */
  noindex: boolean;
  /** The address of the first picture in the page (a library file), or null: the picture of a link preview. */
  image: string | null;
  /** The layout the page chose in its settings ("" for its usual one). */
  layout: string;
  /** The pictures in the picture fields of a custom type's entry, with the field's name. */
  pictures: PictureView[];
  /** How long the text takes to read. */
  readingMinutes: number;
  /** The text's second-level headings, and its HTML with an anchor on each (for "On this page"). */
  parts: { html: string; list: TextPart[] };
  /** The featured picture, drawn above the page's text. */
  featured: PictureView | null;
  /** The entries a custom type's entry links to (only those that are published). */
  links: { id: string; label: string; title: string; slug: string }[];
}

/** A picture from the library, as a public page draws it. */
export interface PictureView {
  label: string;
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
}

/** What every page needs to know about the site: its name, its tagline and its language. */
export interface SiteInfo {
  siteName: string;
  tagline: string;
  /** The language of the site's content ("en", "ar"…), Settings > Languages. */
  lang: string;
  dir: "ltr" | "rtl";
  /** The site icon (Settings > General), or null. */
  icon: { url: string; type: string } | null;
  /** The business the Business plugin describes, for the structured data of every page (spec 19, section 3). */
  business?: BusinessInfo | null;
  /** This year, for the footer's copyright line (step 342). */
  year?: number;
}

/** The categories or tags that hold published posts (step 342), with how many each, for a theme's lists. */
export interface TermList {
  terms: { name: string; slug: string; count: number }[];
  /** All published posts, and where they are listed (null when the site has no list of posts). */
  total: number;
  postsHref: string | null;
}

/** A post in a list of the newest posts. */
export interface PostSummary {
  title: string;
  slug: string;
  publishedAt: number;
  excerpt: string;
  /** The featured picture; in lists of a custom type without one, its first picture field. */
  picture?: PictureView;
  /** The first category the post is in. */
  category?: { name: string; slug: string };
  /** How long the text takes to read. */
  readingMinutes: number;
}

/**
 * A card of the page for a missing address (step 340): a link of the main menu, with the picture and summary of the
 * page it opens.
 */
export interface MenuCard {
  href: string;
  label: string;
  /** The page's own summary (its card, else its search description); for the list of posts, the newest post. */
  summary: string;
  picture?: PictureView;
  /** The address of the page the card shows, for its cache tag. */
  slug?: string;
}

/** One page of the list of the newest posts. */
export interface PostsPage {
  posts: PostSummary[];
  /** The page asked for (from 1). */
  page: number;
  /** How many pages the whole list has (at least 1). */
  pages: number;
  /** How many posts the whole list has. */
  total: number;
}

/** One page of the public list of a custom type (its address prefix without the last slash, "shop" for "shop/"). */
export interface TypeList extends PostsPage {
  /** The key of the type and the name the owner gave it. */
  key: string;
  label: string;
  /** The address of the list. */
  base: string;
}

/** The look as the public pages use it: the theme's CSS file, the owner's CSS, and the logo if there is one. */
export interface Look {
  /** The address of the CSS file of the theme in use (fonts, design values, the theme's CSS), or null. */
  themeCssUrl: string | null;
  /** The owner's CSS as text, for a page that cannot link to a file (the export build). */
  css: string;
  /** The owner's CSS as a file (`/site-style/<fingerprint>.css`), or null when it is written into the page. */
  cssUrl: string | null;
  /** Whether the page may link to style files (`/site-style/...`): the server build yes, the export build no. */
  styleFiles: boolean;
  logo: { url: string; width: number | null; height: number | null; alt: string } | null;
  /** Light only, dark only, or the visitor's device decides; and whether visitors get a switch. */
  colorMode: "light" | "dark" | "system";
  modeSwitch: boolean;
}

/** A category or tag archive: the posts that carry the term (for a category, also those in the categories under it). */
export interface TermArchive {
  id: string;
  /** "category" or "tag". */
  kind: string;
  name: string;
  slug: string;
  description: string;
  /** The posts of the page asked for, newest first. */
  posts: PostSummary[];
  /** The page asked for (from 1). */
  page: number;
  /** How many pages the archive has (at least 1). */
  pages: number;
  /** How many posts the archive has. */
  total: number;
}
