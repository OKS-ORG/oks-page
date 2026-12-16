// The settings of the widgets added in step 335 (build plan, board builder-photo): a grid, a card slider, before and
// after, team, reviews, a price list, a counter, a map drawn on the page, and a picture's shape and focus point. Every
// reader here takes anything and returns only what is safe to keep, so the block checks and the HTML writer agree.
import type { Repairs } from "./content.js";
import { isSafeUrl } from "./schemes.js";

/** The blocks of step 335 that are new types (the card slider is a slider, the real map is a map). */
export const WIDGET_TYPES = [
  "grid",
  "beforeAfter",
  "team",
  "reviews",
  "priceList",
  "counter",
] as const;

/** A picture's shape: "" keeps the picture as it is. Tall is 4:5, square 1:1, wide 16:9. */
export const PICTURE_SHAPES = ["tall", "square", "wide"] as const;
export type PictureShape = (typeof PICTURE_SHAPES)[number];
export const pictureShape = (raw: unknown): PictureShape | "" =>
  (PICTURE_SHAPES as readonly unknown[]).includes(raw) ? (raw as PictureShape) : "";

/** The point of a picture that stays in view when its shape cuts it: whole percents from the left and the top. The
 * middle (50, 50) is the browser's own choice and is not stored. */
export function readFocus(raw: unknown): { x: number; y: number } | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { x, y } = raw as Record<string, unknown>;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y))
    return null;
  const fx = Math.round(Math.min(100, Math.max(0, x)));
  const fy = Math.round(Math.min(100, Math.max(0, y)));
  return fx === 50 && fy === 50 ? null : { x: fx, y: fy };
}

/** The class that puts a picture's focus point in place (the page's style sheet holds its rule). */
export const focusClass = (focus: { x: number; y: number }): string =>
  `pic-f-${focus.x}-${focus.y}`;

/** How many columns a grid has on a wide screen: 2 to 6, three when not set. */
export const gridColumns = (raw: unknown): number => {
  const n = Math.trunc(Number(raw));
  return n >= 2 && n <= 6 ? n : 3;
};

/** How many slides a slider shows at once: 1 (a slider) to 4 (a card slider). */
export const slidesInView = (raw: unknown): number => {
  const n = Math.trunc(Number(raw));
  return n >= 1 && n <= 4 ? n : 1;
};

const MAX_ITEMS = 100;
const text = (raw: unknown, max: number): string =>
  typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** One person of a team block. The photo is optional; a person needs a name. */
export interface TeamMember {
  photo: string;
  name: string;
  role: string;
}
/** One review: the words and who said them; stars from 1 to 5 are optional. */
export interface Review {
  quote: string;
  name: string;
  detail: string;
  stars: number;
}
/** One line of a price list. */
export interface PriceItem {
  name: string;
  price: string;
  description: string;
}

const list = (raw: unknown): Record<string, unknown>[] =>
  (Array.isArray(raw) ? raw.slice(0, MAX_ITEMS) : []).filter(
    (item): item is Record<string, unknown> =>
      item !== null && typeof item === "object" && !Array.isArray(item),
  );

export const readTeam = (raw: unknown): TeamMember[] =>
  list(raw).flatMap((item) => {
    const name = text(item["name"], 120);
    if (!name) return [];
    const photo =
      typeof item["photo"] === "string" && isSafeUrl(item["photo"])
        ? item["photo"].slice(0, 2000)
        : "";
    return [{ photo, name, role: text(item["role"], 120) }];
  });

export const readReviews = (raw: unknown): Review[] =>
  list(raw).flatMap((item) => {
    const quote = text(item["quote"], 1000);
    if (!quote) return [];
    const stars = Math.trunc(Number(item["stars"]));
    return [
      {
        quote,
        name: text(item["name"], 120),
        detail: text(item["detail"], 120),
        stars: stars >= 1 && stars <= 5 ? stars : 0,
      },
    ];
  });

export const readPrices = (raw: unknown): PriceItem[] =>
  list(raw).flatMap((item) => {
    const name = text(item["name"], 120);
    if (!name) return [];
    return [{ name, price: text(item["price"], 40), description: text(item["description"], 300) }];
  });

/** A counter: the number it ends on, with words before and after it and a line under it. */
export interface Counter {
  to: number;
  decimals: number;
  prefix: string;
  suffix: string;
  label: string;
}
export function readCounter(props: Record<string, unknown>): Counter | null {
  const to = Number(props["to"]);
  if (props["to"] === "" || props["to"] === null || !Number.isFinite(to) || Math.abs(to) > 1e12)
    return null;
  const decimals = Math.min(2, (String(to).split(".")[1] ?? "").length);
  return {
    to: Number(to.toFixed(decimals)),
    decimals,
    prefix: text(props["prefix"], 12),
    suffix: text(props["suffix"], 12),
    label: text(props["label"], 120),
  };
}

/** Where a map's place is, as found when the page was saved (OpenStreetMap only). */
export function readPlace(raw: unknown): { lat: number; lon: number } | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { lat, lon } = raw as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lon !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180)
    return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 };
}

/** The checks of the step 335 settings, run with the other block checks: what is not safe or not offered is removed. */
export function checkWidgetProps(
  type: string,
  props: Record<string, unknown>,
  repairs: Repairs,
): void {
  const drop = (key: string) => {
    if (key in props) {
      delete props[key];
      repairs.add("removed_invalid_setting");
    }
  };
  if (type === "image") {
    if ("shape" in props && !pictureShape(props["shape"])) drop("shape");
    if ("focus" in props) {
      const focus = readFocus(props["focus"]);
      if (focus) props["focus"] = focus;
      else delete props["focus"];
    }
  }
  if (type === "grid" && "columns" in props) props["columns"] = gridColumns(props["columns"]);
  if (type === "slider" && "perView" in props) {
    const n = slidesInView(props["perView"]);
    if (n > 1) props["perView"] = n;
    else delete props["perView"];
  }
  if (type === "beforeAfter") {
    for (const key of ["beforeSrc", "afterSrc"])
      if (key in props && !isSafeUrl(props[key])) {
        delete props[key];
        repairs.add("removed_url");
      }
    for (const key of ["beforeAlt", "afterAlt"])
      if (key in props) props[key] = text(props[key], 300);
    for (const key of ["beforeLabel", "afterLabel"])
      if (key in props) props[key] = text(props[key], 40);
  }
  if (type === "team" && "items" in props) props["items"] = readTeam(props["items"]);
  if (type === "reviews" && "items" in props)
    props["items"] = readReviews(props["items"]).map((r) =>
      r.stars ? r : { quote: r.quote, name: r.name, detail: r.detail },
    );
  if (type === "priceList" && "items" in props) props["items"] = readPrices(props["items"]);
  if (type === "counter") {
    const counter = readCounter(props);
    for (const key of ["to", "prefix", "suffix", "label"]) delete props[key];
    if (counter) {
      props["to"] = counter.to;
      if (counter.prefix) props["prefix"] = counter.prefix;
      if (counter.suffix) props["suffix"] = counter.suffix;
      if (counter.label) props["label"] = counter.label;
    }
  }
  if (type === "map") {
    if ("show" in props && props["show"] !== "page") delete props["show"];
    if ("place" in props) {
      const place = readPlace(props["place"]);
      if (place) props["place"] = place;
      else delete props["place"];
    }
  }
}
