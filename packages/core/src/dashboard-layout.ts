// Each person's own dashboard: the order of the cards, the ones they hid and how wide each one is (spec: dashboard-edit.html,
// approved 11 Dec 2026). Kept in the settings table under a key of its own per person, like the admin look; only the person
// changes it, and taking it away gives the default dashboard back.
import type { SqlRunner } from "@oks-page/db";

/** A card's width, in twelfths of the row. */
export type DashboardSpan = 3 | 4 | 6 | 8 | 12;
export const DASHBOARD_SPANS: readonly DashboardSpan[] = [3, 4, 6, 8, 12];

export interface DashboardLayout {
  /** Card keys in the person's order; cards not named keep their default place after these. */
  order: string[];
  hidden: string[];
  span: Record<string, DashboardSpan>;
}

export const EMPTY_DASHBOARD_LAYOUT: DashboardLayout = { order: [], hidden: [], span: {} };

const keyOf = (userId: string) => `dashboard:${userId}`;
const CARD_KEY = /^[a-z0-9][a-z0-9:-]{0,59}$/;
const MAX_CARDS = 80;

const isSpan = (v: unknown): v is DashboardSpan =>
  typeof v === "number" && (DASHBOARD_SPANS as readonly number[]).includes(v);

/** A stored or sent layout, cleaned: unknown fields, bad keys and repeats are dropped, never an error on reading. */
export function readDashboardLayout(value: unknown): DashboardLayout {
  const raw = typeof value === "string" ? safeJson(value) : value;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return EMPTY_DASHBOARD_LAYOUT;
  const r = raw as Record<string, unknown>;
  const keys = (v: unknown) =>
    Array.isArray(v)
      ? [...new Set(v.filter((k): k is string => typeof k === "string" && CARD_KEY.test(k)))].slice(
          0,
          MAX_CARDS,
        )
      : [];
  const span: Record<string, DashboardSpan> = {};
  if (r["span"] && typeof r["span"] === "object" && !Array.isArray(r["span"]))
    for (const [k, v] of Object.entries(r["span"] as Record<string, unknown>).slice(0, MAX_CARDS))
      if (CARD_KEY.test(k) && isSpan(v)) span[k] = v;
  return { order: keys(r["order"]), hidden: keys(r["hidden"]), span };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function loadDashboardLayout(
  runner: SqlRunner,
  siteId: string,
  userId: string,
): Promise<DashboardLayout> {
  const rows = await runner.all(
    `select "value" from "settings" where "site_id" = ? and "key" = ?`,
    [siteId, keyOf(userId)],
  );
  return rows[0] ? readDashboardLayout(rows[0]["value"]) : EMPTY_DASHBOARD_LAYOUT;
}

/** Saves the whole layout as sent. Anything that is not a layout is refused in plain words. */
export async function saveDashboardLayout(
  runner: SqlRunner,
  siteId: string,
  userId: string,
  input: unknown,
): Promise<{ ok: true; layout: DashboardLayout } | { ok: false; message: string }> {
  if (input === null || typeof input !== "object" || Array.isArray(input))
    return { ok: false, message: "The request was not understood." };
  const unknown = Object.keys(input).find((k) => !["order", "hidden", "span"].includes(k));
  if (unknown) return { ok: false, message: "This is not part of a dashboard layout." };
  const layout = readDashboardLayout(input);
  await runner.all(
    `insert into "settings" ("site_id", "key", "value", "revision", "updated_at") values (?, ?, ?, 1, ?)
     on conflict ("site_id", "key") do update set "value" = excluded."value", "revision" = "settings"."revision" + 1, "updated_at" = excluded."updated_at"`,
    [siteId, keyOf(userId), JSON.stringify(layout), new Date()],
  );
  return { ok: true, layout };
}

/** Reset to default: the person's layout goes, so every card is back in its own place and width. */
export async function resetDashboardLayout(
  runner: SqlRunner,
  siteId: string,
  userId: string,
): Promise<void> {
  await runner.all(`delete from "settings" where "site_id" = ? and "key" = ?`, [
    siteId,
    keyOf(userId),
  ]);
}

/** A card the dashboard can show, with its default width and the widths it may take. */
export interface DashboardCardSpec {
  key: string;
  span: DashboardSpan;
  spans: readonly DashboardSpan[];
  /** A small tile (a number): two to a row on narrower screens, where the other cards take the whole row. */
  small?: boolean;
}

export interface PlacedCard {
  key: string;
  /** The width it was given (or its default). */
  span: DashboardSpan;
  /** The width it is drawn at: the last card of a row grows to fill it, so no row ends in a gap. */
  fill: number;
}

/**
 * The cards to draw, in the person's order and widths, and the hidden ones. A card the layout does not name (a new one, or one
 * that only shows now) keeps its default place: after the named card that comes before it by default.
 */
export function arrangeDashboard(
  cards: readonly DashboardCardSpec[],
  layout: DashboardLayout,
): { order: string[]; shown: PlacedCard[]; hidden: string[] } {
  const known = new Map(cards.map((c) => [c.key, c]));
  const order = layout.order.filter((k) => known.has(k));
  for (const [i, c] of cards.entries()) {
    if (order.includes(c.key)) continue;
    // Behind the nearest card before it by default that is already placed; at the start when there is none.
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const p = order.indexOf(cards[j]!.key);
      if (p >= 0) {
        at = p + 1;
        break;
      }
    }
    order.splice(at, 0, c.key);
  }
  const hidden = order.filter((k) => layout.hidden.includes(k));
  const shown = order
    .filter((k) => !layout.hidden.includes(k))
    .map((k) => {
      const spec = known.get(k)!;
      const want = layout.span[k];
      const span = want && spec.spans.includes(want) ? want : spec.span;
      return { key: k, span, fill: span as number };
    });
  const fill = fillRows(shown.map((c) => c.span));
  shown.forEach((c, i) => (c.fill = fill[i]!));
  return { order, shown, hidden };
}

/** Rows of twelve: when the next card does not fit, the row's last card takes the rest, so no row ends in a gap. */
export function fillRows(spans: readonly number[]): number[] {
  const fill = spans.map((s) => Math.min(12, Math.max(1, s)));
  let used = 0;
  for (const [i, span] of fill.entries()) {
    if (used + span > 12) {
      fill[i - 1]! += 12 - used;
      used = 0;
    }
    used += span;
  }
  if (fill.length > 0) fill[fill.length - 1]! += 12 - used;
  return fill;
}

/** The layout after moving a card from one place to another among the shown ones. */
export function moveDashboardCard(
  layout: DashboardLayout,
  shownOrder: readonly string[],
  allOrder: readonly string[],
  key: string,
  to: number,
): DashboardLayout {
  const shown = shownOrder.filter((k) => k !== key);
  shown.splice(Math.max(0, Math.min(shown.length, to)), 0, key);
  // Hidden cards keep their place relative to the card before them.
  const order: string[] = [];
  let s = 0;
  for (const k of allOrder) {
    if (shownOrder.includes(k)) order.push(shown[s++]!);
    else order.push(k);
  }
  return { ...layout, order };
}
