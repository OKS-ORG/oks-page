// Two small helps for the reader of a long text: how long it takes to read, and the list of its parts ("On this page").
// Pure code: no database, no browser.

const WORDS_A_MINUTE = 200;

/** How many words a text has, counted as the language writes them (also without spaces). */
export function countWords(text: string): number {
  let words = 0;
  for (const part of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text))
    if (part.isWordLike) words++;
  return words;
}

/** The minutes a text takes to read, at least 1. */
export function readingMinutes(text: string): number {
  return Math.max(1, Math.round(countWords(text) / WORDS_A_MINUTE));
}

export interface TextPart {
  /** The anchor of the heading in the page. */
  id: string;
  title: string;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const plain = (html: string): string =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] !== "#") return NAMED[name.toLowerCase()] ?? whole;
      const code =
        name[1]!.toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
    .replace(/\s+/g, " ")
    .trim();

const anchor = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "part";

/**
 * The second-level headings of a page's own HTML, and that HTML with an anchor on each of them. The HTML is the one the
 * product's own writer made, so a heading is always `<h2>` with plain attributes.
 */
export function pageParts(html: string): { html: string; parts: TextPart[] } {
  const parts: TextPart[] = [];
  const used = new Set<string>();
  const out = html.replace(
    /<h2((?:\s[^>]*)?)>([\s\S]*?)<\/h2>/g,
    (whole, attributes: string, inner: string) => {
      const title = plain(inner);
      if (!title) return whole;
      const own = /\sid="([^"]+)"/.exec(attributes)?.[1];
      let id = own ?? anchor(title);
      if (!own) for (let n = 2; used.has(id); n++) id = `${anchor(title)}-${n}`;
      used.add(id);
      parts.push({ id, title });
      return own ? whole : `<h2 id="${id}"${attributes}>${inner}</h2>`;
    },
  );
  return { html: out, parts };
}
