// What Settings > Content types works with while a type is being changed: the words of the field kinds, keys made from
// names, and how much differs from what is saved.
import type { ContentTypeInfo, FieldDef } from "@oks-page/core";

export const KIND_WORDS: Record<FieldDef["type"], string> = {
  text: "Text",
  "long text": "Long text",
  number: "Number",
  select: "Choose one",
  group: "Repeating group",
  "true / false": "Yes or no",
  date: "Date",
  picture: "Image",
  relation: "Link to content",
};

export const maySortBy = (type: FieldDef["type"]): boolean =>
  !["long text", "picture", "relation", "group"].includes(type);

export const mayFilterBy = (type: FieldDef["type"]): boolean =>
  !["long text", "picture", "group"].includes(type);

/** A key made from a name: lower-case latin letters, numbers and underscores, starting with a letter. */
export const keyOf = (name: string): string =>
  name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[_0-9]+|_+$/g, "")
    .slice(0, 40);

/**
 * A key for a new thing that no other has. A name without latin letters gives no key of its own: `fallback` is used.
 * (Saving a type under a key that exists changes that type, so a new one must never take it.)
 */
export function freeKey(name: string, taken: string[], fallback: string): string {
  const base = keyOf(name) || fallback;
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n += 1) if (!taken.includes(`${base}_${n}`)) return `${base}_${n}`;
}

export interface Draft {
  /** Empty for a type that is not saved yet. */
  key: string;
  label: string;
  urlPrefix: string;
  fields: FieldDef[];
}

export const draftOf = (t: ContentTypeInfo): Draft => ({
  key: t.key,
  label: t.label,
  urlPrefix: t.urlPrefix,
  fields: t.fields,
});

export const EMPTY_DRAFT: Draft = { key: "", label: "", urlPrefix: "", fields: [] };

/** How many things differ: the name, the address, and each field added, removed or changed. A new type counts as one. */
export function countChanges(draft: Draft, saved: Draft | null): number {
  if (!saved) return 1 + draft.fields.length;
  const before = new Map(saved.fields.map((f) => [f.key, JSON.stringify(f)]));
  const after = new Set(draft.fields.map((f) => f.key));
  return (
    (draft.label === saved.label ? 0 : 1) +
    (draft.urlPrefix === saved.urlPrefix ? 0 : 1) +
    draft.fields.filter((f) => before.get(f.key) !== JSON.stringify(f)).length +
    saved.fields.filter((f) => !after.has(f.key)).length
  );
}

/** One of a type, from its name for many: "Cakes" gives "cake", "Stories" "story", "Glass" and "News" stay. */
export function singularOf(label: string): string {
  const word = label.trim().toLowerCase();
  if (/[^aeiou]ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(ss|us|is|news)$/.test(word)) return word;
  if (/(ches|shes|xes|sses)$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}
