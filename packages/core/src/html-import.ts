// HTML into pages and posts (spec 03, section 9). The HTML is read by parse5, which parses as a browser does but runs
// nothing and fetches nothing, and only the blocks the editor has are made from it, so every result still passes the
// block checks on save. What is left out or made safe on the way is told, in plain words.
import type { SqlRunner } from "@oks-page/db";
import { isSafeUrl, isSafeVideoUrl } from "@oks-page/content-safety";
import type { Actor } from "./content.js";
import {
  importRows,
  MAX_IMPORT_CHARS,
  type ImportReport,
  type ImportResult,
  type ImportRow,
} from "./import-pages.js";

export const MAX_HTML_FILES = 100;
export const MAX_HTML_FILE_CHARS = 500_000;
/** How deep elements may sit inside each other: deeper text is not looked at (a file made to break the reader). */
const MAX_DEPTH = 200;

/** A node as parse5 builds it: only what is read here. */
export interface HtmlNode {
  nodeName: string;
  value?: string;
  attrs?: { name: string; value: string }[];
  childNodes?: HtmlNode[];
}

type Run =
  | { type: "text"; text: string; styles: Record<string, boolean> }
  | { type: "link"; text: string; href: string };

export interface ConvertedHtml {
  title: string;
  blocks: unknown[];
  /** What was made safe or tidied. */
  fixed: string[];
  /** What could not be brought over, so a person has to look. */
  needs: string[];
}

const attr = (node: HtmlNode, name: string): string =>
  node.attrs?.find((a) => a.name === name)?.value ?? "";

/** Elements whose inside is never content. */
const DROPPED: Record<string, { list: "fixed" | "needs"; note: string }> = {
  script: { list: "fixed", note: "Removed a script." },
  style: { list: "fixed", note: "Removed a style sheet." },
  form: { list: "needs", note: "A form cannot be brought over. Add a form block instead." },
  object: { list: "needs", note: "An embedded object was left out." },
  embed: { list: "needs", note: "An embedded object was left out." },
  svg: { list: "needs", note: "A drawing (SVG) was left out. Upload it as a picture." },
  audio: { list: "needs", note: "A sound player was left out. Add an audio block instead." },
};
const SILENT = new Set(["head", "title", "noscript", "template", "meta", "link", "#comment"]);
const BLOCKS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "body",
  "details",
  "div",
  "dl",
  "dt",
  "dd",
  "figure",
  "figcaption",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "html",
  "iframe",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "ul",
  "video",
]);

/** Everything the text of a node says, with spaces as the browser would show them kept for code only. */
function rawText(node: HtmlNode, depth = 0): string {
  if (depth > MAX_DEPTH) return "";
  if (node.nodeName === "#text") return node.value ?? "";
  if (node.nodeName === "br") return "\n";
  if (DROPPED[node.nodeName] || SILENT.has(node.nodeName)) return "";
  return (node.childNodes ?? []).map((child) => rawText(child, depth + 1)).join("");
}

