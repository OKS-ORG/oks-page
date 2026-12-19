// The layout editor (spec 06), drawn as the page builder (builder-editor.html, approved 15 Dec 2026): a page as a tree
// of blocks. On the left the widgets to add, the page's settings, or the settings of the chosen block (Content, Style,
// Advanced); in the middle the page itself in an iframe, so the screen sizes answer to the frame's width (section 8):
// with the screen's `frameSrc` it is the real page in the theme in use, and the content is written into it in place
// on every change; a click on the page chooses the block under it. A floating Structure window holds the outline to
// choose and move blocks (with buttons too, so it works from the keyboard). Undo and redo (200 steps), the design lock. Every change goes through the
// tree rules of the content-safety package, so a refused change says why in a plain sentence and changes nothing.
import {
  applyOp,
  checkStyle,
  DEFAULT_BREAKPOINTS,
  positionWarnings,
  screenSizesOf,
  duplicateBlock,
  insertBlock,
  moveBlock,
  removeBlock,
  updateProps,
  hexOf,
  mergeSiteStyles,
  newSavedStyleId,
  savedStylesCss,
  type SavedStyle,
  siteStylesToCss,
  type Block,
  type SiteStyleChanges,
  type SiteTextKey,
  type Style,
  type TreeOp,
  type TreeResult,
} from "@oks-page/content-safety";
import { checkMotion, MOTION_NAMES } from "@oks-page/content-safety";
import { ICON_NAMES, pageCss, writeBlocks } from "@oks-page/renderer";
import {
  Button,
  type CommandPaletteItem,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  SelectField,
  Tab,
  Tabs,
  TextField,
} from "oks-ui";
import { createPortal } from "react-dom";
import {
  changeMarks,
  HistoryWindow,
  ViewingBanner,
  whenWords,
  type HistoryServices,
  type SavedVersion,
  type VersionBlocks,
} from "./builder-history.js";
import { BuilderSearch } from "./builder-search.js";
import { BuilderTour, tourWanted, type TourStep } from "./builder-tour.js";
import { MotionPanel, playKeyframes } from "./motion-panel.js";
import { PicturePanel, type PictureServices } from "./picture-panel.js";
import { hasWidgetFields, MapFields, SliderFields, WidgetFields } from "./widget-fields.js";
import { PluginListEditor, type ListItemField } from "./plugin-list-editor.js";
import { SavedStylePicker } from "./saved-style-picker.js";
import {
  SaveSectionWindow,
  SectionLibrary,
  type LibraryChoice,
  type PreviewLook,
  type SavedSectionItem,
  type SectionLibraryData,
} from "./section-library.js";
import { SiteStylesPanel, type SiteStylesData } from "./site-styles-panel.js";
import { effectiveValues, isOnlyHere, StylePanel } from "./style-panel.js";
import {
  cloneElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";

const HISTORY_LIMIT = 200;

const newId = (): string => globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 26);
const text = (value: string) => [{ type: "text", text: value, styles: {} }];
const block = (
  type: string,
  props: Record<string, unknown> = {},
  content: unknown = null,
  children: Block[] = [],
): Block => ({ id: newId(), type, props, content, children });

/** The blocks the layout editor can add, with what each starts as. */
const CATALOGUE: { type: string; label: string; key?: string; make: () => Block }[] = [
  { type: "section", label: "Section", make: () => block("section", { width: "boxed" }) },
  { type: "container", label: "Container", make: () => block("container") },
  {
    type: "columns",
    label: "Columns (two)",
    make: () => block("columns", {}, null, [block("column"), block("column")]),
  },
  { type: "spacer", label: "Spacer", make: () => block("spacer", { size: "md" }) },
  {
    type: "heading",
    label: "Heading",
    make: () => block("heading", { level: 2 }, text("A heading")),
  },
  { type: "paragraph", label: "Paragraph", make: () => block("paragraph", {}, text("Some text.")) },
  { type: "quote", label: "Quote", make: () => block("quote", {}, text("A quote.")) },
  { type: "divider", label: "Divider", make: () => block("divider") },
  { type: "image", label: "Image", make: () => block("image", { src: "", alt: "" }) },
  {
    type: "button",
    label: "Button",
    make: () => block("button", { text: "Button", href: "", variant: "solid" }),
  },
  {
    type: "buttonGroup",
    label: "Button group",
    make: () =>
      block("buttonGroup", {}, null, [
        block("button", { text: "Button", href: "", variant: "solid" }),
      ]),
  },
  { type: "gallery", label: "Gallery", make: () => block("gallery", { columns: 3, images: [] }) },
  { type: "audio", label: "Audio", make: () => block("audio", { src: "", title: "" }) },
  { type: "icon", label: "Icon", make: () => block("icon", { name: "star", size: 24 }) },
  {
    type: "socialLinks",
    label: "Social links",
    make: () => block("socialLinks", { items: [] }),
  },
  { type: "map", label: "Map", make: () => block("map", { query: "", provider: "osm" }) },
  { type: "video", label: "Video", make: () => block("video", { src: "", caption: "" }) },
  {
    type: "accordion",
    label: "Accordion",
    make: () => block("accordion", {}, null, [newItem(), newItem()]),
  },
  {
    type: "tabs",
    label: "Tabs",
    make: () => block("tabs", {}, null, [newTab("First"), newTab("Second")]),
  },
  {
    type: "slider",
    label: "Slider",
    make: () => block("slider", { label: "Slides" }, null, [newSlide(), newSlide()]),
  },
  // Step 335
  {
    type: "grid",
    label: "Grid",
    make: () => block("grid", { columns: 3 }, null, [newCard(), newCard(), newCard()]),
  },
  {
    type: "slider",
    key: "cardSlider",
    label: "Card slider",
    make: () =>
      block("slider", { label: "Cards", perView: 3 }, null, [
        newCardSlide(),
        newCardSlide(),
        newCardSlide(),
        newCardSlide(),
      ]),
  },
  { type: "beforeAfter", label: "Before and after", make: () => block("beforeAfter", {}) },
  {
    type: "team",
    label: "Team",
    make: () =>
      block("team", {
        items: [1, 2, 3].map(() => ({ name: "A name", role: "What they do" })),
      }),
  },
  {
    type: "reviews",
    label: "Reviews",
    make: () =>
      block("reviews", {
        items: [1, 2, 3].map(() => ({
          quote: "What a customer said about you.",
          name: "Their name",
          stars: 5,
        })),
      }),
  },
  {
    type: "priceList",
    label: "Price list",
    make: () =>
      block("priceList", {
        items: [
          { name: "First item", price: "9.50" },
          { name: "Second item", price: "12.00" },
          { name: "Third item", price: "4.80" },
        ],
      }),
  },
  {
    type: "counter",
    label: "Counter",
    make: () => block("counter", { to: 100, suffix: "+", label: "Happy customers" }),
  },
];

function newCard(): Block {
  return block("container", {}, null, [
    block("heading", { level: 3 }, text("A title")),
    block("paragraph", {}, text("A few words about it.")),
  ]);
}
function newCardSlide(): Block {
  return block("slide", {}, null, [
    block("heading", { level: 3 }, text("A card")),
    block("paragraph", {}, text("A few words about it.")),
  ]);
}

function newItem(): Block {
  return block("toggle", {}, text("A question"), [block("paragraph", {}, text("The answer."))]);
}
function newTab(title: string): Block {
  return block("tab", { title }, null, [block("paragraph", {}, text("Words for this tab."))]);
}
function newSlide(): Block {
  return block("slide", {}, null, [block("paragraph", {}, text("A slide."))]);
}

/** One item per line, fields split by a bar: "address | description". Written back when the box is left. */
function ListBox({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit: (text: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <p>
      <span aria-hidden="true">{label}</span>
      <br />
      <textarea
        aria-label={label}
        rows={4}
        style={{ width: "100%" }}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => onCommit(draft)}
      />
    </p>
  );
}
const splitLines = (value: string): string[][] =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split("|").map((part) => part.trim()));

/** Blocks that hold other blocks: Add puts a new block inside one of these when it is chosen, else after the chosen block. */
const HOLDERS = new Set([
  "section",
  "container",
  "columns",
  "column",
  "grid",
  "tabs",
  "tab",
  "slider",
  "slide",
  "accordion",
  "toggle",
  "buttonGroup",
]);

const NAMES: Record<string, string> = {
  "linked-section": "Synced section",
  // The site blocks of a theme layout (Site parts): filled from each item or from the site.
  "site-logo": "Logo",
  "site-title": "Site name",
  menu: "Menu",
  "post-title": "Title",
  "post-content": "The item's own content",
  "post-meta": "Date and writer",
  "post-featured-image": "Main photo",
  "query-loop": "Latest posts",
  pagination: "Page numbers",
  "search-form": "Search box",
  "search-link": "Search icon",
  "mode-button": "Light or dark switch",
  "menu-button": "Menu button (phones)",
  "site-tagline": "Tagline",
  "social-links": "Social pages",
  "business-hours": "Opening hours (Business details)",
  "business-contact": "Address and phone (Business details)",
  copyright: "Copyright line",
  "site-credit": "Credit line (Made with …)",
  "category-list": "Categories",
  "tag-list": "Tags",
  breadcrumbs: "Breadcrumbs",
  "table-of-contents": "On this page",
  part: "Shared part",
  section: "Section",
  container: "Container",
  columns: "Columns",
  column: "Column",
  spacer: "Spacer",
  heading: "Heading",
  paragraph: "Paragraph",
  quote: "Quote",
  divider: "Divider",
  image: "Image",
  button: "Button",
  buttonGroup: "Button group",
  gallery: "Gallery",
  audio: "Audio",
  icon: "Icon",
  socialLinks: "Social links",
  map: "Map",
  accordion: "Accordion",
  toggle: "Accordion item",
  tabs: "Tabs",
  tab: "Tab",
  slider: "Slider",
  slide: "Slide",
  grid: "Grid",
  beforeAfter: "Before and after",
  team: "Team",
  reviews: "Reviews",
  priceList: "Price list",
  counter: "Counter",
};

/**
 * The groups of the Add panel, in the board's order. Every list in the builder is open (BUILDER-FLOW.md, section 9):
 * a plugin names the group of its blocks, and a group nobody named before is added after these.
 */
const GROUPS = ["Layout", "Basic", "Media", "Business", "Site"];
const GROUP_OF: Record<string, string> = {
  section: "Layout",
  container: "Layout",
  columns: "Layout",
  spacer: "Layout",
  divider: "Layout",
  tabs: "Layout",
  accordion: "Layout",
  heading: "Basic",
  paragraph: "Basic",
  quote: "Basic",
  button: "Basic",
  buttonGroup: "Basic",
  icon: "Basic",
  image: "Media",
  gallery: "Media",
  video: "Media",
  audio: "Media",
  slider: "Media",
  map: "Media",
  socialLinks: "Site",
  grid: "Layout",
  cardSlider: "Media",
  beforeAfter: "Media",
  team: "Business",
  reviews: "Business",
  priceList: "Business",
  counter: "Business",
};

/** The builder's icons, as lines in the text colour (Tabler's outline set, as on the boards). */
const ICONS: Record<string, string> = {
  section: "M4 4h16v16H4zM4 12h16",
  container: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5",
  columns: "M4 4h6v16H4zM14 4h6v16h-6z",
  spacer: "M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4",
  divider: "M4 12h16",
  tabs: "M4 7h6l2 2h8v10H4zM4 7V5h6",
  accordion: "M9 6h11M9 12h11M9 18h11M5 6v.01M5 12v.01M5 18v.01",
  heading: "M7 12h10M7 5v14M17 5v14M15 19h4M15 5h4M5 19h4M5 5h4",
  paragraph: "M4 6h16M4 12h10M4 18h14",
  quote:
    "M10 11H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6c0 2.7-1.3 4.3-4 5M19 11h-4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v6c0 2.7-1.3 4.3-4 5",
  button: "M4 8h16v8H4zM9 12h6",
  buttonGroup: "M3 8h8v8H3zM13 8h8v8h-8z",
  icon: "M12 17.75l-6.17 3.24 1.18-6.87-5-4.87 6.9-1L12 2l3.09 6.25 6.9 1-5 4.87 1.18 6.87z",
  image:
    "M15 8h.01M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 16l5-5c.9-.9 2.1-.9 3 0l5 5M14 14l1-1c.9-.9 2.1-.9 3 0l3 3",
  gallery: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  video: "M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 16h4M4 12h16M16 8h4M16 16h4",
  audio: "M3 17a3 3 0 1 0 6 0a3 3 0 0 0-6 0M13 17a3 3 0 1 0 6 0a3 3 0 0 0-6 0M9 17V4h10v13M9 8h10",
  slider: "M3 5h18v11H3zM8 20h.01M12 20h.01M16 20h.01",
  grid: "M4 4h16v16H4zM4 12h16M12 4v16",
  cardSlider: "M2 6h5v12H2zM9.5 6h5v12h-5zM17 6h5v12h-5z",
  beforeAfter: "M3 5h18v14H3zM12 3v18M8 12H6M18 12h-2",
  team: "M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.13a4 4 0 0 1 0 7.75M21 21v-2a4 4 0 0 0-3-3.85",
  reviews:
    "M4 5h16v11H9l-5 4zM12 7.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z",
  priceList: "M4 6h10M4 12h10M4 18h10M18 6h2M18 12h2M18 18h2",
  counter: "M3 12h4l3-8 4 16 3-8h4",
  map: "M9 11a3 3 0 1 0 6 0a3 3 0 0 0-6 0M17.66 16.66L13.41 20.9a2 2 0 0 1-2.83 0l-4.24-4.24a8 8 0 1 1 11.32 0z",
  socialLinks:
    "M3 12a3 3 0 1 0 6 0a3 3 0 0 0-6 0M15 6a3 3 0 1 0 6 0a3 3 0 0 0-6 0M15 18a3 3 0 1 0 6 0a3 3 0 0 0-6 0M8.7 10.7l6.6-3.4M8.7 13.3l6.6 3.4",
  plugin:
    "M4 7h3a1 1 0 0 0 1-1V5a2 2 0 0 1 4 0v1a1 1 0 0 0 1 1h3a1 1 0 0 1 1 1v3a1 1 0 0 0 1 1h1a2 2 0 0 1 0 4h-1a1 1 0 0 0-1 1v3a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-1a2 2 0 0 0-4 0v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a2 2 0 0 0 0-4H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1",
  back: "M5 12h14M5 12l6 6M5 12l6-6",
  plus: "M12 5v14M5 12h14",
  up: "M12 5v14M18 11l-6-6M6 11l6-6",
  down: "M12 5v14M18 13l-6 6M6 13l6 6",
  copy: "M8 8h12v12H8zM16 8V4H4v12h4",
  bookmark: "M18 7v14l-6-4l-6 4V7a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4z",
  link: "M9 15l6-6M11 6l.46-.54a5 5 0 0 1 7.07 7.07l-.53.47M13 18l-.4.53a5.07 5.07 0 0 1-7.12 0a4.97 4.97 0 0 1 0-7.07l.52-.46",
  trash:
    "M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3",
  structure: "M9 6h11M12 12h8M15 18h5M5 6v.01M8 12v.01M11 18v.01",
  history: "M3 12a9 9 0 1 0 3-6.7M3 4v4h4M12 8v4l3 2",
  palette:
    "M12 21a9 9 0 0 1 0-18c4.97 0 9 3.58 9 8a5 5 0 0 1-5 5h-1.5a1.5 1.5 0 0 0-1 2.6a1.5 1.5 0 0 1-1.5 2.4M7.5 10.5v.01M12 7.5v.01M16.5 10.5v.01",
  close: "M18 6L6 18M6 6l12 12",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  drag: "M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01",
  search: "M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0M21 21l-6-6",
  undo: "M9 14l-4-4 4-4M5 10h11a4 4 0 1 1 0 8h-1",
  redo: "M15 14l4-4-4-4M19 10H8a4 4 0 1 0 0 8h1",
  desktop:
    "M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM7 20h10M9 16v4M15 16v4",
  tablet:
    "M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM11 17a1 1 0 1 0 2 0a1 1 0 0 0-2 0",
  phone: "M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM11 4h2M12 17v.01",
  wide: "M2 6h20v11H2zM7 20h10",
  "pic-replace": "M4 8h13l-3-3M20 16H7l3 3",
  "pic-crop": "M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2",
  "pic-describe": "M4 6h16M4 12h10M4 18h13",
};
/** The icon of each screen size (Settings › Screen sizes). */
const SIZE_ICON: Record<string, string> = {
  base: "phone",
  "mobile-lg": "phone",
  tablet: "tablet",
  "tablet-lg": "tablet",
  laptop: "desktop",
  desktop: "desktop",
  widescreen: "wide",
};
function Icon({ name }: { name: string }) {
  return (
    <svg
      className="oks-lay-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name] ?? ICONS["plugin"]} />
    </svg>
  );
}

