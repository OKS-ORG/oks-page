// Saved styles (step 332, board builder-saved-styles.html): a look the owner saves once from a block ("Soft grey
// band" for sections) and gives to other blocks of the same kind. A block names its saved style in `savedStyle`; the
// site's pages carry one class per saved style, so changing it changes every place that uses it. A block's own
// settings still win over its saved style.
import { BREAKPOINTS, checkStyle, sortRules, styleRules, type Style } from "./styles.js";

export interface SavedStyle {
  id: string;
  name: string;
  /** The kind of block it is for (section, button, heading…). */
  kind: string;
  style: Style;
}

export const MAX_SAVED_STYLES = 60;
export const MAX_SAVED_NAME = 40;
export const SAVED_STYLE_ID = /^[a-z0-9]{8}$/;
const KIND = /^[a-z][a-zA-Z0-9-]{0,40}$/;
const ALL_SIZES = BREAKPOINTS.map((b) => b.name);

/** The class a block with a saved style carries on the site. */
export const savedStyleClass = (id: string): string => `oks-saved-${id}`;

/** A new id for a saved style. */
export function newSavedStyleId(taken: readonly string[] = []): string {
  const letters = "abcdefghijklmnopqrstuvwxyz0123456789";
  for (;;) {
    let id = "";
    for (let i = 0; i < 8; i++) id += letters[Math.floor(Math.random() * letters.length)];
    if (!taken.includes(id)) return id;
  }
}

/** Checks a list of saved styles; the first problem is named in plain words. */
export function checkSavedStyles(
  raw: unknown,
): { list: SavedStyle[]; error: null } | { list: null; error: string } {
  const items = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { list?: unknown }).list)
      ? (raw as { list: unknown[] }).list
      : null;
  if (!items) return { list: null, error: "The saved styles were not understood." };
  if (items.length > MAX_SAVED_STYLES)
    return { list: null, error: `A site keeps at most ${MAX_SAVED_STYLES} saved styles.` };
  const list: SavedStyle[] = [];
  const ids = new Set<string>();
  for (const item of items) {
    if (!item || typeof item !== "object")
      return { list: null, error: "A saved style was not understood." };
    const { id, name, kind, style } = item as Record<string, unknown>;
    if (typeof id !== "string" || !SAVED_STYLE_ID.test(id) || ids.has(id))
      return { list: null, error: "A saved style has no proper name tag." };
    const shown = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
    if (!shown) return { list: null, error: "Give the saved style a name." };
    if (shown.length > MAX_SAVED_NAME)
      return { list: null, error: `Keep the name to ${MAX_SAVED_NAME} letters or fewer.` };
    if (typeof kind !== "string" || !KIND.test(kind))
      return { list: null, error: "A saved style is not for a known kind of block." };
    const checked = checkStyle(style, ALL_SIZES);
    if (checked.messages.length > 0) return { list: null, error: checked.messages[0]! };
    ids.add(id);
    list.push({ id, name: shown, kind, style: checked.style });
  }
  return { list, error: null };
}

/** Reads a stored list; anything wrong is left out (the list was checked when it was saved). */
export function readSavedStyles(raw: unknown): SavedStyle[] {
  const items = Array.isArray(raw) ? raw : [];
  const out: SavedStyle[] = [];
  for (const item of items) {
    const checked = checkSavedStyles([item]);
    if (checked.list && !out.some((s) => s.id === checked.list[0]!.id)) out.push(checked.list[0]!);
  }
  return out;
}

/** The CSS of the saved styles: below a block's own settings (three times the class against four), above the theme. */
export function savedStylesCss(
  list: readonly SavedStyle[],
  enabled: readonly string[] = ALL_SIZES,
): string {
  return sortRules(
    list.flatMap((s) => styleRules(`.${savedStyleClass(s.id)}`.repeat(3), s.style, enabled)),
  );
}