/** The blocks of a parsed HTML document. The first level-one heading, or else the `<title>`, is the title. */
export function htmlTreeToBlocks(root: HtmlNode): ConvertedHtml {
  const blocks: unknown[] = [];
  const fixed = new Set<string>();
  const needs = new Set<string>();
  let heading = "";
  let documentTitle = "";
  let n = 0;
  const make = (type: string, props: Record<string, unknown>, content: unknown) => ({
    id: `html${++n}`,
    type,
    props,
    content,
    children: [],
  });
  const drop = (name: string) => {
    const rule = DROPPED[name]!;
    (rule.list === "fixed" ? fixed : needs).add(rule.note);
  };

  // Text that is not yet a block: it becomes a paragraph when a block starts or the file ends. Pictures met on the way
  // follow that paragraph.
  let runs: Run[] = [];
  let pictures: unknown[] = [];

  /** Runs of the same look are joined, and spaces are kept as a browser shows them: never two together. */
  const tidy = (list: Run[]): Run[] => {
    const look = (r: Run) => (r.type === "link" ? r.href : JSON.stringify(r.styles));
    const joined: Run[] = [];
    for (const run of list) {
      const last = joined.at(-1);
      if (last && last.type === run.type && look(last) === look(run))
        joined[joined.length - 1] = { ...last, text: last.text + run.text };
      else joined.push(run);
    }
    const out: Run[] = [];
    for (const run of joined) {
      let text = run.text.replace(/[ \t\r\f\n]+/g, " ");
      const before = out.at(-1)?.text;
      if (before === undefined || before.endsWith(" ")) text = text.replace(/^ /, "");
      if (text !== "") out.push({ ...run, text });
    }
    const last = out.at(-1);
    if (last) out[out.length - 1] = { ...last, text: last.text.replace(/ $/, "") };
    return out.filter((r) => r.text !== "");
  };
  const flush = (type = "paragraph", props: Record<string, unknown> = {}) => {
    const content = tidy(runs);
    runs = [];
    if (content.length > 0) blocks.push(make(type, props, content));
    blocks.push(...pictures);
    pictures = [];
  };

  const picture = (node: HtmlNode, caption = ""): void => {
    const src = attr(node, "src").trim();
    if (!src) return;
    if (!isSafeUrl(src)) {
      needs.add("A picture with an address that is not safe was left out.");
      return;
    }
    const alt = attr(node, "alt").trim();
    if (/^https?:\/\//i.test(src))
      needs.add("Pictures are still loaded from their old address. Upload them to your library.");
    if (!alt) needs.add("A picture has no description. Add one before you publish.");
    pictures.push(make("image", { src, alt, ...(caption ? { caption } : {}) }, null));
  };

  const inline = (node: HtmlNode, styles: Record<string, boolean>, href: string, depth: number) => {
    if (depth > MAX_DEPTH) return;
    const name = node.nodeName;
    if (name === "#text") {
      const text = node.value ?? "";
      runs.push(href ? { type: "link", text, href } : { type: "text", text, styles });
      return;
    }
    if (DROPPED[name]) return drop(name);
    if (SILENT.has(name)) return;
    if (name === "br") {
      runs.push({ type: "text", text: " ", styles });
      return;
    }
    if (name === "img") return picture(node);
    // A block inside a line of text (a heading in a link, say) ends the line and starts its own.
    if (BLOCKS.has(name)) return block(node, depth + 1);
    const next = { ...styles };
    if (name === "b" || name === "strong") next["bold"] = true;
    if (name === "i" || name === "em") next["italic"] = true;
    if (name === "u") next["underline"] = true;
    if (name === "s" || name === "del" || name === "strike") next["strike"] = true;
    if (name === "code" || name === "kbd") next["code"] = true;
    let link = href;
    if (name === "a") {
      const to = attr(node, "href").trim();
      if (to && isSafeUrl(to)) link = to;
      else if (to) fixed.add("Made a link safe: its address was removed and its words kept.");
    }
    if (Object.keys(node.attrs ?? []).length && node.attrs!.some((a) => /^on/i.test(a.name)))
      fixed.add("Removed scripts written inside the page's elements.");
    for (const child of node.childNodes ?? []) inline(child, next, link, depth + 1);
  };

  /** The words of an element as one line, for a list item, a heading or a table cell. */
  const lineOf = (node: HtmlNode, skip: (child: HtmlNode) => boolean = () => false, depth = 0) => {
    const outer = runs;
    runs = [];
    for (const child of node.childNodes ?? []) {
      if (skip(child)) continue;
      if (child.nodeName === "p" || child.nodeName === "div") {
        for (const inner of child.childNodes ?? []) inline(inner, {}, "", depth + 1);
        runs.push({ type: "text", text: " ", styles: {} });
      } else inline(child, {}, "", depth + 1);
    }
    const made = tidy(runs);
    runs = outer;
    return made;
  };

  const list = (node: HtmlNode, depth: number) => {
    for (const item of node.childNodes ?? []) {
      if (item.nodeName !== "li") continue;
      const box = item.childNodes?.find(
        (c) => c.nodeName === "input" && attr(c, "type") === "checkbox",
      );
      const nested = (c: HtmlNode) => c.nodeName === "ul" || c.nodeName === "ol";
      const content = lineOf(item, (c) => nested(c) || c === box, depth);
      const type = box ? "taskList" : node.nodeName === "ol" ? "numberedList" : "bulletList";
      if (content.length > 0)
        blocks.push(
          make(type, box ? { checked: box.attrs!.some((a) => a.name === "checked") } : {}, content),
        );
      blocks.push(...pictures);
      pictures = [];
      for (const inner of item.childNodes ?? []) if (nested(inner)) list(inner, depth + 1);
    }
  };

  const table = (node: HtmlNode, depth: number) => {
    const rows: { cells: Run[][] }[] = [];
    let header = false;
    const walk = (element: HtmlNode, level: number) => {
      for (const child of element.childNodes ?? []) {
        if (child.nodeName === "tr") {
          const cells = (child.childNodes ?? []).filter(
            (c) => c.nodeName === "td" || c.nodeName === "th",
          );
          if (rows.length === 0 && cells.length > 0)
            header = cells.every((c) => c.nodeName === "th");
          if (cells.length > 0)
            rows.push({ cells: cells.map((c) => lineOf(c, () => false, depth)) });
        } else if (level < 3) walk(child, level + 1);
      }
    };
    walk(node, 0);
    if (rows.length > 0) blocks.push(make("table", header ? { headerRow: true } : {}, { rows }));
    blocks.push(...pictures);
    pictures = [];
  };

  function block(node: HtmlNode, depth: number): void {
    if (depth > MAX_DEPTH) return;
    const name = node.nodeName;
    if (name === "#text") {
      runs.push({ type: "text", text: node.value ?? "", styles: {} });
      return;
    }
    if (DROPPED[name]) return drop(name);
    if (name === "head") {
      const title = node.childNodes?.find((c) => c.nodeName === "title");
      if (title) documentTitle = rawText(title).trim();
      for (const child of node.childNodes ?? []) if (DROPPED[child.nodeName]) drop(child.nodeName);
      return;
    }
    if (SILENT.has(name)) return;
    if (!BLOCKS.has(name)) return inline(node, {}, "", depth);
    flush();
    const level = /^h([1-6])$/.exec(name);
    if (level) {
      const content = lineOf(node, () => false, depth);
      const words = content.map((r) => r.text).join("");
      if (level[1] === "1" && heading === "" && blocks.length === 0) heading = words;
      else if (content.length > 0)
        blocks.push(make("heading", { level: Number(level[1]) }, content));
      blocks.push(...pictures);
      pictures = [];
      return;
    }
    if (name === "hr") {
      blocks.push(make("divider", {}, null));
      return;
    }
    if (name === "pre") {
      const code = rawText(node).replace(/^\n+|\n+$/g, "");
      const language = /language-([\w#+.-]+)/.exec(
        [node, ...(node.childNodes ?? [])].map((c) => attr(c, "class")).join(" "),
      )?.[1];
      if (code)
        blocks.push(
          make("codeBlock", { language: language ?? "plaintext" }, [
            { type: "text", text: code, styles: {} },
          ]),
        );
      return;
    }
    if (name === "ul" || name === "ol") return list(node, depth);
    if (name === "table") return table(node, depth);
    if (name === "blockquote") {
      const content = lineOf(node, () => false, depth);
      if (content.length > 0) blocks.push(make("quote", {}, content));
      blocks.push(...pictures);
      pictures = [];
      return;
    }
    if (name === "figure") {
      const caption = node.childNodes?.find((c) => c.nodeName === "figcaption");
      const image = node.childNodes?.find((c) => c.nodeName === "img");
      if (image) {
        picture(image, caption ? rawText(caption).trim() : "");
        flush();
        return;
      }
    }
    if (name === "iframe" || name === "video") {
      const source = node.childNodes?.find((c) => c.nodeName === "source");
      const src = (attr(node, "src") || (source ? attr(source, "src") : "")).trim();
      if (src && isSafeVideoUrl(src)) blocks.push(make("video", { src }, null));
      else needs.add("An embedded frame or video was left out. Add it again as a video or link.");
      return;
    }
    for (const child of node.childNodes ?? []) block(child, depth + 1);
    flush();
  }

  block(root.nodeName === "#document" ? { ...root, nodeName: "html" } : root, 0);
  flush();
  return {
    title: heading || documentTitle,
    blocks,
    fixed: [...fixed],
    needs: [...needs],
  };
}

/** The blocks of an HTML text (a whole document or a part of one). */
export async function htmlToBlocks(html: string): Promise<ConvertedHtml> {
  // Loaded only when something is imported: the sites that never import pay nothing for it.
  const { parse } = await import("parse5");
  return htmlTreeToBlocks(parse(html) as unknown as HtmlNode);
}

export interface HtmlFile {
  name: string;
  text: string;
}

/**
 * Imports HTML files, one page or post each, as drafts: the title is the first level-one heading, else the `<title>`,
 * else the file's name. Pictures are not fetched. Each item of the report says what was made safe and what needs a look.
 */
export async function importPagesFromHtml(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  files: HtmlFile[],
  defaultType = "page",
  now: () => number = Date.now,
): Promise<ImportResult> {
  if (files.length === 0)
    return { ok: false, code: "invalid", message: "Choose at least one file." };
  if (files.length > MAX_HTML_FILES)
    return {
      ok: false,
      code: "invalid",
      message: `That is ${files.length} files. At most ${MAX_HTML_FILES} can be imported at once.`,
    };
  if (files.reduce((sum, f) => sum + f.text.length, 0) > MAX_IMPORT_CHARS * 5)
    return { ok: false, code: "invalid", message: "The files are too big together." };
  const rows: ImportRow[] = [];
  const tooBig: ImportReport["items"] = [];
  const told = new Map<number, Pick<ConvertedHtml, "fixed" | "needs">>();
  for (const [index, file] of files.entries()) {
    if (file.text.length > MAX_HTML_FILE_CHARS) {
      tooBig.push({
        row: index + 1,
        name: file.name,
        title: file.name,
        outcome: "skipped",
        note: `The file is too big. It can be at most ${Math.round(MAX_HTML_FILE_CHARS / 1000)} KB.`,
      });
      continue;
    }
    const converted = await htmlToBlocks(file.text);
    told.set(index + 1, converted);
    rows.push({
      number: index + 1,
      name: file.name,
      title: (converted.title || file.name.replace(/\.[A-Za-z0-9]+$/, "").replace(/[-_]+/g, " "))
        .trim()
        .slice(0, 200),
      slug: "",
      type: defaultType,
      status: "",
      blocks: converted.blocks,
    });
  }
  const report = await importRows(runner, actor, siteId, rows, "html", now);
  for (const item of report.items) {
    const about = told.get(item.row);
    if (about?.fixed.length) item.fixed = about.fixed;
    if (about?.needs.length) item.needs = about.needs;
  }
  report.skipped += tooBig.length;
  report.items.push(...tooBig);
  report.items.sort((a, b) => a.row - b.row);
  return { ok: true, ...report };
}