/** The outline of the canvas: a dashed line under the pointer, a solid one round the chosen block. */
const OUTLINE_CSS =
  "[data-oks-id]{cursor:default}[data-oks-id]:hover{outline:1px dashed rgba(36,83,224,.55);outline-offset:-1px}[data-selected]{outline:2px solid #2453e0!important;outline-offset:-2px}[data-oks-typing]{cursor:text}[data-oks-typing]:focus{outline:2px solid #2453e0!important;caret-color:currentColor}[data-oks-empty]{display:flex;align-items:center;justify-content:center;min-height:96px;padding:16px;border:1px dashed rgba(36,83,224,.5);border-radius:8px;background:rgba(36,83,224,.05);color:#1d42b8;font:500 14px/1.4 system-ui,sans-serif;text-align:center}";

const wordsOf = (b: Block): string => {
  if (b.type === "button") return String(b.props["text"] ?? "");
  if (b.type === "image") return String(b.props["alt"] ?? "");
  if (b.type === "tab" || b.type === "audio") return String(b.props["title"] ?? "");
  if (b.type === "map") return String(b.props["query"] ?? "");
  if (b.type === "counter")
    return `${String(b.props["to"] ?? "")}${String(b.props["suffix"] ?? "")}`;
  if (["team", "reviews", "priceList"].includes(b.type)) {
    const first = (Array.isArray(b.props["items"]) ? b.props["items"] : [])[0] as
      Record<string, unknown> | undefined;
    return String(first?.["name"] ?? "");
  }
  if (b.type === "video") return String(b.props["caption"] ?? b.props["src"] ?? "");
  if (b.type === "icon") return String(b.props["name"] ?? "");
  return Array.isArray(b.content)
    ? b.content.map((r) => String((r as { text?: unknown }).text ?? "")).join("")
    : "";
};
/** Blocks whose words are typed right on the page (step 331); a block with bold, links or the like keeps the panel. */
const TYPED_ON_PAGE = new Set(["heading", "paragraph", "button"]);
const typedOnPage = (b: Block): boolean =>
  TYPED_ON_PAGE.has(b.type) &&
  (b.type === "button" ||
    !Array.isArray(b.content) ||
    b.content.every((r) => {
      const run = r as { type?: unknown; styles?: unknown };
      return (
        run.type === "text" && Object.keys((run.styles as object | undefined) ?? {}).length === 0
      );
    }));
/** The words typed in a block on the page as they were typed: the page's own look (capitals, say) is left out, and a
 * line break stays one. */
const typedWords = (el: Element): string => {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  return copy.textContent ?? "";
};
/** Each line of the block's menu is wide enough for its words and shortcut (oks-ui 1.7.0 passes no class to the
 * menu's box, so the lines set its width). */
const MENU_ITEM = { base: "oks-lay-mi" };
/** Blocks that hold others: a drop in their middle puts the block inside. */
const HOLDS = new Set([
  "section",
  "container",
  "column",
  "tab",
  "buttonGroup",
  "accordion",
  "tabs",
  "columns",
]);
/** Copy and paste work across pages and tabs of the same admin: what was copied is kept in the browser. */
const CLIP_BLOCK = "oks-builder-block";
const CLIP_STYLE = "oks-builder-style";
const readClip = <T,>(key: string): T | null => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const writeClip = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A browser that keeps nothing (private mode, full): copy and paste then work in this tab only, through state.
  }
};
/** The names of the saved sections, for naming a synced section (a link holds only the section's id). */
const LINKED_NAMES = new Map<string, string>();
const linkedName = (b: Block): string =>
  LINKED_NAMES.get(typeof b.props["id"] === "string" ? b.props["id"] : "") ?? "not found";
/** The names the plugins give their blocks ("Form"), filled when the builder opens. */
const PLUGIN_NAMES = new Map<string, string>();
const labelOf = (b: Block): string => {
  if (b.type === "linked-section") return `Synced section: ${linkedName(b)}`;
  const words = wordsOf(b).trim();
  return `${NAMES[b.type] ?? PLUGIN_NAMES.get(b.type) ?? b.type}${words ? `: ${words.length > 28 ? `${words.slice(0, 28)}…` : words}` : ""}`;
};

/** The time now, for the changes of History's "This session" (read when a change is made, never while drawing). */
const nowMs = () => Date.now();

/** What a change on the undo list was: its inverse says what to undo, so an "insert" undoes a deletion. */
function metaOf(inverse: TreeOp, tree: Block[], at: number): Omit<StepMeta, "group"> {
  if (inverse.kind === "insert")
    return { kind: "insert", type: inverse.block.type, id: inverse.block.id, at };
  return {
    kind: inverse.kind,
    type: findPlace(tree, inverse.id)?.block.type ?? "",
    id: inverse.id,
    at,
  };
}

interface Place {
  block: Block;
  parent: Block | null;
  index: number;
  siblings: Block[];
}

function findPlace(tree: Block[], id: string | null): Place | null {
  if (id === null) return null;
  const walk = (list: Block[], parent: Block | null): Place | null => {
    for (let i = 0; i < list.length; i++) {
      const b = list[i]!;
      if (b.id === id) return { block: b, parent, index: i, siblings: list };
      const inside = walk(b.children, b);
      if (inside) return inside;
    }
    return null;
  };
  return walk(tree, null);
}

/** How many blocks of a page use each saved style. */
function countSaved(tree: Block[]): Record<string, number> {
  const out: Record<string, number> = {};
  const walk = (list: Block[]) => {
    for (const b of list) {
      const id = b.props["savedStyle"];
      if (typeof id === "string") out[id] = (out[id] ?? 0) + 1;
      walk(b.children);
    }
  };
  walk(tree);
  return out;
}

/** Two styles together, screen by screen; the second wins where both set a property. */
function mergeStyles(a: Style, b: Style): Style {
  const out: Style = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Style>)
    out[key] = { ...(a[key] ?? {}), ...(b[key] ?? {}) };
  return out;
}

/** A block's name with its first words, or the first heading inside it (a section: Section "Our team"). */
const shownName = (b: Block): string => {
  if (wordsOf(b).trim()) return labelOf(b);
  const heading = (list: Block[]): string => {
    for (const c of list) {
      if (c.type === "heading" && wordsOf(c).trim()) return wordsOf(c).trim();
      const inside = heading(c.children);
      if (inside) return inside;
    }
    return "";
  };
  const words = heading(b.children);
  const name = NAMES[b.type] ?? b.type;
  return words ? `${name} “${words.length > 28 ? `${words.slice(0, 28)}…` : words}”` : name;
};

/**
 * What the chosen smaller screen does differently (step 332, board builder-phone.html): the blocks with a value of their
 * own there get a purple dot, and the blocks hidden there show as a dashed box, so nothing is lost from view.
 */
function screenMarks(
  tree: Block[],
  sizes: readonly string[],
  order: readonly string[],
  device: string,
  label: string,
) {
  const changed = new Set<string>();
  const hidden = new Set<string>();
  const at = order.indexOf(device);
  if (at < 0 || at === order.length - 1) return { changed, hidden, css: "" };
  const rules: string[] = [];
  const walk = (list: Block[]) => {
    for (const b of list) {
      const style = readStyle(b, sizes);
      if (effectiveValues(style, order, "display")[at] === "none") {
        hidden.add(b.id);
        const name = `${shownName(b)} · hidden on ${label}`.replace(/["\\\n]/g, " ");
        // Stronger than the block's own rule (its class four times), which holds the display: none.
        const on = `[data-oks-id="${b.id}"]`.repeat(6);
        rules.push(
          `${on}{display:block!important;visibility:visible!important;position:static!important;margin:0 22px 28px!important;padding:14px!important;border:1px dashed #bbb!important;border-radius:8px!important;background:none!important;min-height:0!important;height:auto!important;font-size:0!important}`,
          `${on}>*{display:none!important}`,
          `${on}::before{content:"${name}";display:block;font:12px/1.4 system-ui,sans-serif;letter-spacing:0;text-transform:none;color:#888}`,
        );
        continue;
      }
      const properties = new Set(Object.values(style).flatMap((d) => Object.keys(d ?? {})));
      if ([...properties].some((p) => p !== "display" && isOnlyHere(style, order, p, device))) {
        changed.add(b.id);
        const on = `[data-oks-id="${b.id}"]`;
        rules.push(
          `${on}{position:relative}`,
          `${on}${on}::after{content:""!important;position:absolute!important;inset:4px 4px auto auto!important;width:9px!important;height:9px!important;margin:0!important;padding:0!important;border:0!important;border-radius:50%!important;background:#7c3aed!important;box-shadow:0 0 0 2px #fff!important;transform:none!important;opacity:1!important;pointer-events:none}`,
        );
      }
      walk(b.children);
    }
  };
  walk(tree);
  return { changed, hidden, css: rules.join("") };
}

/** The screen sizes that are on, each with its name and the width its preview is drawn at. */
const devicesOf = (sizes: readonly string[]) =>
  screenSizesOf(sizes).map((s) => ({
    key: s.name as string,
    label: s.label,
    width: s.previewWidth,
  }));

/** What a block shows as when it is not hidden, to put back after a smaller screen hides it. */
const NATURAL_DISPLAY: Record<string, string> = {
  container: "flex",
  columns: "grid",
  buttonGroup: "flex",
  button: "inline-block",
};

const readStyle = (b: Block, sizes: readonly string[]): Style =>
  checkStyle(b.props["style"], sizes).style;

/** One setting of a plugin's block. A text may be a drop-down list, and a list asks for several items of the same kind. */
export type PluginBlockField =
  | {
      key: string;
      label: string;
      type: "text";
      options?: { value: string; label: string }[];
      default?: string;
    }
  | { key: string; label: string; type: "number"; default?: number }
  | { key: string; label: string; type: "boolean"; default?: boolean }
  | {
      key: string;
      label: string;
      type: "list";
      itemName: string;
      item: ListItemField[];
      most: number;
      default?: Record<string, string | boolean>[];
    };

/** A block a plugin adds: its type (`<plugin-id>-<block>`), its name in the list, and the fields of its settings. */
export interface PluginBlockInfo {
  type: string;
  label: string;
  fields: PluginBlockField[];
  /** Ready-made versions: each is in the list of blocks to add, and starts a block with these settings. */
  presets?: { label: string; settings: Record<string, unknown> }[];
  /** The group of the Add panel it is shown in ("Business"); "More" when left out. */
  group?: string;
}

/** What a new block of a plugin starts with: the values its settings say. */
const startOf = (fields: PluginBlockField[]): Record<string, unknown> =>
  Object.fromEntries(
    fields.flatMap((f) =>
      f.default === undefined ? [] : [[f.key, structuredClone(f.default)] as const],
    ),
  );

export interface LayoutEditorProps {
  label?: string;
  /** The blocks the plugins that are switched on add (spec 04, section 8). */
  pluginBlocks?: PluginBlockInfo[];
  /** Draws one plugin block as visitors will see it (step 345); null when its plugin cannot draw it now. */
  drawPluginBlock?: (type: string, props: Record<string, unknown>) => Promise<string | null>;
  initialBlocks: Block[];
  /** The screen sizes that are on for the site (Settings > Screen sizes); phone, tablet and desktop when left out. */
  screens?: readonly string[];
  /** Whether this person is a designer: only a designer may lock parts of a page. */
  canLock?: boolean;
  /** Every change, so the screen can autosave. */
  onChange?: (blocks: Block[]) => void;
  /** Saves, and says what the checks repaired. */
  onSave: (blocks: Block[]) => Promise<{ repairs: string[] }>;
  /** Extra controls (the switch to the writing editor, for example). */
  toolbar?: ReactNode;
  /** The page's own settings, drawn under the settings of the chosen block. */
  side?: ReactNode;
  /** A way to bring blocks back from outside (an unsaved copy), kept by the screen. */
  registerReplace?: (replace: (blocks: Block[]) => void) => void;
  /** The screen saves with buttons of its own: it is handed the save, and no Save button is drawn here. */
  registerSave?: (save: () => Promise<void>) => void;
  /** The page in the theme in use (/admin/builder/frame?entry=…): the canvas loads it once and writes the content into it. */
  frameSrc?: string;
  /** A place in the screen's top bar for the builder's tools (screen sizes, undo, redo, Structure). */
  barSlot?: HTMLElement | null;
  /** What a phone shows instead of the builder (it needs a wider screen). */
  narrow?: ReactNode;
  /** The section library: the theme's ready sections and the site's saved and synced ones (board builder-sections). */
  sectionLibrary?: SectionLibraryData;
  /** Media for pictures: choose, upload a dropped file, describe and crop (step 335, board builder-photo). */
  pictures?: PictureServices;
  /** The saved versions of the page, and its status now, for History (step 336, board builder-history). */
  history?: HistoryServices & { status: string };
  /** Told when History opens or closes (Site parts closes its card then: both sit at the top right). */
  onHistoryChange?: (open: boolean) => void;
  /** History closes each time this number changes (Site parts opens its card). */
  historyShut?: number;
  /** The site's pages and posts for these words, for "Search or jump to" (step 336, board builder-search). */
  searchPages?: (words: string) => Promise<CommandPaletteItem[]>;
  /** Hands the screen a way to choose a block and to ask for a picture's description (the page check's Fix it). */
  registerControls?: (controls: BuilderControls) => void;
  /** Ctrl P (⌘P): the screen opens the preview. */
  onPreview?: () => void;
  /**
   * Site parts (step 337): the canvas is drawn by the server (headers, menus and the item's title need live data).
   * Called a moment after each change with the blocks; answers the newly drawn content of the frame's slot.
   */
  serverDraw?: (blocks: Block[]) => Promise<string | null>;
  /** The name of the tab that holds `side` ("Page" when left out), and whether it is open first. */
  sideLabel?: string;
  sideFirst?: boolean;
  /** The floating Structure window starts closed (Site parts keeps the place for its own card). */
  structureClosed?: boolean;
}

/** The content of a canvas page's slot, drawn again by the server (Site parts, step 337); null when it failed. */
export async function drawnSlot(url: string): Promise<string | null> {
  const response = await fetch(url, { credentials: "same-origin" }).catch(() => null);
  if (!response?.ok) return null;
  const doc = new DOMParser().parseFromString(await response.text(), "text/html");
  const slot = doc.querySelector("[data-oks-builder-content]");
  if (!slot) return null;
  unwrapBlocks(slot);
  return slot.innerHTML;
}

/**
 * The server draws each theme block in a box that carries its id (data-oks-id). The theme's own rules name the block
 * itself ("the footer's bottom line > p", the header's columns), so in the box it was drawn wrong. A box that holds one
 * element is taken away: its id, kind and marks move onto that element (step 344). Run again, it changes nothing.
 */
export function unwrapBlocks(root: ParentNode): void {
  for (const box of Array.from(root.querySelectorAll(".oks-editor-block"))) {
    const only = box.children.length === 1 ? box.firstElementChild : null;
    if (!only || only.hasAttribute("data-oks-id")) continue;
    if (Array.from(box.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? "").trim()))
      continue;
    for (const a of Array.from(box.attributes)) {
      if (a.name === "class") only.classList.add(...a.value.split(/\s+/).filter((c) => c !== ""));
      else if (!only.hasAttribute(a.name)) only.setAttribute(a.name, a.value);
    }
    box.replaceWith(only);
  }
}

/** What the screen around the builder may ask of it. */
export interface BuilderControls {
  select: (id: string) => void;
  describe: (id: string) => void;
}

/** A change on the undo list, as History's "This session" names it. */
interface StepMeta {
  kind: TreeOp["kind"];
  type: string;
  id: string;
  at: number;
  group: number;
  label?: string;
}

export function LayoutEditor(props: LayoutEditorProps) {
  const [tree, setTree] = useState<Block[]>(props.initialBlocks);
  const treeRef = useRef(tree);
  const [selected, setSelected] = useState<string | null>(null);
  const [past, setPast] = useState<TreeOp[]>([]);
  const [future, setFuture] = useState<TreeOp[]>([]);
  // What each change on the undo and redo lists was, for History's "This session" (kept beside them, in step).
  const [pastMeta, setPastMeta] = useState<StepMeta[]>([]);
  const [futureMeta, setFutureMeta] = useState<StepMeta[]>([]);
  const groupCount = useRef(0);
  // History: its window, and the saved version shown on the page (read only) with what has changed since.
  const [historyOpen, setHistoryOpen] = useState(false);
  const [viewing, setViewing] = useState<{
    version: VersionBlocks;
    marks: Record<string, string>;
    changes: number;
  } | null>(null);
  const { onHistoryChange, historyShut } = props;
  useEffect(() => {
    onHistoryChange?.(historyOpen);
  }, [historyOpen, onHistoryChange]);
  const shutSeen = useRef(historyShut);
  useEffect(() => {
    if (shutSeen.current === historyShut) return;
    shutSeen.current = historyShut;
    setHistoryOpen(false);
    setViewing(null);
  }, [historyShut]);
  const viewingRef = useRef(false);
  useEffect(() => {
    viewingRef.current = viewing !== null;
  }, [viewing]);
  const [searchOpen, setSearchOpen] = useState(false);
  const previewRef = useRef(props.onPreview);
  useEffect(() => {
    previewRef.current = props.onPreview;
  });
  const [touring, setTouring] = useState(false);
  const tourAsked = useRef(false);
  const [message, setMessage] = useState("");
  const sizes = props.screens ?? DEFAULT_BREAKPOINTS;
  const devices = useMemo(() => devicesOf(sizes), [sizes.join()]);
  const [chosenDevice, setDevice] = useState<string>("");
  // The largest size first shown, as before; a size that was switched off is replaced by the largest.
  const device = devices.some((d) => d.key === chosenDevice)
    ? chosenDevice
    : devices[devices.length - 1]!.key;
  const catalogue = useMemo(
    () => [
      ...CATALOGUE.map((c) => ({
        ...c,
        key: c.key ?? c.type,
        group: GROUP_OF[c.key ?? c.type] ?? "More",
      })),
      ...(props.pluginBlocks ?? []).flatMap((p) => [
        {
          key: p.type,
          type: p.type,
          label: p.label,
          group: p.group ?? "More",
          make: () => block(p.type, startOf(p.fields)),
        },
        // A ready-made version is its own entry in the list: the same block, started with its own settings.
        ...(p.presets ?? []).map((preset, i) => ({
          key: `${p.type}#${i}`,
          type: p.type,
          label: `${p.label}: ${preset.label}`,
          group: p.group ?? "More",
          make: () => block(p.type, { ...startOf(p.fields), ...structuredClone(preset.settings) }),
        })),
      ]),
    ],
    [props.pluginBlocks],
  );
  // The left panel: what to add or the page's settings when nothing is chosen; else the chosen block's tabs.
  const [panelTab, setPanelTab] = useState(props.sideFirst ? "page" : "add");
  // Site styles (step 332): the site's colours, text styles and spacing, read when the builder opens on the real page.
  const [siteData, setSiteData] = useState<SiteStylesData | null>(null);
  const [siteOpen, setSiteOpen] = useState(false);
  const [usesKey, setUsesKey] = useState<string | null>(null);
  const siteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Saved styles (step 332): looks saved once and given to other blocks of the same kind.
  const [savedData, setSavedData] = useState<{
    list: SavedStyle[];
    places: Record<string, number>;
    canChange: boolean;
  } | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (props.frameSrc === undefined) return;
    let gone = false;
    void fetch("/api/admin/settings/site-styles", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: SiteStylesData | null) => {
        if (!gone && d) setSiteData(d);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [props.frameSrc]);
  useEffect(() => {
    if (props.frameSrc === undefined) return;
    let gone = false;
    void fetch("/api/admin/settings/saved-styles", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: typeof savedData) => {
        if (!gone && d) setSavedData(d);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [props.frameSrc]);
  /** A change of the saved styles shows on the page at once and is saved a moment later. */
  const changeSaved = (list: SavedStyle[]) => {
    setSavedData((d) => (d ? { ...d, list } : d));
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => {
      void fetch("/api/admin/settings/saved-styles", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(list),
      })
        .then(async (r) => {
          const body = (await r.json()) as {
            error?: { message?: string };
            places?: Record<string, number>;
          };
          if (!r.ok) setMessage(body.error?.message ?? "The saved styles were not saved.");
          else if (body.places) setSavedData((d) => (d ? { ...d, places: body.places! } : d));
        })
        .catch(() =>
          setMessage("The saved styles were not saved. Check the connection and try again."),
        );
    }, 500);
  };
  /** A change of the site styles shows on the page at once and is saved a moment later. */
  const changeSite = (changes: SiteStyleChanges) => {
    setSiteData((d) => (d ? { ...d, changes, styles: mergeSiteStyles(d.defaults, changes) } : d));
    if (siteTimer.current) clearTimeout(siteTimer.current);
    siteTimer.current = setTimeout(() => {
      void fetch("/api/admin/settings/site-styles", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(changes),
      })
        .then(async (r) => {
          if (!r.ok)
            setMessage(
              ((await r.json()) as { error?: { message?: string } }).error?.message ??
                "The site styles were not saved.",
            );
        })
        .catch(() =>
          setMessage("The site styles were not saved. Check the connection and try again."),
        );
    }, 500);
  };
  // The chosen block's Add button shows the widgets while the block stays chosen: what is added goes into it or after it.
  const [picking, setPicking] = useState(false);
  const [blockTab, setBlockTab] = useState("content");
  // The picture's tools on the page ask the panel to crop or to go to the description (step 335).
  const [pictureAsk, setPictureAsk] = useState<{ kind: "crop" | "describe"; n: number } | null>(
    null,
  );
  const askPicture = (kind: "crop" | "describe") => {
    setBlockTab("content");
    setPictureAsk({ kind, n: Date.now() });
  };
  const [query, setQuery] = useState("");
  // A blue + between two sections adds the next block at that place of the page.
  const [insertAt, setInsertAt] = useState<number | null>(null);
  // The section library, the sections saved so far (they grow as the owner saves), and the section being saved.
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [savedSecs, setSavedSecs] = useState<SavedSectionItem[]>(
    () => props.sectionLibrary?.saved ?? [],
  );
  const [savingSection, setSavingSection] = useState<Block | null>(null);
  for (const s of savedSecs) LINKED_NAMES.set(s.id, s.name);
  const linkedBlocks = useMemo(() => new Map(savedSecs.map((s) => [s.id, s.blocks])), [savedSecs]);
  // The Structure window: "auto" follows the screen (open when it is wider than 1200 px, closed on a tablet, as the board draws it) until
  // the person opens or closes it.
  const [structure, setStructure] = useState<"auto" | "open" | "closed">(
    props.structureClosed ? "closed" : "auto",
  );
  const structureShown = () =>
    structure === "auto"
      ? typeof window !== "undefined" && window.matchMedia("(min-width: 1201px)").matches
      : structure === "open";
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");

  const commit = useCallback(
    (next: Block[]) => {
      treeRef.current = next;
      setTree(next);
      props.onChange?.(next);
    },
    [props],
  );

  /** Runs an operation: a refusal shows its sentence and changes nothing; a change is put on the undo list. */
  const run = useCallback(
    (result: TreeResult, select?: string | null) => {
      if (!result.ok) {
        setMessage(result.message);
        return false;
      }
      setMessage("");
      setPast((p) => [...p, result.inverse].slice(-HISTORY_LIMIT));
      setFuture([]);
      const meta = metaOf(result.inverse, result.tree, nowMs());
      setPastMeta((m) => {
        const last = m[m.length - 1];
        // Typing in one block, change after change, is one step for the person.
        const same =
          last &&
          last.kind === "props" &&
          meta.kind === "props" &&
          last.id === meta.id &&
          meta.at - last.at < 3000;
        groupCount.current += same ? 0 : 1;
        return [...m, { ...meta, group: groupCount.current }].slice(-HISTORY_LIMIT);
      });
      setFutureMeta([]);
      commit(result.tree);
      if (select !== undefined) setSelected(select);
      return true;
    },
    [commit],
  );

  // A labelled change made of several steps (a restored version) is undone and redone as one.
  const undo = useCallback(() => {
    if (past.length === 0 || viewingRef.current) return;
    const last = pastMeta[pastMeta.length - 1];
    let n = 1;
    if (last?.label)
      while (n < pastMeta.length && pastMeta[pastMeta.length - 1 - n]?.group === last.group) n++;
    let current = treeRef.current;
    const back: TreeOp[] = [];
    for (let i = 0; i < n; i++) {
      const result = applyOp(current, past[past.length - 1 - i]!);
      if (!result.ok) return setMessage(result.message);
      back.push(result.inverse);
      current = result.tree;
    }
    setPast(past.slice(0, past.length - n));
    setFuture((f) => [...f, ...back]);
    const metas = pastMeta.slice(pastMeta.length - n).reverse();
    setPastMeta(pastMeta.slice(0, pastMeta.length - n));
    setFutureMeta((f) => [...f, ...metas]);
    commit(current);
  }, [past, pastMeta, commit]);

  /** Undoes every change from this place on the undo list (History's "This session"). */
  const undoTo = (index: number) => {
    let current = treeRef.current;
    const back: TreeOp[] = [];
    for (let i = past.length - 1; i >= index; i--) {
      const result = applyOp(current, past[i]!);
      if (!result.ok) {
        setMessage(result.message);
        break;
      }
      back.push(result.inverse);
      current = result.tree;
    }
    const done = back.length;
    if (done === 0) return;
    setPast(past.slice(0, past.length - done));
    setFuture((f) => [...f, ...back]);
    const metas = pastMeta.slice(pastMeta.length - done).reverse();
    setPastMeta(pastMeta.slice(0, pastMeta.length - done));
    setFutureMeta((f) => [...f, ...metas]);
    commit(current);
  };

  const redo = useCallback(() => {
    if (future.length === 0 || viewingRef.current) return;
    const top = futureMeta[futureMeta.length - 1];
    let n = 1;
    if (top?.label)
      while (n < futureMeta.length && futureMeta[futureMeta.length - 1 - n]?.group === top.group)
        n++;
    let current = treeRef.current;
    const back: TreeOp[] = [];
    for (let i = 0; i < n; i++) {
      const result = applyOp(current, future[future.length - 1 - i]!);
      if (!result.ok) return setMessage(result.message);
      back.push(result.inverse);
      current = result.tree;
    }
    setFuture(future.slice(0, future.length - n));
    setPast((p) => [...p, ...back].slice(-HISTORY_LIMIT));
    const metas = futureMeta.slice(futureMeta.length - n).reverse();
    setFutureMeta(futureMeta.slice(0, futureMeta.length - n));
    setPastMeta((m) => [...m, ...metas].slice(-HISTORY_LIMIT));
    commit(current);
  }, [future, futureMeta, commit]);

  const { registerReplace } = props;
  useEffect(() => {
    registerReplace?.((blocks) => {
      setPast([]);
      setFuture([]);
      setPastMeta([]);
      setFutureMeta([]);
      setSelected(null);
      commit(blocks);
    });
  }, [registerReplace, commit]);

  const place = findPlace(tree, selected);

  // ---- adding ----
  function add(key: string) {
    const entry = catalogue.find((c) => c.key === key);
    if (!entry) return;
    if (placeBlock(entry.make(), true)) {
      setPicking(false);
      setQuery("");
    }
  }
  /** Puts a new block in: where + was pressed; else inside the chosen block (when `into`) or after it, or after the
   * block that holds it, and so on up; else at the end of the page. */
  function placeBlock(fresh: Block, into: boolean): boolean {
    // At the place of the + that was pressed; else inside the chosen block if it takes this one; else after it, or
    // after the block that holds it, and so on up; else at the end of the page.
    const tries: { parentId: string | null; index: number }[] = [];
    if (insertAt !== null) tries.push({ parentId: null, index: Math.min(insertAt, tree.length) });
    else {
      // Only a block that holds others takes the new one inside; after a heading or a picture it goes next to it.
      if (place && into && HOLDERS.has(place.block.type))
        tries.push({ parentId: place.block.id, index: place.block.children.length });
      let at: Place | null = place;
      while (at) {
        tries.push({ parentId: at.parent?.id ?? null, index: at.index + 1 });
        at = findPlace(tree, at.parent?.id ?? null);
      }
    }
    tries.push({ parentId: null, index: tree.length });
    let last = "";
    for (const t of tries) {
      const result = insertBlock(tree, t.parentId, t.index, fresh);
      if (result.ok) {
        setInsertAt(null);
        setBlockTab("content");
        revealNext.current = fresh.id;
        return run(result, fresh.id);
      }
      last = result.message;
    }
    setMessage(last);
    return false;
  }

  // ---- the section library ----
  /** Where the top-level block that holds `id` is on the page. */
  const topIndexIn = (within: Block[], id: string | null): number | null => {
    let at = findPlace(within, id);
    while (at?.parent) at = findPlace(within, at.parent.id);
    return at ? at.index : null;
  };
  const topIndexOf = (id: string | null) => topIndexIn(treeRef.current, id);
  /** Runs several changes as one step for the person (each can still be undone). */
  const runAll = (
    steps: ((current: Block[]) => TreeResult)[],
    select: string | null,
    label?: string,
  ) => {
    let current = treeRef.current;
    const back: TreeOp[] = [];
    for (const step of steps) {
      const result = step(current);
      if (!result.ok) {
        setMessage(result.message);
        return false;
      }
      back.push(result.inverse);
      current = result.tree;
    }
    setMessage("");
    setPast((p) => [...p, ...back].slice(-HISTORY_LIMIT));
    setFuture([]);
    groupCount.current += 1;
    const group = groupCount.current;
    const at = nowMs();
    setPastMeta((m) =>
      [
        ...m,
        ...back.map((op) => ({
          ...metaOf(op, current, at),
          group,
          ...(label ? { label } : {}),
        })),
      ].slice(-HISTORY_LIMIT),
    );
    setFutureMeta([]);
    commit(current);
    setSelected(select);
    return true;
  };
  const libraryAfter = (): string | null => {
    const at = insertAt ?? (topIndexIn(tree, selected) ?? tree.length - 1) + 1;
    const before = tree[at - 1];
    return before ? firstHeading(before) || labelOf(before) : null;
  };
  const chooseSection = (choice: LibraryChoice) => {
    const blocks: Block[] =
      choice.kind === "empty"
        ? [catalogue.find((c) => c.type === "section")!.make()]
        : choice.kind === "synced"
          ? [
              {
                id: duplicateBlock({
                  id: "",
                  type: "linked-section",
                  props: {},
                  content: null,
                  children: [],
                }).id,
                type: "linked-section",
                props: { id: choice.item.id },
                content: null,
                children: [],
              },
            ]
          : choice.item.blocks.map((b) => duplicateBlock(b));
    const at = insertAt ?? (topIndexOf(selected) ?? treeRef.current.length - 1) + 1;
    const done = runAll(
      blocks.map((b, k) => (current: Block[]) => insertBlock(current, null, at + k, b)),
      blocks[0]?.id ?? null,
    );
    if (!done) return;
    setInsertAt(null);
    setLibraryOpen(false);
    setPicking(false);
    setBlockTab("content");
    setNote(
      choice.kind === "empty"
        ? "Added an empty section. Add widgets into it."
        : choice.kind === "synced"
          ? `Added the synced section "${choice.item.name}". It is the same on every page that uses it.`
          : `Added "${choice.item.name}". Change its words and photos as you like.`,
    );
  };
  /** Saved: the library has it at once; kept synced, the section on this page becomes the link. */
  const sectionSaved = (item: SavedSectionItem) => {
    const block = savingSection;
    setSavingSection(null);
    setSavedSecs((list) => [...list.filter((s) => s.id !== item.id), item]);
    LINKED_NAMES.set(item.id, item.name);
    if (!item.synced || !block) return setNote(`Saved "${item.name}" to your section library.`);
    const at = findPlace(treeRef.current, block.id);
    if (!at) return;
    const link: Block = {
      id: duplicateBlock(block).id,
      type: "linked-section",
      props: { id: item.id },
      content: null,
      children: [],
    };
    runAll(
      [
        (current) => removeBlock(current, block.id),
        (current) => insertBlock(current, at.parent?.id ?? null, at.index, link),
      ],
      link.id,
    );
    setNote(`Saved "${item.name}". It is now synced: change it once and every page changes.`);
  };
  /** A synced section put back as a copy on this page only, drawn exactly as before. */
  const detachHere = () => {
    if (!place || place.block.type !== "linked-section") return;
    const id = typeof place.block.props["id"] === "string" ? place.block.props["id"] : "";
    const inner = linkedBlocks.get(id);
    if (!inner) return setMessage("That synced section no longer exists. Delete it from the page.");
    const copies = inner.map((b) => duplicateBlock(b));
    const { index, parent } = place;
    const linkId = place.block.id;
    runAll(
      [
        (current) => removeBlock(current, linkId),
        ...copies.map(
          (b, k) => (current: Block[]) => insertBlock(current, parent?.id ?? null, index + k, b),
        ),
      ],
      copies[0]?.id ?? null,
    );
    setNote(
      `It is a copy now: change it here only. "${LINKED_NAMES.get(id) ?? ""}" stays as it is.`,
    );
  };
  const firstHeading = (b: Block): string => {
    for (const c of b.children) {
      if (c.type === "heading" && wordsOf(c).trim()) return wordsOf(c).trim().slice(0, 80);
      const inside = firstHeading(c);
      if (inside) return inside;
    }
    return "";
  };
  const canSaveSections = props.sectionLibrary?.canSave === true;

  // ---- moving and removing the chosen block ----
  const moveBy = (delta: -1 | 1) => {
    if (!place) return;
    const to = place.index + delta;
    if (to < 0 || to >= place.siblings.length) return setMessage("It is already at the end.");
    run(moveBlock(tree, place.block.id, place.parent?.id ?? null, to));
  };
  const moveOut = () => {
    if (!place) return;
    if (!place.parent) return setMessage("It is already at the top of the page.");
    const up = findPlace(tree, place.parent.id)!;
    run(moveBlock(tree, place.block.id, up.parent?.id ?? null, up.index + 1));
  };
  const moveIn = () => {
    if (!place) return;
    const before = place.siblings[place.index - 1];
    if (!before) return setMessage("There is no block above it to move into.");
    run(moveBlock(tree, place.block.id, before.id, before.children.length));
  };
  const duplicate = () => {
    if (!place) return;
    const copy = duplicateBlock(place.block);
    run(insertBlock(tree, place.parent?.id ?? null, place.index + 1, copy), copy.id);
  };
  const remove = () => {
    if (!place) return;
    run(removeBlock(tree, place.block.id), null);
  };

  // ---- the More menu (also on a right-click): copy, paste, styles, moving, hiding ----
  const [menuOpen, setMenuOpen] = useState(false);
  const [note, setNote] = useState("");
  // A note (copied, pasted) says what happened and goes after a few seconds.
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(""), 5000);
    return () => window.clearTimeout(timer);
  }, [note]);
  const [clipBlock, setClipBlock] = useState<{ block: Block; label: string } | null>(null);
  const [clipStyle, setClipStyle] = useState<{ style: Style; from: string } | null>(null);
  const refreshClips = () => {
    setClipBlock(readClip(CLIP_BLOCK) ?? clipBlock);
    setClipStyle(readClip(CLIP_STYLE) ?? clipStyle);
  };
  const copyBlock = () => {
    if (!place) return;
    const kept = { block: place.block, label: labelOf(place.block) };
    writeClip(CLIP_BLOCK, kept);
    setClipBlock(kept);
    setNote(`Copied: ${kept.label}. Choose a block on any page and paste it below.`);
  };
  const pasteBlock = () => {
    const kept = readClip<{ block: Block; label: string }>(CLIP_BLOCK) ?? clipBlock;
    if (!kept) return setMessage("Nothing is copied yet.");
    if (placeBlock(duplicateBlock(kept.block), false)) setNote(`Pasted: ${kept.label}.`);
  };
  const ownStyle = (b: Block): Style => readStyle(b, sizes);
  const copyStyle = () => {
    if (!place) return;
    const style = ownStyle(place.block);
    if (Object.keys(style).length === 0)
      return setMessage("This block has no style of its own to copy.");
    const kept = { style, from: labelOf(place.block) };
    writeClip(CLIP_STYLE, kept);
    setClipStyle(kept);
    setNote(`Style copied from ${kept.from}. Right-click another block and choose Paste style.`);
  };
  const pasteStyle = () => {
    const kept = readClip<{ style: Style; from: string }>(CLIP_STYLE) ?? clipStyle;
    if (!place || !kept) return;
    setStyle(JSON.parse(JSON.stringify(kept.style)) as Style);
    setNote(`Style pasted from ${kept.from}.`);
  };
  const moveInto = (sectionId: string) => {
    if (!place) return;
    const section = findPlace(treeRef.current, sectionId);
    if (!section) return;
    run(moveBlock(treeRef.current, place.block.id, sectionId, section.block.children.length));
  };
  const phone = devices[0]?.key ?? "base";

  // ---- settings of the chosen block ----
  const setProp = (key: string, value: unknown) => {
    if (!place) return;
    const next = { ...place.block.props };
    if (value === undefined || value === "" || value === false) delete next[key];
    else next[key] = value;
    run(updateProps(tree, place.block.id, next));
  };
  const setWords = (value: string) => {
    if (!place) return;
    run(updateProps(tree, place.block.id, place.block.props, text(value)));
  };
  const setStyle = (style: Style) => {
    if (!place) return;
    const next = { ...place.block.props };
    if (Object.keys(style).length > 0) next["style"] = style;
    else delete next["style"];
    run(updateProps(tree, place.block.id, next));
  };
  // ---- saved styles (step 332) ----
  const pickSaved = (id: string | null) => {
    if (!place) return;
    const next = { ...place.block.props };
    if (id) next["savedStyle"] = id;
    else delete next["savedStyle"];
    run(updateProps(tree, place.block.id, next));
  };
  /** The block's look becomes a new saved style, and the block uses it. */
  const saveNewLook = (name: string) => {
    if (!place || !savedData) return;
    const id = newSavedStyleId(savedData.list.map((s) => s.id));
    const look = readStyle(place.block, sizes);
    changeSaved([...savedData.list, { id, name, kind: place.block.type, style: look }]);
    const next: Record<string, unknown> = { ...place.block.props, savedStyle: id };
    delete next["style"];
    run(updateProps(tree, place.block.id, next));
  };
  /** What the block changed goes into its saved style, for every place that uses it. */
  const updateSavedLook = () => {
    if (!place || !savedData) return;
    const id = place.block.props["savedStyle"];
    const own = readStyle(place.block, sizes);
    changeSaved(
      savedData.list.map((s) => (s.id === id ? { ...s, style: mergeStyles(s.style, own) } : s)),
    );
    const next = { ...place.block.props };
    delete next["style"];
    run(updateProps(tree, place.block.id, next));
  };
  /** What the page shows now for a property of the chosen block (the theme's value where the block sets none). */
  const measureProperty = (property: string): string | null => {
    const doc = frame.current?.contentDocument;
    const el = place ? doc?.querySelector(`[data-oks-id="${place.block.id}"]`) : null;
    const view = doc?.defaultView;
    if (!el || !view) return null;
    const computed = view.getComputedStyle(el);
    const name = property.startsWith("hover-") ? property.slice(6) : property;
    const raw = computed.getPropertyValue(name).trim();
    if (!raw) return null;
    if (name.endsWith("color")) return hexOf(raw);
    if (name === "letter-spacing") {
      if (raw === "normal") return "0";
      const size = parseFloat(computed.fontSize) || 16;
      return `${Math.round((parseFloat(raw) / size) * 100) / 100}em`;
    }
    if (name === "line-height") {
      if (raw === "normal") return "1.2";
      return String(
        Math.round((parseFloat(raw) / (parseFloat(computed.fontSize) || 16)) * 100) / 100,
      );
    }
    if (name === "font-size") return `${Math.round(parseFloat(raw))}px`;
    return raw;
  };
  /** "Make it a site style": the text style takes the value for every block that uses it. */
  const toSiteText = (key: SiteTextKey, property: string, value: string) => {
    if (!siteData) return;
    const part =
      property === "font-size"
        ? "size"
        : property === "font-weight"
          ? "weight"
          : property === "letter-spacing"
            ? "tracking"
            : property === "line-height"
              ? "leading"
              : "caps";
    const changes = siteData.changes;
    changeSite({
      ...changes,
      text: {
        ...changes.text,
        [key]: {
          ...(changes.text[key] ?? {}),
          [part]: part === "caps" ? value === "uppercase" : value,
        },
      },
    });
    setMessage(`The site style was changed: every block with this text style follows.`);
  };

  /** "Hide on phone / tablet / desktop" uses display: none on those screens, and puts the usual display back after. */
  const setHidden = (screen: string, hidden: boolean) => {
    if (!place) return;
    const style: Style = JSON.parse(JSON.stringify(readStyle(place.block, sizes)));
    const order = devices.map((d) => d.key);
    const now = new Set(order.filter((k) => style[k as keyof Style]?.["display"] === "none"));
    if (hidden) now.add(screen);
    else now.delete(screen);
    const natural = NATURAL_DISPLAY[place.block.type] ?? "block";
    order.forEach((k, i) => {
      const declarations = { ...(style[k as keyof Style] ?? {}) };
      if (now.has(k)) declarations["display"] = "none";
      else if (i > 0 && now.has(order[i - 1]!)) declarations["display"] = natural;
      else delete declarations["display"];
      if (Object.keys(declarations).length > 0) style[k as keyof Style] = declarations;
      else delete style[k as keyof Style];
    });
    setStyle(style);
  };

  // ---- the canvas ----
  const live = props.frameSrc !== undefined;
  // A synced section is drawn from its saved blocks inside one box that carries the link's id, so a click anywhere in
  // it chooses the link; its own blocks have no ids here and cannot be changed on this page.
  const { written, css } = useMemo(() => {
    const fills: [string, string][] = [];
    const boxes: string[] = [];
    const full: Block[] = [];
    const shape = (list: Block[], into: Block[]): Block[] =>
      list.map((b) => {
        if (b.type !== "linked-section") {
          if (b.children.length === 0) {
            into.push(b);
            return b;
          }
          const kids: Block[] = [];
          into.push({ ...b, children: kids });
          return { ...b, children: shape(b.children, kids) };
        }
        const inner =
          linkedBlocks.get(typeof b.props["id"] === "string" ? b.props["id"] : "") ?? [];
        const box: Block = { id: b.id, type: "container", props: {}, content: null, children: [] };
        into.push({ ...box, children: inner });
        const on = `[data-oks-id="${b.id}"]`.repeat(3);
        boxes.push(
          `${on}{display:block!important;max-width:none!important;width:auto!important;margin:0!important;padding:0!important}`,
          inner.length === 0
            ? `${on}::before{content:"This synced section no longer exists. Delete it from the page.";display:block;margin:0 22px 28px;padding:14px;border:1px dashed #bbb;border-radius:8px;font:12px/1.4 system-ui,sans-serif;color:#888}`
            : "",
        );
        fills.push([writeBlocks([box], { ids: true }).html, writeBlocks(inner).html]);
        return box;
      });
    // An old version from History is drawn in place of the page while it is looked at.
    const drawn = writeBlocks(shape(viewing ? (viewing.version.blocks as Block[]) : tree, full), {
      ids: true,
    });
    let html = drawn.html;
    for (const [empty, inner] of fills)
      html = html.replace(empty, `${empty.slice(0, -"</div>".length)}${inner}</div>`);
    return { written: { ...drawn, html }, css: pageCss(full, sizes) + boxes.join("") };
  }, [tree, viewing, linkedBlocks, sizes.join()]);
  // Without the screen's page (a test, say) the blocks are drawn alone, in plain type.
  const srcDoc = useMemo(
    () =>
      live
        ? undefined
        : `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui,sans-serif;margin:0;padding:1rem}img{max-inline-size:100%}${OUTLINE_CSS}${css}</style><body>${written.html}`,
    [live, written, css],
  );

  // A click in the canvas chooses the block under it. The frame has no script (it only shares its origin, so this page
  // can read it); the click is caught here, and links and forms in the canvas do nothing.
  const frame = useRef<HTMLIFrameElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    const watch = new ResizeObserver(() =>
      setBox({ width: element.clientWidth, height: element.clientHeight }),
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  // Where the chosen block and the sections are on the canvas, for the outline's name and tools and the blue + buttons.
  const [marks, setMarks] = useState<{
    chosen: { top: number; left: number; width: number; height: number } | null;
    gaps: { index: number; top: number }[];
  }>({ chosen: null, gaps: [] });
  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument;
    const view = frame.current;
    if (!doc || !view) return;
    const zoom = view.getBoundingClientRect().width / Math.max(view.offsetWidth, 1);
    const at = (el: Element) => {
      const r = el.getBoundingClientRect();
      return {
        top: view.offsetTop + r.top * zoom,
        left: view.offsetLeft + r.left * zoom,
        width: r.width * zoom,
        height: r.height * zoom,
      };
    };
    const chosenEl = selected ? doc.querySelector(`[data-oks-id="${selected}"]`) : null;
    const gaps = treeRef.current.flatMap((b, i) => {
      const el = doc.querySelector(`[data-oks-id="${b.id}"]`);
      if (!el) return [];
      const r = at(el);
      return [{ index: i + 1, top: r.top + r.height }];
    });
    setMarks({ chosen: chosenEl ? at(chosenEl) : null, gaps });
  }, [selected]);
  // A block just added is scrolled into view on the page once it is there.
  const revealNext = useRef<string | null>(null);
  const markSelected = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    doc.querySelectorAll("[data-selected]").forEach((el) => el.removeAttribute("data-selected"));
    doc.querySelectorAll("[data-oks-typing]").forEach((el) => {
      el.removeAttribute("data-oks-typing");
      el.removeAttribute("contenteditable");
    });
    const el = selected ? doc.querySelector(`[data-oks-id="${selected}"]`) : null;
    if (el) {
      el.setAttribute("data-selected", "");
      if (revealNext.current === selected) {
        revealNext.current = null;
        el.scrollIntoView({ block: "nearest" });
      }
      // The chosen heading, paragraph or button takes typing right where it is.
      const chosen = findPlace(treeRef.current, selected);
      if (chosen && typedOnPage(chosen.block)) {
        el.setAttribute("contenteditable", "plaintext-only");
        el.setAttribute("data-oks-typing", "");
        el.setAttribute("spellcheck", "true");
      }
    }
    measure();
  }, [selected, measure]);
  // The site styles as they are now (a change shows before it is saved), and the outline of the blocks that use the one
  // chosen in Site styles.
  const siteCss = useMemo(() => (siteData ? siteStylesToCss(siteData.styles) : ""), [siteData]);
  const usesOf = useCallback(
    (key: string): string[] => {
      const token = key.startsWith("t-") ? `var(--oks-${key}-` : `var(--oks-${key})`;
      const ids: string[] = [];
      const walk = (list: Block[]) =>
        list.forEach((b) => {
          if (JSON.stringify(b.props["style"] ?? "").includes(token)) ids.push(b.id);
          walk(b.children ?? []);
        });
      walk(tree);
      return ids;
    },
    [tree],
  );
  const usesCss = useMemo(
    () =>
      usesKey && usesOf(usesKey).length > 0
        ? `${usesOf(usesKey)
            .map((id) => `[data-oks-id="${id}"]`)
            .join(",")}{outline:2px dashed #7c3aed!important;outline-offset:3px}`
        : "",
    [usesKey, usesOf],
  );
  const hereDevice = devices.find((d) => d.key === device)!;
  const onLargestScreen = device === devices[devices.length - 1]!.key;
  const screenMark = screenMarks(
    tree,
    sizes,
    devices.map((d) => d.key),
    device,
    hereDevice.label.toLowerCase(),
  );
  const marksCss = screenMark.css;
  const savedCss = savedData ? savedStylesCss(savedData.list) : "";
  /** The page's own style sheets, for the library's pictures. */
  const previewLook = (): PreviewLook => {
    const doc = live ? frame.current?.contentDocument : null;
    // The page's style sheets sit in its head and its body (the theme's own come with the page).
    const head = doc
      ? [...doc.querySelectorAll('link[rel="stylesheet"], style')]
          .filter((el) => el.id !== "oks-builder-css")
          .map((el) => el.outerHTML)
          .join("")
      : "";
    const boxes: Element[] = [];
    for (
      let el = doc?.querySelector("[data-oks-builder-content]")?.parentElement ?? null;
      el && el !== doc?.body;
      el = el.parentElement
    )
      boxes.unshift(el);
    const attr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    return {
      head,
      htmlAttrs: doc
        ? [...doc.documentElement.attributes].map((a) => `${a.name}="${attr(a.value)}"`).join(" ")
        : "",
      open: boxes
        .map((el) => `<${el.localName} class="${attr(el.getAttribute("class") ?? "")}">`)
        .join(""),
      close: boxes
        .map((el) => `</${el.localName}>`)
        .reverse()
        .join(""),
      bodyClass: doc?.body.className ?? "",
      css: (doc ? "" : "body{font-family:system-ui,sans-serif;padding:1rem}") + siteCss + savedCss,
      sizes,
    };
  };
  /** Plays the chosen block's effect once on the page here (the editor's page never hides anything). */
  const playMotion = (b: Block, chosen?: unknown) => {
    const motion = checkMotion(chosen ?? b.props["motion"]);
    const el = live
      ? frame.current?.contentDocument?.querySelector<HTMLElement>(`[data-oks-id="${b.id}"]`)
      : null;
    if (!motion?.in || !el) return;
    const { frames, ms, wait } = playKeyframes(motion);
    el.animate(frames, { duration: ms, delay: wait, easing: "ease", fill: "backwards" });
  };
  // The look is read from the page each time one of the two windows opens.
  const [look, setLook] = useState<PreviewLook | null>(null);
  const openLibrary = (at: number | null) => {
    setLook(previewLook());
    setInsertAt(at);
    setLibraryOpen(true);
  };
  const startSaving = (b: Block) => {
    setLook(previewLook());
    setSavingSection(b);
  };
  // How many blocks use each saved style: the site's other pages, and this page as it is now.
  const [startPlaces] = useState(() => countSaved(tree));
  const livePlaces = countSaved(tree);
  const placesOf = (id: string) =>
    Math.max(0, (savedData?.places[id] ?? 0) - (startPlaces[id] ?? 0)) + (livePlaces[id] ?? 0);
  // The real page: the content and its styles are written into it in place, so a change shows at once. Only once the
  // page says it is ready (React has taken it over), so nothing is drawn over what is written.
  // While an old version is looked at, each block that is not the same now is outlined in green with what changed.
  const viewCss = useMemo(
    () =>
      Object.entries(viewing?.marks ?? {})
        .map(([id, label]) => {
          const on = `[data-oks-id="${id}"]`;
          return `${on}{outline:2px solid #16a34a!important;outline-offset:-2px;position:relative}${on}::after{content:"${label}";position:absolute;top:-11px;left:10px;z-index:6;padding:1px 8px;border-radius:6px;background:#16a34a;color:#fff;font:600 12px/18px system-ui,sans-serif;letter-spacing:0;text-transform:none;pointer-events:none}`;
        })
        .join(""),
    [viewing],
  );
  // Site parts: the server draws the slot a moment after each change; until then the frame's own drawing stays.
  const [served, setServed] = useState<string | null>(null);
  const drawRef = useRef(props.serverDraw);
  useEffect(() => {
    drawRef.current = props.serverDraw;
  });
  const drawnOnce = useRef(false);
  useEffect(() => {
    if (!drawRef.current) return;
    // The frame already shows the saved layout when it opens.
    if (!drawnOnce.current) {
      drawnOnce.current = true;
      return;
    }
    let gone = false;
    const timer = setTimeout(() => {
      void drawRef.current?.(viewing ? (viewing.version.blocks as Block[]) : tree).then((html) => {
        if (!gone && html !== null) setServed(html);
      });
    }, 350);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [tree, viewing]);
  // Plugin blocks on the canvas (step 345): drawn by the server from their settings, kept for the same settings.
  const pluginDrawn = useRef(new Map<string, string | null>());
  const pluginAsked = useRef(new Set<string>());
  const [pluginTick, setPluginTick] = useState(0);
  const { drawPluginBlock } = props;
  const drawPlugins = useCallback(
    (slot: Element) => {
      if (!drawPluginBlock) return;
      for (const marker of Array.from(slot.querySelectorAll("[data-oks-plugin-block]"))) {
        const type = marker.getAttribute("data-oks-plugin-block") ?? "";
        const id = marker.getAttribute("data-oks-block-id") ?? "";
        const block = findPlace(treeRef.current, id)?.block;
        const settings = (block?.props ?? {}) as Record<string, unknown>;
        const key = `${type}\n${JSON.stringify(settings)}`;
        if (pluginDrawn.current.has(key)) {
          const html = pluginDrawn.current.get(key);
          const shown =
            html ??
            `<span class="oks-editor-empty" title="Its plugin is off or cannot draw it now">${
              pluginBlocksRef.current.find((p) => p.type === type)?.label ?? type
            }</span>`;
          if (marker.getAttribute("data-oks-drawn") !== key || marker.innerHTML !== shown) {
            marker.innerHTML = shown;
            marker.setAttribute("data-oks-drawn", key);
          }
          continue;
        }
        if (pluginAsked.current.has(key)) continue;
        pluginAsked.current.add(key);
        void drawPluginBlock(type, settings).then((html) => {
          pluginDrawn.current.set(key, html);
          setPluginTick((n) => n + 1);
        });
      }
    },
    [drawPluginBlock],
  );
  const pluginBlocksRef = useRef(props.pluginBlocks ?? []);
  useEffect(() => {
    pluginBlocksRef.current = props.pluginBlocks ?? [];
    for (const p of props.pluginBlocks ?? []) PLUGIN_NAMES.set(p.type, p.label);
  });
  const fill = useCallback(() => {
    const doc = frame.current?.contentDocument;
    const win = frame.current?.contentWindow as (Window & { oksBuilderReady?: boolean }) | null;
    if (!live || !doc || !win?.oksBuilderReady) return;
    const slot = doc.querySelector("[data-oks-builder-content]");
    if (slot && !props.serverDraw) slot.innerHTML = written.html;
    else if (slot && served !== null && slot.innerHTML !== served) slot.innerHTML = served;
    // The frame's first drawing comes from the server with the boxes around theme blocks (see unwrapBlocks).
    if (slot && props.serverDraw) unwrapBlocks(slot);
    let sheet = doc.getElementById("oks-builder-css");
    if (!sheet && doc.head) {
      sheet = doc.createElement("style");
      sheet.id = "oks-builder-css";
      doc.head.append(sheet);
    }
    if (sheet)
      sheet.textContent = OUTLINE_CSS + siteCss + savedCss + usesCss + marksCss + viewCss + css;
    if (slot) drawPlugins(slot);
    markSelected();
  }, [
    live,
    written,
    css,
    siteCss,
    savedCss,
    usesCss,
    marksCss,
    viewCss,
    markSelected,
    served,
    props.serverDraw,
    drawPlugins,
    pluginTick,
  ]);
  useEffect(fill, [fill]);
  // The canvas's own handlers come first (capture), so a link, a form or a script of the page never leaves the page.
  const choose = useCallback((event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    // An old version from History is only looked at.
    if (viewingRef.current) return;
    const hit = (event.target as Element | null)?.closest?.("[data-oks-id]");
    const id = hit?.getAttribute("data-oks-id");
    if (id) {
      setSelected(id);
      setPicking(false);
      setBlockTab("content");
    }
  }, []);
  const fillRef = useRef(fill);
  useEffect(() => {
    fillRef.current = fill;
  }, [fill]);
  // The page's scroll is listened to once, when the page loads; it measures with what is chosen now (step 332: the
  // block's tools stayed hidden after a scroll).
  const measureRef = useRef(measure);
  useEffect(() => {
    measureRef.current = measure;
  }, [measure]);
  // What the canvas's own listeners call; kept current so they always act on the page as it is now.
  const actions = useRef<{
    typed: (id: string, words: string) => void;
    menuAt: (id: string) => void;
    key: (event: KeyboardEvent) => void;
    dropFile: (id: string, file: File) => void;
  }>({ typed: () => {}, menuAt: () => {}, key: () => {}, dropFile: () => {} });
  const wireFrame = useCallback(() => {
    const doc = frame.current?.contentDocument;
    const win = frame.current?.contentWindow;
    if (!doc || !win) return;
    win.addEventListener("click", choose, true);
    win.addEventListener("submit", (event) => event.preventDefault(), true);
    win.addEventListener("scroll", () => measureRef.current(), { passive: true });
    win.addEventListener("oks-builder-ready", () => {
      fillRef.current();
      // The first time, once the page is drawn: the tour, for a browser that has not seen it (step 336, board builder-tour).
      if (!tourAsked.current) {
        tourAsked.current = true;
        if (tourWanted() && window.matchMedia("(min-width: 761px)").matches) setTouring(true);
      }
    });
    // Typing on the page is kept when the block is left (another click, Tab, Escape or Enter in a one-line block).
    win.addEventListener(
      "focusout",
      (event) => {
        const el = (event.target as Element | null)?.closest?.("[data-oks-typing]");
        const id = el?.getAttribute("data-oks-id");
        if (el && id) actions.current.typed(id, typedWords(el));
      },
      true,
    );
    win.addEventListener(
      "contextmenu",
      (event) => {
        const id = (event.target as Element | null)
          ?.closest?.("[data-oks-id]")
          ?.getAttribute("data-oks-id");
        if (!id) return;
        event.preventDefault();
        actions.current.menuAt(id);
      },
      true,
    );
    win.addEventListener("keydown", (event) => actions.current.key(event), true);
    // A picture file dropped on a picture replaces it (step 335, board builder-photo).
    const pictureUnder = (event: DragEvent) => {
      const el = (event.target as Element | null)?.closest?.("[data-oks-id]");
      const hasFile = Array.from(event.dataTransfer?.types ?? []).includes("Files");
      return hasFile && el?.querySelector("img, [data-oks-empty]")
        ? el.getAttribute("data-oks-id")
        : null;
    };
    win.addEventListener(
      "dragover",
      (event) => {
        if (pictureUnder(event)) event.preventDefault();
      },
      true,
    );
    win.addEventListener(
      "drop",
      (event) => {
        const id = pictureUnder(event);
        const file = event.dataTransfer?.files[0];
        if (!id || !file) return;
        event.preventDefault();
        actions.current.dropFile(id, file);
      },
      true,
    );
    fill();
    markSelected();
  }, [choose, fill, markSelected]);
  useEffect(markSelected, [markSelected]);
  useEffect(measure, [measure, box.width, box.height]);

  // ---- dragging in the list: before, after or inside the block it is dropped on ----
  const [drag, setDrag] = useState<string | null>(null);
  const [hint, setHint] = useState<{ id: string; where: "before" | "after" | "inside" } | null>(
    null,
  );
  const drop = () => {
    if (!drag || !hint) return;
    setDrag(null);
    setHint(null);
    moveTo(drag, hint);
  };
  // Moves a block before, after or inside another, from the list or from the page.
  const moveTo = (dragId: string, to: { id: string; where: "before" | "after" | "inside" }) => {
    const target = findPlace(treeRef.current, to.id);
    const from = findPlace(treeRef.current, dragId);
    const hint = to;
    const drag = dragId;
    if (!target || !from) return;
    let parentId: string | null;
    let index: number;
    if (hint.where === "inside") {
      parentId = target.block.id;
      index = target.block.children.length;
    } else {
      parentId = target.parent?.id ?? null;
      index = target.index + (hint.where === "after" ? 1 : 0);
    }
    // The block leaves its old place first, so a place further down in the same list moves up by one.
    if ((from.parent?.id ?? null) === parentId && from.index < index) index -= 1;
    run(moveBlock(treeRef.current, drag, parentId, index));
  };

  // ---- dragging on the page: the handle in the chosen block's tools ----
  const [pageDrop, setPageDrop] = useState<{
    id: string;
    where: "before" | "after" | "inside";
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const dropUnder = (clientX: number, clientY: number) => {
    const view = frame.current;
    const doc = view?.contentDocument;
    if (!view || !doc || !selected) return null;
    const rect = view.getBoundingClientRect();
    const zoom = rect.width / Math.max(view.offsetWidth, 1);
    const x = (clientX - rect.left) / zoom;
    const y = (clientY - rect.top) / zoom;
    // Near the top or the bottom of the canvas the page scrolls, so a block can go anywhere on a long page.
    if (y < 48) view.contentWindow?.scrollBy(0, -24);
    else if (y > view.offsetHeight - 48) view.contentWindow?.scrollBy(0, 24);
    const moving = doc.querySelector(`[data-oks-id="${selected}"]`);
    const el = doc.elementFromPoint(x, y)?.closest("[data-oks-id]");
    if (!el || !moving || moving.contains(el)) return null;
    const id = el.getAttribute("data-oks-id")!;
    const target = findPlace(treeRef.current, id);
    if (!target) return null;
    const r = el.getBoundingClientRect();
    const at = (y - r.top) / Math.max(r.height, 1);
    const where: "before" | "after" | "inside" = HOLDS.has(target.block.type)
      ? at < 0.25
        ? "before"
        : at > 0.75
          ? "after"
          : "inside"
      : at < 0.5
        ? "before"
        : "after";
    return {
      id,
      where,
      top: view.offsetTop + r.top * zoom,
      left: view.offsetLeft + r.left * zoom,
      width: r.width * zoom,
      height: r.height * zoom,
    };
  };
  // While a block is dragged a clear cover lies over the canvas, so the pointer stays with the builder (never with the
  // page inside the frame) wherever it goes.
  const [dragging, setDragging] = useState(false);
  const dragOnPage = (event: React.PointerEvent<HTMLElement>) => {
    if (!selected || event.button !== 0) return;
    event.preventDefault();
    const moving = selected;
    let last: ReturnType<typeof dropUnder> = null;
    // The browser's own text selection and drag would take the pointer away (pointercancel), so neither starts.
    window.getSelection()?.removeAllRanges();
    frame.current?.contentWindow?.getSelection()?.removeAllRanges();
    setDragging(true);
    const onMove = (e: PointerEvent) => {
      last = dropUnder(e.clientX, e.clientY);
      setPageDrop(last);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setDragging(false);
      setPageDrop(null);
      if (last) moveTo(moving, { id: last.id, where: last.where });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // ---- keys: the menu's shortcuts, also while the page has the focus ----
  /** Runs the shortcut this key press asks for; true when it did something. */
  const shortcut = (event: KeyboardEvent): boolean => {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (!place) return mod && key === "v" ? (pasteBlock(), true) : false;
    if (mod && key === "d") return (duplicate(), true);
    if (mod && key === "c" && !String(window.getSelection?.() ?? "")) return (copyBlock(), true);
    if (mod && key === "v") return (pasteBlock(), true);
    if (mod && event.altKey && key === "c") return (copyStyle(), true);
    if (mod && event.altKey && key === "v") return (pasteStyle(), true);
    if (!mod && (event.key === "Delete" || event.key === "Backspace")) return (remove(), true);
    return false;
  };
  useEffect(() => {
    actions.current = {
      // Words typed on the page become the block's words; the same change as the Text box, so undo takes it back.
      typed: (id, words) => {
        const at = findPlace(treeRef.current, id);
        if (!at) return;
        const value = words.replace(/\n+$/, "");
        if (value === wordsOf(at.block)) return;
        if (at.block.type === "button")
          run(updateProps(treeRef.current, id, { ...at.block.props, text: value }));
        else run(updateProps(treeRef.current, id, at.block.props, text(value)));
      },
      dropFile: (id, file) => {
        const at = findPlace(treeRef.current, id);
        if (!at || at.block.type !== "image" || !props.pictures) return;
        if (!file.type.startsWith("image/"))
          return setMessage("Drop a picture file (JPEG, PNG, WebP).");
        setSelected(id);
        setMessage("Adding the picture to Media…");
        void props.pictures
          .upload(file)
          .then((url) => {
            const now = findPlace(treeRef.current, id);
            if (now) run(updateProps(treeRef.current, id, { ...now.block.props, src: url }));
            setMessage("The picture was replaced.");
          })
          .catch((error: unknown) =>
            setMessage(error instanceof Error ? error.message : "The picture could not be added."),
          );
      },
      menuAt: (id) => {
        if (viewingRef.current) return;
        setSelected(id);
        setPicking(false);
        refreshClips();
        setMenuOpen(true);
      },
      key: (event) => {
        // Ctrl K and Ctrl P work while the page has the focus too.
        if ((event.ctrlKey || event.metaKey) && !event.altKey) {
          const pressed = event.key.toLowerCase();
          if (pressed === "k") {
            event.preventDefault();
            setSearchOpen((open) => !open);
            return;
          }
          if (pressed === "p" && previewRef.current) {
            event.preventDefault();
            previewRef.current();
            return;
          }
        }
        if (viewingRef.current) return;
        const typing = (event.target as Element | null)?.closest?.("[data-oks-typing]");
        if (typing) {
          // Enter ends a one-line block; Escape keeps what was typed and leaves.
          const oneLine = typing.tagName !== "P";
          if (event.key === "Escape" || (event.key === "Enter" && oneLine && !event.shiftKey)) {
            event.preventDefault();
            (typing as HTMLElement).blur();
          }
          return;
        }
        if (event.key === "Escape") return setSelected(null);
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
          event.preventDefault();
          if (event.shiftKey) redo();
          else undo();
          return;
        }
        if (shortcut(event)) event.preventDefault();
      },
    };
  });

  // ---- keys: undo and redo ----
  const onKey = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")
      return;
    if (viewingRef.current) return;
    if (event.key === "Escape" && selected) {
      setSelected(null);
      return;
    }
    if (shortcut(event.nativeEvent)) event.preventDefault();
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    }
  };

  async function save() {
    setSaving(true);
    setSaved("");
    try {
      const result = await props.onSave(treeRef.current);
      setSaved(
        result.repairs.length > 0
          ? `Saved. ${result.repairs.length} thing${result.repairs.length === 1 ? " was" : "s were"} fixed on the way.`
          : "Saved.",
      );
    } catch {
      // The screen shows why it did not save.
    }
    setSaving(false);
  }

  props.registerSave?.(save);

  const style = place ? readStyle(place.block, sizes) : {};
  const hiddenOn = (key: string) => style[key as keyof Style]?.["display"] === "none";
  const locked = place?.block.props["locked"] === true;
  // Free positioning (spec 06, section 7): placed with numbers inside a block that has a relative position and a height.
  const here = style[device as keyof Style] ?? {};
  const freeOn = here["position"] === "absolute";
  const warnings = place && freeOn ? positionWarnings(tree, place.block.id, sizes) : [];
  const setMany = (screen: string, changes: Record<string, string | null>) => {
    if (!place) return;
    const next: Style = JSON.parse(JSON.stringify(readStyle(place.block, sizes)));
    const declarations = { ...(next[screen as keyof Style] ?? {}) };
    for (const [property, value] of Object.entries(changes)) {
      if (value === null) delete declarations[property];
      else {
        const checked = checkStyle({ [screen]: { [property]: value } }, sizes);
        if (checked.messages.length > 0) return setMessage(checked.messages[0]!);
        Object.assign(declarations, checked.style[screen as keyof Style] ?? {});
      }
    }
    if (Object.keys(declarations).length > 0) next[screen as keyof Style] = declarations;
    else delete next[screen as keyof Style];
    setStyle(next);
  };
  const makeContainerRelative = () => {
    const parent = place?.parent;
    if (!parent) return;
    const next: Style = JSON.parse(JSON.stringify(readStyle(parent, sizes)));
    const base = { ...(next.base ?? {}) };
    base["position"] = "relative";
    if (!base["height"] && !base["min-height"]) base["min-height"] = "300px";
    next.base = base;
    run(updateProps(tree, parent.id, { ...parent.props, style: next }));
  };
  const deviceWidth = devices.find((d) => d.key === device)!.width;
  const scale = box.width > 0 ? Math.min(1, box.width / deviceWidth) : 1;

  // A block chosen in the list is scrolled into view on the page (only as far as needed).
  const reveal = (id: string) => {
    frame.current?.contentDocument
      ?.querySelector(`[data-oks-id="${id}"]`)
      ?.scrollIntoView({ block: "nearest" });
  };
  const outline = (list: Block[], depth: number): ReactNode => (
    <ul className="oks-lay-list" data-depth={depth}>
      {list.map((b) => (
        <li key={b.id}>
          <button
            className="oks-lay-item"
            type="button"
            draggable
            onDragStart={(e) => {
              setDrag(b.id);
              e.dataTransfer.setData("text/plain", b.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragEnd={() => {
              setDrag(null);
              setHint(null);
            }}
            onDragOver={(e) => {
              if (!drag) return;
              e.preventDefault();
              const box = e.currentTarget.getBoundingClientRect();
              const at = (e.clientY - box.top) / Math.max(box.height, 1);
              setHint({ id: b.id, where: at < 0.25 ? "before" : at > 0.75 ? "after" : "inside" });
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop();
            }}
            onClick={() => {
              setSelected(b.id);
              setPicking(false);
              setBlockTab("content");
              reveal(b.id);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              // The block is brought into view first, so its menu opens beside it on the screen.
              setSelected(b.id);
              reveal(b.id);
              requestAnimationFrame(() =>
                requestAnimationFrame(() => actions.current.menuAt(b.id)),
              );
            }}
            aria-current={selected === b.id ? "true" : undefined}
            data-hint={hint?.id === b.id ? hint.where : undefined}
            data-depth={depth}
            data-off={screenMark.hidden.has(b.id) ? "" : undefined}
          >
            {b.props["locked"] === true ? "🔒 " : ""}
            {labelOf(b)}
            {screenMark.hidden.has(b.id) ? (
              <span className="oks-lay-off"> · hidden on {hereDevice.label.toLowerCase()}</span>
            ) : null}
            {screenMark.changed.has(b.id) ? (
              <span className="oks-lay-dot">
                <span className="oks-sr-only"> · changed for {hereDevice.label.toLowerCase()}</span>
              </span>
            ) : null}
          </button>
          {b.children.length > 0 ? outline(b.children, depth + 1) : null}
        </li>
      ))}
    </ul>
  );

  // The label is the control's own name (aria-label), so a field's value is never read out as part of its name.
  // A box, not a paragraph: some controls (the band colour's segmented control) are boxes themselves.
  const field = (label: string, input: ReactElement<Record<string, unknown>>) => (
    <div className="oks-lay-field">
      <span aria-hidden="true">{label}</span>
      {cloneElement(input, { "aria-label": label })}
    </div>
  );

  const typeSettings = place ? (
    <>
      {place.block.type === "linked-section" ? (
        <div className="oks-lay-synced">
          <p>
            <Icon name="link" />
            <span>
              This section is the same on every page that uses it. Change it once and every page
              changes.
            </span>
          </p>
          {props.sectionLibrary && canSaveSections ? (
            <Button
              color="primary"
              size="sm"
              href={`${props.sectionLibrary.editHref}${encodeURIComponent(
                typeof place.block.props["id"] === "string" ? place.block.props["id"] : "",
              )}`}
            >
              Edit everywhere
            </Button>
          ) : null}
          <Button variant="bordered" size="sm" onPress={detachHere}>
            Turn into a copy here
          </Button>
        </div>
      ) : null}
      {["heading", "paragraph", "quote", "toggle"].includes(place.block.type)
        ? field(
            "Text",
            <textarea
              rows={3}
              value={wordsOf(place.block)}
              onChange={(e) => setWords(e.target.value)}
            />,
          )
        : null}
      {place.block.type === "heading"
        ? field(
            "Level",
            <select
              value={String(place.block.props["level"] ?? 2)}
              onChange={(e) => setProp("level", Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  Heading {n}
                </option>
              ))}
            </select>,
          )
        : null}
      {(props.pluginBlocks ?? [])
        .filter((p) => p.type === place.block.type)
        .flatMap((p) =>
          p.fields.map((f) => (
            <div key={`${p.type}:${f.key}`}>
              {f.type === "list" ? (
                // A list that an older page kept as one line of text stays a text until the person chooses the list.
                typeof place.block.props[f.key] === "string" ? (
                  <>
                    {field(
                      f.label,
                      <input
                        style={{ width: "100%" }}
                        value={String(place.block.props[f.key])}
                        onChange={(e) => setProp(f.key, e.target.value)}
                      />,
                    )}
                    <Button onPress={() => setProp(f.key, structuredClone(f.default ?? []))}>
                      Use the list of {f.itemName}s instead
                    </Button>
                  </>
                ) : (
                  <PluginListEditor
                    label={f.label}
                    itemName={f.itemName}
                    item={f.item}
                    most={f.most}
                    value={place.block.props[f.key]}
                    onChange={(rows) => setProp(f.key, rows)}
                  />
                )
              ) : f.type === "text" && f.options ? (
                field(
                  f.label,
                  <select
                    value={String(place.block.props[f.key] ?? "")}
                    onChange={(e) => setProp(f.key, e.target.value)}
                  >
                    {f.options.some((o) => o.value === place.block.props[f.key]) ? null : (
                      <option value={String(place.block.props[f.key] ?? "")}>Choose…</option>
                    )}
                    {f.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>,
                )
              ) : f.type === "boolean" ? (
                field(
                  f.label,
                  <input
                    type="checkbox"
                    checked={place.block.props[f.key] === true}
                    onChange={(e) => setProp(f.key, e.target.checked)}
                  />,
                )
              ) : (
                field(
                  f.label,
                  <input
                    type={f.type === "number" ? "number" : "text"}
                    style={{ width: "100%" }}
                    value={String(place.block.props[f.key] ?? "")}
                    onChange={(e) =>
                      setProp(f.key, f.type === "number" ? Number(e.target.value) : e.target.value)
                    }
                  />,
                )
              )}
            </div>
          )),
        )}
      {place.block.type === "button" ? (
        <>
          {field(
            "Button text",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["text"] ?? "")}
              onChange={(e) => setProp("text", e.target.value)}
            />,
          )}
          {field(
            "Link",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["href"] ?? "")}
              onChange={(e) => setProp("href", e.target.value)}
            />,
          )}
          {field(
            "Look",
            <select
              value={String(place.block.props["variant"] ?? "solid")}
              onChange={(e) => setProp("variant", e.target.value)}
            >
              <option value="solid">Solid</option>
              <option value="outline">Outline</option>
              <option value="link">Link</option>
            </select>,
          )}
        </>
      ) : null}
      {place.block.type === "image" ? (
        <PicturePanel
          key={place.block.id}
          props={place.block.props}
          setProp={setProp}
          services={props.pictures}
          ask={pictureAsk}
        />
      ) : null}
      {hasWidgetFields(place.block.type) ? (
        <div className="oks-wf">
          <WidgetFields
            key={place.block.id}
            type={place.block.type}
            props={place.block.props}
            setProp={setProp}
            services={props.pictures}
          />
        </div>
      ) : null}
      {place.block.type === "section"
        ? field(
            "Width",
            <select
              value={String(place.block.props["width"] ?? "boxed")}
              onChange={(e) => setProp("width", e.target.value)}
            >
              <option value="boxed">Boxed</option>
              <option value="full">Full width</option>
            </select>,
          )
        : null}
      {place.block.type === "section" ? (
        <>
          {field(
            "Band colour",
            <SelectField
              native
              placeholderOption={null}
              value={String(place.block.props["tone"] ?? "")}
              onChange={(value) => setProp("tone", value)}
              options={[
                { value: "", label: "None" },
                { value: "soft", label: "Soft grey" },
                { value: "dark", label: "Dark" },
              ]}
            />,
          )}
          {field(
            "Background photo (an address from Media, like /uploads/...)",
            <TextField
              value={String(place.block.props["picture"] ?? "")}
              onChange={(value) => setProp("picture", value)}
            />,
          )}
        </>
      ) : null}
      {place.block.type === "spacer"
        ? field(
            "Height",
            <select
              value={String(place.block.props["size"] ?? "md")}
              onChange={(e) => setProp("size", e.target.value)}
            >
              {["xs", "sm", "md", "lg", "xl"].map((s) => (
                <option key={s} value={s}>
                  {s.toUpperCase()}
                </option>
              ))}
            </select>,
          )
        : null}
      {place.block.type === "gallery" ? (
        <>
          <ListBox
            key={place.block.id}
            label="Pictures (one per line: address | description)"
            value={(Array.isArray(place.block.props["images"]) ? place.block.props["images"] : [])
              .map((i: { src?: string; alt?: string }) => `${i.src ?? ""} | ${i.alt ?? ""}`)
              .join("\n")}
            onCommit={(v) =>
              setProp(
                "images",
                splitLines(v).map(([src, alt]) => ({ src: src ?? "", alt: alt ?? "" })),
              )
            }
          />
          {field(
            "Columns",
            <select
              value={String(place.block.props["columns"] ?? 3)}
              onChange={(e) => setProp("columns", Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>,
          )}
        </>
      ) : null}
      {place.block.type === "audio" ? (
        <>
          {field(
            "Audio address",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["src"] ?? "")}
              onChange={(e) => setProp("src", e.target.value)}
            />,
          )}
          {field(
            "Title",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["title"] ?? "")}
              onChange={(e) => setProp("title", e.target.value)}
            />,
          )}
        </>
      ) : null}
      {place.block.type === "icon" ? (
        <>
          {field(
            "Icon",
            <select
              value={String(place.block.props["name"] ?? "star")}
              onChange={(e) => setProp("name", e.target.value)}
            >
              {ICON_NAMES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>,
          )}
          {field(
            "Size (8 to 128)",
            <input
              type="number"
              min={8}
              max={128}
              value={Number(place.block.props["size"] ?? 24)}
              onChange={(e) => setProp("size", Number(e.target.value) || undefined)}
            />,
          )}
          {field(
            "What it means (read out to people who cannot see it)",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["label"] ?? "")}
              onChange={(e) => setProp("label", e.target.value)}
            />,
          )}
          {field(
            "Link",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["href"] ?? "")}
              onChange={(e) => setProp("href", e.target.value)}
            />,
          )}
        </>
      ) : null}
      {place.block.type === "socialLinks" ? (
        <ListBox
          key={place.block.id}
          label="Links (one per line: network | address)"
          value={(Array.isArray(place.block.props["items"]) ? place.block.props["items"] : [])
            .map((i: { network?: string; href?: string }) => `${i.network ?? ""} | ${i.href ?? ""}`)
            .join("\n")}
          onCommit={(v) =>
            setProp(
              "items",
              splitLines(v).map(([network, href]) => ({
                network: network ?? "",
                href: href ?? "",
              })),
            )
          }
        />
      ) : null}
      {place.block.type === "video" ? (
        <>
          {field(
            "Video address (YouTube or Vimeo)",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["src"] ?? "")}
              onChange={(e) => setProp("src", e.target.value)}
            />,
          )}
          {field(
            "Title",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["caption"] ?? "")}
              onChange={(e) => setProp("caption", e.target.value)}
            />,
          )}
          <p>
            <label>
              <input
                type="checkbox"
                checked={place.block.props["loadNow"] === true}
                onChange={(e) => setProp("loadNow", e.target.checked)}
              />{" "}
              Load the player at once
            </label>
          </p>
          {place.block.props["loadNow"] === true ? (
            <p role="note">
              Visitors&rsquo; browsers contact the video company the moment the page opens. Your
              visitors may have to agree to that first, depending on where they live.
            </p>
          ) : (
            <p role="note">
              The page shows a picture first and loads the player only after a click, so nothing is
              sent to the video company before that.
            </p>
          )}
        </>
      ) : null}
      {place.block.type === "map" ? (
        <>
          {field(
            "Address or place",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["query"] ?? "")}
              onChange={(e) => setProp("query", e.target.value)}
            />,
          )}
          {field(
            "Map service",
            <select
              value={String(place.block.props["provider"] ?? "osm")}
              onChange={(e) => setProp("provider", e.target.value)}
            >
              <option value="osm">OpenStreetMap</option>
              <option value="google">Google Maps</option>
            </select>,
          )}
          <MapFields props={place.block.props} setProp={setProp} />
        </>
      ) : null}
      {place.block.type === "accordion" ? (
        <>
          <p>
            <label>
              <input
                type="checkbox"
                checked={place.block.props["single"] === true}
                onChange={(e) => setProp("single", e.target.checked)}
              />{" "}
              Only one item open at a time
            </label>
          </p>
          <p>
            <Button
              onPress={() =>
                run(insertBlock(tree, place.block.id, place.block.children.length, newItem()))
              }
            >
              Add an item
            </Button>
          </p>
        </>
      ) : null}
      {place.block.type === "tabs" ? (
        <p>
          <Button
            onPress={() =>
              run(insertBlock(tree, place.block.id, place.block.children.length, newTab("Tab")))
            }
          >
            Add a tab
          </Button>
        </p>
      ) : null}
      {place.block.type === "tab"
        ? field(
            "Tab title",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["title"] ?? "")}
              onChange={(e) => setProp("title", e.target.value)}
            />,
          )
        : null}
      {place.block.type === "slider" ? (
        <>
          {field(
            "Name of the slider (read out to people who cannot see it)",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["label"] ?? "")}
              onChange={(e) => setProp("label", e.target.value)}
            />,
          )}
          <SliderFields props={place.block.props} setProp={setProp} />
          <p>
            <Button
              onPress={() =>
                run(insertBlock(tree, place.block.id, place.block.children.length, newSlide()))
              }
            >
              Add a slide
            </Button>
          </p>
        </>
      ) : null}
      {place.block.type === "columns" ? (
        <p>
          <Button
            onPress={() =>
              run(insertBlock(tree, place.block.id, place.block.children.length, block("column")))
            }
          >
            Add a column
          </Button>
        </p>
      ) : null}
      {["section", "container"].includes(place.block.type)
        ? field(
            "Anchor name (for links to this part)",
            <input
              style={{ width: "100%" }}
              value={String(place.block.props["anchor"] ?? "")}
              onChange={(e) => setProp("anchor", e.target.value)}
            />,
          )
        : null}
    </>
  ) : null;

  const nameOf = (b: Block) =>
    NAMES[b.type] ?? catalogue.find((c) => c.type === b.type)?.label ?? b.type;
  const groups = [...GROUPS, ...catalogue.map((c) => c.group)].filter(
    (g, i, all) => all.indexOf(g) === i,
  );
  const wanted = query.trim().toLowerCase();
  const shown = catalogue.filter((c) => c.label.toLowerCase().includes(wanted));
  const toAdding = () => {
    setSelected(null);
    setPicking(false);
    setPanelTab("add");
  };

  // The chosen block's More menu, the same one a right-click opens (builder-menu.html).
  const sections = tree.filter((b) => b.type === "section" && b.id !== place?.block.id);
  const hiddenOnPhone =
    place !== null && readStyle(place.block, sizes)[phone as keyof Style]?.["display"] === "none";
  const blockMenu = place ? (
    <Dropdown
      placement="bottom-start"
      isOpen={menuOpen}
      onOpenChange={(open) => {
        if (open) refreshClips();
        setMenuOpen(open);
      }}
    >
      <DropdownTrigger>
        <Button isIconOnly size="sm" aria-label="More for this block">
          <Icon name="more" />
        </Button>
      </DropdownTrigger>
      <DropdownMenu aria-label={`More for ${labelOf(place.block)}`}>
        <DropdownItem
          classNames={MENU_ITEM}
          key="edit"
          shortcut="Enter"
          onAction={() => {
            setBlockTab("content");
            setPicking(false);
          }}
        >
          Edit
        </DropdownItem>
        <DropdownItem classNames={MENU_ITEM} key="duplicate" shortcut="Ctrl D" onAction={duplicate}>
          Duplicate
        </DropdownItem>
        <DropdownItem classNames={MENU_ITEM} key="copy" shortcut="Ctrl C" onAction={copyBlock}>
          Copy
        </DropdownItem>
        <DropdownItem
          classNames={MENU_ITEM}
          key="paste"
          shortcut="Ctrl V"
          isDisabled={!clipBlock}
          onAction={pasteBlock}
          showDivider
        >
          Paste below
        </DropdownItem>
        <DropdownItem
          classNames={MENU_ITEM}
          key="copy-style"
          shortcut="Ctrl Alt C"
          onAction={copyStyle}
        >
          Copy style
        </DropdownItem>
        <DropdownItem
          classNames={MENU_ITEM}
          key="paste-style"
          shortcut="Ctrl Alt V"
          isDisabled={!clipStyle}
          description={clipStyle ? `from ${clipStyle.from}` : undefined}
          onAction={pasteStyle}
        >
          Paste style
        </DropdownItem>
        <DropdownItem
          classNames={MENU_ITEM}
          key="reset-style"
          isDisabled={Object.keys(ownStyle(place.block)).length === 0}
          onAction={() => setStyle({})}
          showDivider
        >
          Reset style
        </DropdownItem>
        {sections.length > 0 ? (
          <DropdownItem classNames={MENU_ITEM} key="move-to" textValue="Move to">
            Move to
            <DropdownMenu aria-label="Move it into a section">
              {sections.map((sec) => (
                <DropdownItem classNames={MENU_ITEM} key={sec.id} onAction={() => moveInto(sec.id)}>
                  {labelOf(sec)}
                </DropdownItem>
              ))}
            </DropdownMenu>
          </DropdownItem>
        ) : null}
        {canSaveSections && place.block.type === "section" ? (
          <DropdownItem
            classNames={MENU_ITEM}
            key="save-section"
            onAction={() => startSaving(place.block)}
          >
            Save as my section
          </DropdownItem>
        ) : null}
        <DropdownItem
          classNames={MENU_ITEM}
          key="hide-phone"
          onAction={() => setHidden(phone, !hiddenOnPhone)}
        >
          {hiddenOnPhone ? "Show on phone" : "Hide on phone"}
        </DropdownItem>
        <DropdownItem
          classNames={MENU_ITEM}
          key="structure"
          onAction={() => setStructure("open")}
          showDivider
        >
          Show in Structure
        </DropdownItem>
        <DropdownItem
          key="delete"
          shortcut="Del"
          classNames={{ base: "oks-lay-mi oks-lay-danger" }}
          onAction={remove}
        >
          Delete
        </DropdownItem>
      </DropdownMenu>
    </Dropdown>
  ) : null;

  // The tools in the screen's top bar: the screen sizes, undo, redo and the Structure window.
  // ---- History (step 336, board builder-history) ----
  const viewVersion = (version: SavedVersion) => {
    if (!props.history) return;
    void props.history.read(version.id).then((read) => {
      if (!read) return setMessage("This version could not be read. Try again.");
      const { marks, added } = changeMarks(read.blocks, treeRef.current);
      setSelected(null);
      setPicking(false);
      setViewing({ version: read, marks, changes: Object.keys(marks).length + added });
    });
  };
  /** Puts the version looked at back on the page, as one change that undo takes back; it is kept once saved. */
  const restoreViewing = () => {
    if (!viewing) return;
    const old = viewing.version.blocks as Block[];
    const steps = [
      ...treeRef.current.map(
        (b) => (current: Block[]) => applyOp(current, { kind: "remove", id: b.id }),
      ),
      ...old.map(
        (b, index) => (current: Block[]) =>
          applyOp(current, { kind: "insert", parentId: null, index, block: structuredClone(b) }),
      ),
    ];
    const when = whenWords(viewing.version.createdAt);
    setViewing(null);
    if (runAll(steps, null, "Restored a saved version"))
      setNote(
        `The version from ${when.charAt(0).toLowerCase()}${when.slice(1)} is back. Save to keep it.`,
      );
  };
  // "This session": the changes on the undo list, a run of typing in one block counted once.
  const nameIn = (type: string) => {
    const name = NAMES[type] ?? catalogue.find((c) => c.type === type)?.label ?? "block";
    return /^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name;
  };
  const sessionSteps: { label: string; at: number; from: number }[] = [];
  pastMeta.forEach((m, i) => {
    const last = sessionSteps[sessionSteps.length - 1];
    if (last && pastMeta[i - 1]?.group === m.group) {
      last.at = m.at;
      return;
    }
    const verb =
      m.kind === "remove"
        ? "Added"
        : m.kind === "insert"
          ? "Deleted"
          : m.kind === "move"
            ? "Moved"
            : "Changed";
    sessionSteps.push({ label: m.label ?? `${verb} ${nameIn(m.type)}`, at: m.at, from: i });
  });

  // ---- what the screen may ask: choose a block, describe a picture (the page check's Fix it) ----
  const chooseBlockRef = useRef<(id: string, describe?: boolean) => void>(() => {});
  useEffect(() => {
    chooseBlockRef.current = (id, describe = false) => {
      setViewing(null);
      setSelected(id);
      setPicking(false);
      setBlockTab("content");
      revealNext.current = id;
      if (describe) setPictureAsk({ kind: "describe", n: nowMs() });
    };
  }, []);
  const { registerControls } = props;
  useEffect(() => {
    registerControls?.({
      select: (id) => chooseBlockRef.current(id),
      describe: (id) => chooseBlockRef.current(id, true),
    });
  }, [registerControls]);
  // Ctrl K (⌘K) opens the builder's search, not the admin's (it is caught first); Ctrl P (⌘P) opens the preview.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const pressed = event.key.toLowerCase();
      if (pressed === "k") {
        event.preventDefault();
        event.stopPropagation();
        setSearchOpen((open) => !open);
      } else if (pressed === "p" && previewRef.current) {
        event.preventDefault();
        previewRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  // ---- "Search or jump to" (step 336, board builder-search) ----
  const searchLocal = (words: string, widgetsOnly: boolean): CommandPaletteItem[] => {
    const w = words.toLowerCase();
    const has = (s: string) => w === "" || s.toLowerCase().includes(w);
    const items: CommandPaletteItem[] = catalogue
      .filter((c) => has(c.label))
      .slice(0, w ? 8 : 5)
      .map((c) => ({
        id: `add:${c.key}`,
        label: c.label,
        description: "Widget",
        group: "Add to the page",
        icon: <Icon name={ICONS[c.key] ? c.key : ICONS[c.type] ? c.type : "plugin"} />,
        onSelect: () => add(c.key),
      }));
    if (widgetsOnly) return items;
    for (const r of (props.sectionLibrary?.ready ?? [])
      .filter((r) => w !== "" && has(r.name))
      .slice(0, 3))
      items.push({
        id: `section:${r.key}`,
        label: r.name,
        description: "Ready section",
        group: "Add to the page",
        icon: <Icon name="plus" />,
        onSelect: () => chooseSection({ kind: "ready", item: r }),
      });
    if (w !== "") {
      const found: Block[] = [];
      const walk = (list: Block[]) => {
        for (const b of list) {
          if (found.length >= 5) return;
          if (labelOf(b).toLowerCase().includes(w)) found.push(b);
          walk(b.children ?? []);
        }
      };
      walk(tree);
      for (const b of found)
        items.push({
          id: `block:${b.id}`,
          label: labelOf(b),
          description: "On this page",
          group: "On this page",
          icon: <Icon name="structure" />,
          onSelect: () => chooseBlockRef.current(b.id),
        });
    }
    const actions: (CommandPaletteItem & { words?: string })[] = [];
    if (place && devices.length > 1)
      actions.push({
        id: "do:phone",
        label: `${hiddenOnPhone ? "Show" : "Hide"} ${labelOf(place.block)} on phone`,
        group: "Do",
        icon: <Icon name="phone" />,
        onSelect: () => setHidden(phone, !hiddenOnPhone),
      });
    if (props.history)
      actions.push({
        id: "do:history",
        label: "Open History",
        words: "versions undo restore",
        group: "Do",
        icon: <Icon name="history" />,
        onSelect: () => setHistoryOpen(true),
      });
    actions.push({
      id: "do:tour",
      label: "Take the tour again",
      words: "help start",
      group: "Do",
      icon: <Icon name="search" />,
      onSelect: () => setTouring(true),
    });
    for (const { words: also, ...item } of actions)
      if (has(item.label) || (w !== "" && (also ?? "").includes(w))) items.push(item);
    return items;
  };

  // ---- the first-time tour (step 336, board builder-tour) ----
  const tourSteps = useMemo<TourStep[]>(() => {
    const rectOf = (selector: string) => () =>
      document.querySelector(selector)?.getBoundingClientRect() ?? null;
    return [
      {
        title: "Click anything to change it",
        text: "Words, photos and buttons are changed right on the page. Try it: click this heading and type.",
        target: () => {
          const f = frame.current;
          const el = f?.contentDocument?.querySelector(
            "[data-oks-builder-content] h1, [data-oks-builder-content] h2",
          );
          if (!f || !el) return null;
          const fr = f.getBoundingClientRect();
          const s = f.offsetWidth ? fr.width / f.offsetWidth : 1;
          const er = el.getBoundingClientRect();
          const r = new DOMRect(
            fr.left + er.left * s,
            fr.top + er.top * s,
            er.width * s,
            er.height * s,
          );
          return r.bottom > fr.top && r.top < window.innerHeight ? r : null;
        },
      },
      {
        title: "Add more",
        text: "Widgets and ready sections are here. A new block goes after the one you chose.",
        target: rectOf(".oks-lay-panel"),
      },
      {
        title: "Every screen size",
        text: "Switch to tablet or phone to see the page there. A change made there is for that size only.",
        target: rectOf(".oks-lay-sizes"),
      },
      {
        title: "Check and publish",
        text: "Tips show what could be better before you publish. They never stop you publishing.",
        target: () =>
          (
            document.querySelector("[data-oks-tour='check']") ??
            document.querySelector(".oks-editbar-save")
          )?.getBoundingClientRect() ?? null,
      },
    ];
  }, []);

  const tools = (
    <div role="toolbar" aria-label="Layout tools" className="oks-editor-bar oks-lay-tools">
      <span role="radiogroup" aria-label="Preview size" className="oks-editor-sizes oks-lay-sizes">
        {[...devices].reverse().map((d) => (
          <label key={d.key} className="oks-lay-size" title={d.label}>
            <input
              type="radio"
              name="layout-device"
              checked={device === d.key}
              onChange={() => setDevice(d.key)}
            />
            <Icon name={SIZE_ICON[d.key] ?? "desktop"} />
            <span className="oks-sr-only">{d.label}</span>
          </label>
        ))}
      </span>
      <Button
        variant="bordered"
        className="oks-lay-search"
        aria-label="Search or jump to"
        startContent={<Icon name="search" />}
        aria-keyshortcuts="Control+K"
        onPress={() => setSearchOpen(true)}
      >
        <span className="oks-lay-search-words">Search or jump to</span>
        <kbd>Ctrl K</kbd>
      </Button>
      <span className="oks-editor-bar-end oks-lay-history">
        <Button
          isIconOnly
          variant="ghost"
          aria-label="Undo"
          isDisabled={past.length === 0 || viewing !== null}
          onPress={undo}
        >
          <Icon name="undo" />
        </Button>
        <Button
          isIconOnly
          variant="ghost"
          aria-label="Redo"
          isDisabled={future.length === 0 || viewing !== null}
          onPress={redo}
        >
          <Icon name="redo" />
        </Button>
        <Button
          isIconOnly
          variant="ghost"
          aria-label="Structure"
          aria-pressed={structure === "auto" ? undefined : structure === "open"}
          onPress={() => {
            setHistoryOpen(false);
            setViewing(null);
            setStructure(structureShown() && !historyOpen ? "closed" : "open");
          }}
        >
          <Icon name="structure" />
        </Button>
        {props.history ? (
          <Button
            isIconOnly
            variant="ghost"
            aria-label="History"
            aria-pressed={historyOpen}
            onPress={() => {
              if (historyOpen) setViewing(null);
              setHistoryOpen(!historyOpen);
            }}
          >
            <Icon name="history" />
          </Button>
        ) : null}
        {siteData ? (
          <Button
            isIconOnly
            variant="ghost"
            aria-label="Site styles"
            aria-pressed={siteOpen}
            onPress={() => {
              setSiteOpen((o) => !o);
              setUsesKey(null);
            }}
          >
            <Icon name="palette" />
          </Button>
        ) : null}
        {props.registerSave ? null : (
          <Button color="primary" isDisabled={saving} onPress={() => void save()}>
            Save
          </Button>
        )}
      </span>
    </div>
  );

  // Add: the widgets in their groups, found by name.
  const addPanel = (
    <div className="oks-lay-add">
      {props.sectionLibrary ? (
        <Button
          variant="bordered"
          className="oks-lay-addsection"
          startContent={<Icon name="plus" />}
          onPress={() => openLibrary(null)}
        >
          Add a section
        </Button>
      ) : null}
      <TextField
        className="oks-lay-find"
        type="search"
        aria-label="Find a widget"
        placeholder="Find a widget"
        startIcon={<Icon name="search" />}
        value={query}
        onChange={setQuery}
      />
      {insertAt !== null || (picking && place) ? (
        <p className="oks-lay-where" role="status">
          <span>
            {insertAt !== null
              ? "It goes where you pressed +."
              : `It goes into or after ${place ? nameOf(place.block) : ""}.`}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onPress={() => {
              setInsertAt(null);
              setPicking(false);
            }}
          >
            Cancel
          </Button>
        </p>
      ) : null}
      {groups.map((g) => {
        const items = shown.filter((c) => c.group === g);
        if (items.length === 0) return null;
        return (
          <section key={g} aria-label={g} className="oks-lay-group">
            <h3>{g}</h3>
            <div className="oks-lay-tiles">
              {items.map((c) => (
                <Button
                  key={c.key}
                  variant="bordered"
                  className="oks-lay-tile"
                  onPress={() => add(c.key)}
                >
                  <span className="oks-lay-tile-in">
                    <Icon name={ICONS[c.key] ? c.key : ICONS[c.type] ? c.type : "plugin"} />
                    <span>{c.label}</span>
                  </span>
                </Button>
              ))}
            </div>
          </section>
        );
      })}
      {shown.length === 0 ? <p className="oks-lay-none">No widget has that name.</p> : null}
    </div>
  );

  // Nothing chosen: what to add, or the page's own settings.
  const startPanel = (
    <Tabs
      aria-label="Add or page settings"
      className="oks-lay-tabs"
      variant="underlined"
      color="primary"
      selectedKey={panelTab}
      onSelectionChange={(key) => setPanelTab(String(key))}
    >
      <Tab key="add" title="Add">
        {panelTab === "add" ? <div className="oks-lay-scroll">{addPanel}</div> : null}
      </Tab>
      <Tab key="page" title={props.sideLabel ?? "Page"}>
        {panelTab === "page" ? <div className="oks-lay-scroll">{props.side}</div> : null}
      </Tab>
    </Tabs>
  );

  // A block chosen: its name, then Content, Style and Advanced.
  const blockPanel = place ? (
    <section aria-label="Settings of the chosen block" className="oks-lay-block">
      <header className="oks-lay-head">
        <Button isIconOnly variant="ghost" aria-label="Back to the widgets" onPress={toAdding}>
          <Icon name="back" />
        </Button>
        <span className="oks-lay-name">
          <b>{nameOf(place.block)}</b>
          {place.parent ? <small>in {nameOf(place.parent)}</small> : null}
        </span>
        <Button
          variant="bordered"
          size="sm"
          startContent={<Icon name="plus" />}
          onPress={() => {
            setPicking(true);
            setPanelTab("add");
          }}
        >
          Add
        </Button>
      </header>
      <Tabs
        aria-label="Settings"
        className="oks-lay-tabs"
        variant="underlined"
        color="primary"
        selectedKey={blockTab}
        onSelectionChange={(key) => setBlockTab(String(key))}
      >
        <Tab key="content" title="Content">
          {blockTab === "content" ? (
            <div className="oks-lay-scroll">
              <p className="oks-lay-label">{labelOf(place.block)}</p>
              {typeSettings}
            </div>
          ) : null}
        </Tab>
        <Tab key="style" title="Style">
          {blockTab === "style" && place.block.type === "linked-section" ? (
            <div className="oks-lay-scroll">
              <p className="oks-sty-hint">
                A synced section keeps the look it was saved with. To change it, press Edit
                everywhere on the Content tab, or turn it into a copy here.
              </p>
            </div>
          ) : blockTab === "style" ? (
            <div className="oks-lay-scroll">
              <StylePanel
                key={place.block.id}
                block={place.block}
                style={style}
                devices={devices}
                device={device}
                site={siteData?.styles ?? null}
                onStyle={setStyle}
                {...(siteData?.canChange ? { onSiteText: toSiteText } : {})}
                measure={measureProperty}
                onMessage={setMessage}
              >
                {savedData ? (
                  <SavedStylePicker
                    kind={place.block.type}
                    colourOf={(value) => {
                      const key = /^var\(--oks-c-([a-z0-9-]+)\)$/.exec(value)?.[1];
                      const c = key ? siteData?.styles.colors.find((x) => x.key === key) : null;
                      return c ? c.light : value;
                    }}
                    list={savedData.list.filter((s) => s.kind === place.block.type)}
                    placesOf={placesOf}
                    current={
                      typeof place.block.props["savedStyle"] === "string"
                        ? place.block.props["savedStyle"]
                        : null
                    }
                    canChange={savedData.canChange}
                    changedHere={[
                      ...new Set(Object.values(style).flatMap((d) => Object.keys(d ?? {}))),
                    ].filter((p) => p !== "display")}
                    kept={kept.has(place.block.id)}
                    onPick={pickSaved}
                    onSaveNew={saveNewLook}
                    onUpdate={updateSavedLook}
                    onKeep={() => setKept((k) => new Set(k).add(place.block.id))}
                  />
                ) : null}
              </StylePanel>
            </div>
          ) : null}
        </Tab>
        <Tab key="motion" title="Motion">
          {blockTab === "motion" ? (
            <div className="oks-lay-scroll">
              <MotionPanel
                key={place.block.id}
                motion={checkMotion(place.block.props["motion"])}
                onChange={(next) => {
                  const before = checkMotion(place.block.props["motion"]);
                  setProp("motion", next ?? undefined);
                  // Step 350: picking an effect, its speed or its wait plays it on the page at once.
                  if (
                    live &&
                    next?.in &&
                    (next.in !== before?.in ||
                      next.speed !== before?.speed ||
                      next.delay !== before?.delay)
                  ) {
                    const b = place.block;
                    window.setTimeout(() => playMotion(b, next), 60);
                  }
                }}
                onPlay={live ? () => playMotion(place.block) : undefined}
              />
            </div>
          ) : null}
        </Tab>
        <Tab key="advanced" title="Advanced">
          {blockTab === "advanced" ? (
            <div className="oks-lay-scroll">
              <div role="group" aria-label="Move or remove" className="oks-lay-moves">
                <Button onPress={() => moveBy(-1)}>Move up</Button>
                <Button onPress={() => moveBy(1)}>Move down</Button>
                <Button onPress={moveOut}>Move out</Button>
                <Button onPress={moveIn}>Move into the block above</Button>
                <Button onPress={duplicate}>Duplicate</Button>
                <Button color="danger" onPress={remove}>
                  Delete
                </Button>
              </div>
              <fieldset className="oks-lay-set">
                <legend>Hide on</legend>
                {devices.map((d) => (
                  <label key={d.key}>
                    <input
                      type="checkbox"
                      checked={hiddenOn(d.key)}
                      onChange={(e) => setHidden(d.key, e.target.checked)}
                    />{" "}
                    {d.label}
                  </label>
                ))}
              </fieldset>
              <fieldset className="oks-lay-set">
                <legend>
                  Free position on {devices.find((d) => d.key === device)!.label.toLowerCase()}
                </legend>
                <label>
                  <input
                    type="checkbox"
                    checked={freeOn}
                    onChange={(e) =>
                      e.target.checked
                        ? setMany(device, {
                            position: "absolute",
                            top: here["top"] ?? "0px",
                            "inset-inline-start": here["inset-inline-start"] ?? "0px",
                            width: here["width"] ?? "200px",
                            height: here["height"] ?? "100px",
                          })
                        : setMany(device, {
                            position: null,
                            top: null,
                            bottom: null,
                            "inset-inline-start": null,
                            "inset-inline-end": null,
                          })
                    }
                  />{" "}
                  Place this block freely on this screen size
                </label>
                {freeOn
                  ? (
                      [
                        ["top", "From the top"],
                        ["inset-inline-start", "From the start"],
                        ["width", "Width"],
                        ["height", "Height"],
                      ] as const
                    ).map(([property, label]) => (
                      <p key={`${device}-${property}-${here[property] ?? ""}`}>
                        <label>
                          {label}{" "}
                          <input
                            type="text"
                            inputMode="decimal"
                            defaultValue={here[property] ?? ""}
                            style={{ inlineSize: "7rem" }}
                            onBlur={(e) => {
                              const raw = e.target.value.trim();
                              if (raw === "") return;
                              setMany(device, {
                                [property]: /^-?\d+(\.\d+)?$/.test(raw) ? `${raw}px` : raw,
                              });
                            }}
                          />
                        </label>
                      </p>
                    ))
                  : null}
                {warnings.length > 0 ? (
                  <ul aria-label="Warnings about this position">
                    {warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                ) : null}
                {freeOn && place.parent ? (
                  <p>
                    <Button onPress={makeContainerRelative}>
                      Make the block it sits in relative
                    </Button>
                  </p>
                ) : null}
              </fieldset>
              {props.canLock ? (
                <fieldset className="oks-lay-set">
                  <legend>Design lock</legend>
                  <label>
                    <input
                      type="checkbox"
                      checked={locked}
                      onChange={(e) => setProp("locked", e.target.checked)}
                    />{" "}
                    Locked: your client cannot change this part
                  </label>
                  {locked
                    ? field(
                        "What a client may still do",
                        <select
                          value={String(place.block.props["lockMode"] ?? "")}
                          onChange={(e) => setProp("lockMode", e.target.value)}
                        >
                          <option value="">Nothing</option>
                          <option value="content">Change the words</option>
                        </select>,
                      )
                    : null}
                </fieldset>
              ) : null}
            </div>
          ) : null}
        </Tab>
      </Tabs>
    </section>
  ) : null;

  // The page itself, with the chosen block's outline, name and tools, and a blue + under each section.
  const stage = (
    <section aria-label="Preview" className="oks-lay-stage">
      {props.toolbar ? <div className="oks-lay-notes">{props.toolbar}</div> : null}
      {viewing ? (
        <ViewingBanner
          when={whenWords(viewing.version.createdAt)}
          onBack={() => setViewing(null)}
          onRestore={restoreViewing}
        />
      ) : null}
      {message ? (
        <p role="alert" className="oks-lay-toast" data-tone="danger">
          {message}
        </p>
      ) : null}
      {saved || note ? (
        <p role="status" className="oks-lay-toast">
          {saved || note}
        </p>
      ) : null}
      {onLargestScreen ? null : (
        <p className="oks-lay-devbar">
          <Icon name={SIZE_ICON[device] ?? "phone"} />
          <span>
            {hereDevice.label} view · Changes here apply to {hereDevice.label.toLowerCase()}s only
          </span>
          <span className="oks-lay-legend">
            <i aria-hidden="true" />
            Changed for {hereDevice.label.toLowerCase()}
          </span>
        </p>
      )}
      <div ref={holder} className="oks-lay-holder">
        <iframe
          ref={frame}
          title="Page preview"
          className="oks-lay-frame"
          onLoad={wireFrame}
          // The real page is the site's own admin address and needs its scripts; blocks drawn alone run none.
          {...(live ? { src: props.frameSrc } : { srcDoc, sandbox: "allow-same-origin" })}
          style={{
            left: Math.max(0, (box.width - deviceWidth * scale) / 2),
            width: `${deviceWidth}px`,
            height: Math.max(box.height, 300) / scale,
            transform: scale < 1 ? `scale(${scale})` : undefined,
          }}
        />
        {marks.chosen && place ? (
          <div
            className="oks-lay-chosen"
            style={{
              top: marks.chosen.top,
              left: marks.chosen.left,
              width: marks.chosen.width,
              height: marks.chosen.height,
            }}
          >
            <span className="oks-lay-bar">
              <span className="oks-lay-tag">{nameOf(place.block)}</span>
              {(() => {
                const motion = checkMotion(place.block.props["motion"]);
                const shown = motion?.in ?? motion?.hover ?? motion?.scroll;
                return shown ? (
                  <span className="oks-lay-motion" title="This block has motion">
                    {MOTION_NAMES[shown]}
                  </span>
                ) : null;
              })()}
              <span role="group" aria-label="Quick tools" className="oks-lay-quick">
                {place.block.type === "image" && props.pictures ? (
                  <>
                    <Button
                      size="sm"
                      className="oks-lay-word"
                      onPress={() =>
                        props.pictures?.choose((url, alt) =>
                          run(
                            updateProps(treeRef.current, place.block.id, {
                              ...place.block.props,
                              src: url,
                              ...(alt && !place.block.props["alt"] ? { alt } : {}),
                            }),
                          ),
                        )
                      }
                    >
                      <Icon name="pic-replace" />
                      Replace
                    </Button>
                    <Button size="sm" className="oks-lay-word" onPress={() => askPicture("crop")}>
                      <Icon name="pic-crop" />
                      Crop
                    </Button>
                    <Button
                      size="sm"
                      className="oks-lay-word"
                      onPress={() => askPicture("describe")}
                    >
                      <Icon name="pic-describe" />
                      Describe
                    </Button>
                    <span className="oks-lay-sep" aria-hidden="true" />
                  </>
                ) : null}
                <span
                  className="oks-lay-handle"
                  title="Drag to move it on the page"
                  draggable={false}
                  onDragStart={(e) => e.preventDefault()}
                  onPointerDown={dragOnPage}
                >
                  <Icon name="drag" />
                </span>
                <Button isIconOnly size="sm" aria-label="Move this up" onPress={() => moveBy(-1)}>
                  <Icon name="up" />
                </Button>
                <Button isIconOnly size="sm" aria-label="Move this down" onPress={() => moveBy(1)}>
                  <Icon name="down" />
                </Button>
                <Button isIconOnly size="sm" aria-label="Copy this" onPress={duplicate}>
                  <Icon name="copy" />
                </Button>
                {canSaveSections && place.block.type === "section" ? (
                  <Button
                    isIconOnly
                    size="sm"
                    aria-label="Save as my section"
                    onPress={() => startSaving(place.block)}
                  >
                    <Icon name="bookmark" />
                  </Button>
                ) : null}
                <Button isIconOnly size="sm" aria-label="Delete this" onPress={remove}>
                  <Icon name="trash" />
                </Button>
                {blockMenu}
              </span>
            </span>
            {place.block.type === "image" && props.pictures ? (
              <span className="oks-lay-dropnote" aria-hidden="true">
                Drop to replace
              </span>
            ) : null}
          </div>
        ) : null}
        {dragging ? <div className="oks-lay-shield" aria-hidden="true" /> : null}
        {pageDrop ? (
          <div
            className="oks-lay-drop"
            data-where={pageDrop.where}
            style={{
              top: pageDrop.top,
              left: pageDrop.left,
              width: pageDrop.width,
              height: pageDrop.height,
            }}
          />
        ) : null}
        {marks.gaps.map((g) => (
          <Button
            key={g.index}
            isIconOnly
            size="sm"
            radius="full"
            color="primary"
            className="oks-lay-gap"
            aria-label={`Add a section after ${labelOf(tree[g.index - 1]!)}`}
            style={{ top: g.top }}
            onPress={() => {
              if (props.sectionLibrary) return openLibrary(g.index);
              setInsertAt(g.index);
              toAdding();
            }}
          >
            <Icon name="plus" />
          </Button>
        ))}
      </div>
      {historyOpen && props.history ? (
        <HistoryWindow
          services={props.history}
          nowStatus={props.history.status}
          steps={sessionSteps}
          viewing={viewing ? { id: viewing.version.id, changes: viewing.changes } : null}
          onView={viewVersion}
          onNow={() => setViewing(null)}
          onStep={(i) => {
            setViewing(null);
            undoTo(sessionSteps[i]!.from);
          }}
          onClose={() => {
            setHistoryOpen(false);
            setViewing(null);
          }}
        />
      ) : structure !== "closed" ? (
        <div className="oks-lay-structure">
          <header>
            <h3>Structure</h3>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Close Structure"
              onPress={() => setStructure("closed")}
            >
              <Icon name="close" />
            </Button>
          </header>
          <section aria-label="Blocks on this page" className="oks-lay-tree">
            {tree.length === 0 ? (
              <p>The page is empty. Add a section to start.</p>
            ) : (
              outline(tree, 0)
            )}
          </section>
        </div>
      ) : null}
    </section>
  );

  return (
    <div
      role="group"
      aria-label={props.label ?? "Layout editor"}
      onKeyDown={onKey}
      className="oks-lay"
      data-structure={structure}
      data-viewing={viewing ? "true" : undefined}
    >
      {props.barSlot ? createPortal(tools, props.barSlot) : tools}
      <BuilderSearch
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        local={searchLocal}
        {...(props.searchPages ? { remote: props.searchPages } : {})}
      />
      {touring ? <BuilderTour steps={tourSteps} onDone={() => setTouring(false)} /> : null}
      {props.sectionLibrary && look ? (
        <SectionLibrary
          isOpen={libraryOpen}
          onClose={() => {
            setLibraryOpen(false);
            setInsertAt(null);
          }}
          data={{ ...props.sectionLibrary, saved: savedSecs }}
          after={libraryOpen ? libraryAfter() : null}
          look={look}
          onChoose={chooseSection}
        />
      ) : null}
      {props.sectionLibrary && look ? (
        <SaveSectionWindow
          key={savingSection?.id ?? "closed"}
          block={savingSection}
          suggested={savingSection ? firstHeading(savingSection) : ""}
          groups={props.sectionLibrary.groups}
          look={look}
          onClose={() => setSavingSection(null)}
          onSaved={sectionSaved}
        />
      ) : null}
      <div className="oks-lay-panel oks-editor-panel">
        {viewing ? (
          <>
            <div className="oks-his-paused" role="status">
              <p>Editing is paused while you look at an old version.</p>
            </div>
            <div className="oks-his-dim" inert>
              {startPanel}
            </div>
          </>
        ) : siteOpen && siteData ? (
          <SiteStylesPanel
            data={siteData}
            onChange={changeSite}
            onShow={setUsesKey}
            onPage={(key) => usesOf(key).length}
            saved={
              savedData
                ? {
                    list: savedData.list,
                    placesOf,
                    canChange: savedData.canChange,
                    onChange: changeSaved,
                  }
                : null
            }
            onClose={() => {
              setSiteOpen(false);
              setUsesKey(null);
            }}
          />
        ) : place && !picking ? (
          blockPanel
        ) : (
          startPanel
        )}
      </div>
      {stage}
      {props.narrow ? <div className="oks-lay-narrow">{props.narrow}</div> : null}
    </div>
  );
}
