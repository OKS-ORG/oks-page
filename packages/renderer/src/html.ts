// Our own HTML writer (spec 03, section 5): blocks become the HTML that is stored in `entries.html` (feeds, email, the
// content API) and the plain text that is stored in `entries.plain_text` (search, excerpts).
//
// Every text and every attribute value is escaped. Only addresses and colours that pass the same checks as the block
// checks are written, so the writer is safe even for blocks that did not go through the checks. oks-ui's own HTML
// function is never used (EC-32).
import { layoutCss } from "./block-css.js";
import { ICONS } from "./icons.js";
import {
  BREAKPOINTS,
  checkStyle,
  generateCss,
  isSafeColor,
  isSafeUrl,
  isSafeVideoUrl,
  DAY_NAMES,
  readForm,
  readHours,
  styleClass,
  SAVED_STYLE_ID,
  savedStyleClass,
  checkMotion,
  motionAttributes,
  focusClass,
  gridColumns,
  pictureShape,
  readCounter,
  readFocus,
  readPlace,
  readPrices,
  readReviews,
  readTeam,
  slidesInView,
  type Block,
  type Style,
} from "@oks-page/content-safety";

export interface Written {
  html: string;
  plainText: string;
  /** Block types the writer does not draw (a plugin's own block, for example). They are left out, never guessed at. */
  skipped: string[];
}

const MAX_DEPTH = 12;
const LIST_TYPES = new Set(["bulletList", "numberedList", "taskList"]);
const CALLOUTS = new Set(["info", "warning", "error", "success", "tip"]);
const SOCIAL: Record<string, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  x: "X",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  github: "GitHub",
  mastodon: "Mastodon",
  email: "Email",
};
const SPACER_SIZES = new Set(["xs", "sm", "md", "lg", "xl"]);
const BUTTON_STYLES = new Set(["solid", "outline", "link"]);

/** A section's background picture: a file of this site's uploads, or "" (step 329). */
export const sectionPicture = (raw: unknown): string =>
  typeof raw === "string" && /^\/uploads\/[\w./-]{1,200}$/.test(raw) && !raw.includes("..")
    ? raw
    : "";

// An anchor name is a short word: letters, digits, dash and underscore, starting with a letter.
const anchorAttribute = (p: Record<string, unknown>): string => {
  const anchor = typeof p["anchor"] === "string" ? p["anchor"] : "";
  return /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(anchor) ? ` id="${anchor}"` : "";
};

export const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const str = (value: unknown): string => (typeof value === "string" ? value : "");
const props = (block: Block): Record<string, unknown> => block.props ?? {};

// ---- inline content: text, links, mentions ----

interface Run {
  type?: unknown;
  text?: unknown;
  href?: unknown;
  styles?: Record<string, unknown>;
}

function runHtml(item: unknown): string {
  if (item === null || typeof item !== "object") return "";
  const run = item as Run;
  let html = escapeHtml(str(run.text)).replace(/\n/g, "<br>");
  const styles = run.styles && typeof run.styles === "object" ? run.styles : {};
  if (styles["code"] === true) html = `<code>${html}</code>`;
  if (styles["bold"] === true) html = `<strong>${html}</strong>`;
  if (styles["italic"] === true) html = `<em>${html}</em>`;
  if (styles["underline"] === true) html = `<u>${html}</u>`;
  if (styles["strikethrough"] === true) html = `<s>${html}</s>`;
  if (styles["superscript"] === true) html = `<sup>${html}</sup>`;
  if (styles["subscript"] === true) html = `<sub>${html}</sub>`;
  const css: string[] = [];
  if (isSafeColor(styles["color"])) css.push(`color:${String(styles["color"]).trim()}`);
  if (isSafeColor(styles["backgroundColor"]))
    css.push(`background-color:${String(styles["backgroundColor"]).trim()}`);
  if (css.length > 0) html = `<span style="${escapeHtml(css.join(";"))}">${html}</span>`;
  if (run.type === "link" && isSafeUrl(run.href))
    html = `<a href="${escapeHtml(str(run.href).trim())}" rel="noopener noreferrer">${html}</a>`;
  else if (run.type === "mention") html = `<span class="mention">${html}</span>`;
  return html;
}

const inline = (content: unknown): string =>
  Array.isArray(content) ? content.map(runHtml).join("") : "";

const inlineText = (content: unknown): string =>
  Array.isArray(content)
    ? content
        .map((item) => (item && typeof item === "object" ? str((item as Run).text) : ""))
        .join("")
    : "";

// ---- opening hours: the week as a table, special days, and a line the page script fills in (spec 19, section 4) ----

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `2026-12-25` as `25 Dec 2026`. */
const dateWords = (d: string): string =>
  `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

const spanWords = (times: [string, string][]): string =>
  times.map(([a, b]) => `${a}\u2013${b === "24:00" ? "00:00" : b}`).join(", ");

function hoursHtml(block: Block): string {
  const hours = readHours(props(block));
  if (!hours) return "";
  const rows = DAY_NAMES.map((name, day) => {
    const found = hours.week.find((w) => w.day === day);
    return `<tr data-day="${day}"><th scope="row">${name}</th><td>${found ? escapeHtml(spanWords(found.times)) : "Closed"}</td></tr>`;
  }).join("");
  const special = hours.special.length
    ? `<ul class="special-days">${hours.special
        .map(
          (s) =>
            `<li data-date="${s.date}">${dateWords(s.date)}: ${s.times.length ? escapeHtml(spanWords(s.times)) : "Closed"}${s.note ? ` (${escapeHtml(s.note)})` : ""}</li>`,
        )
        .join("")}</ul>`
    : "";
  // The page script reads the same hours from the attribute to say whether the business is open now, in the business's own
  // time zone, so a cached page stays right. Without script the table and the special days are all there is.
  const data = escapeHtml(
    JSON.stringify({ tz: hours.tz, week: hours.week, special: hours.special }),
  );
  return `<div class="opening-hours" data-hours="${data}"><table><caption>${escapeHtml(hours.title || "Opening hours")}</caption><tbody>${rows}</tbody></table><p class="open-now" hidden></p>${special}</div>`;
}

// ---- form: fields with real labels, sent to one of a plugin's own addresses (spec 16) ----

const INPUT_TYPES: Record<string, string> = {
  text: "text",
  email: "email",
  tel: "tel",
  number: "number",
  date: "date",
};
const AUTOCOMPLETE: Record<string, string> = { email: "email", tel: "tel" };

function formHtml(block: Block): string {
  const form = readForm(props(block));
  if (!form) return "";
  const base = `f-${block.id.replace(/[^A-Za-z0-9_-]/g, "")}`;
  const parts: string[] = [];
  if (form.title) parts.push(`<h2 class="oks-form-title">${escapeHtml(form.title)}</h2>`);
  for (const f of form.fields) {
    const id = `${base}-${f.name}`;
    const label = escapeHtml(f.label);
    const mark = f.required ? '<span aria-hidden="true"> *</span>' : "";
    const help = f.help ? `<p class="oks-form-help" id="${id}-help">${escapeHtml(f.help)}</p>` : "";
    const describedBy = f.help ? ` aria-describedby="${id}-help"` : "";
    const req = f.required ? " required" : "";
    const reqAria = f.required ? ' aria-required="true"' : "";
    if (f.type === "hidden") {
      parts.push(`<input type="hidden" name="${f.name}" value="${escapeHtml(f.value)}">`);
    } else if (f.type === "consent") {
      parts.push(
        `<div class="oks-form-field"><label class="oks-form-choice" for="${id}"><input type="checkbox" id="${id}" name="${f.name}" value="yes"${req}${describedBy}> <span>${label}${mark}</span></label>${help}</div>`,
      );
    } else if (f.type === "radio" || f.type === "checkbox") {
      const choices = f.options
        .map(
          (o, i) =>
            `<label class="oks-form-choice" for="${id}-${i}"><input type="${f.type}" id="${id}-${i}" name="${f.name}" value="${escapeHtml(o)}"${i === 0 && f.type === "radio" ? req : ""}> <span>${escapeHtml(o)}</span></label>`,
        )
        .join("");
      parts.push(
        `<fieldset class="oks-form-field"${describedBy}><legend>${label}${mark}</legend>${help}${choices}</fieldset>`,
      );
    } else if (f.type === "file") {
      // Pictures and PDF files only (the site checks the bytes again); several may be chosen.
      parts.push(
        `<div class="oks-form-field"><label for="${id}">${label}${mark}</label>${help}<input type="file" id="${id}" name="${f.name}" multiple accept="image/jpeg,image/png,image/gif,image/webp,image/avif,application/pdf,.jpg,.jpeg,.png,.gif,.webp,.avif,.pdf"${req}${reqAria}${describedBy}></div>`,
      );
    } else if (f.type === "select") {
      const options = f.options
        .map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`)
        .join("");
      parts.push(
        `<div class="oks-form-field"><label for="${id}">${label}${mark}</label>${help}<select id="${id}" name="${f.name}"${req}${reqAria}${describedBy}><option value="">-</option>${options}</select></div>`,
      );
    } else if (f.type === "textarea") {
      parts.push(
        `<div class="oks-form-field"><label for="${id}">${label}${mark}</label>${help}<textarea id="${id}" name="${f.name}" rows="6"${f.placeholder ? ` placeholder="${escapeHtml(f.placeholder)}"` : ""}${req}${reqAria}${describedBy}></textarea></div>`,
      );
    } else {
      const auto = AUTOCOMPLETE[f.type] ? ` autocomplete="${AUTOCOMPLETE[f.type]}"` : "";
      parts.push(
        `<div class="oks-form-field"><label for="${id}">${label}${mark}</label>${help}<input type="${INPUT_TYPES[f.type] ?? "text"}" id="${id}" name="${f.name}"${f.placeholder ? ` placeholder="${escapeHtml(f.placeholder)}"` : ""}${auto}${req}${reqAria}${describedBy}></div>`,
      );
    }
  }
  // A field no person sees or reaches; a program that fills in everything fills this in too (spec 15, section 4).
  parts.push(
    `<div class="oks-form-trap" aria-hidden="true"><label for="${base}-hp">Leave this empty</label><input type="text" id="${base}-hp" name="_hp" tabindex="-1" autocomplete="off"></div>`,
  );
  if (form.token) parts.push(`<input type="hidden" name="_t" value="${escapeHtml(form.token)}">`);
  if (form.formId)
    parts.push(`<input type="hidden" name="_form" value="${escapeHtml(form.formId)}">`);
  if (form.note)
    parts.push(
      form.noteHref
        ? `<p class="oks-form-note"><a href="${escapeHtml(form.noteHref)}">${escapeHtml(form.note)}</a></p>`
        : `<p class="oks-form-note">${escapeHtml(form.note)}</p>`,
    );
  parts.push(
    `<button type="submit" class="button button-solid">${escapeHtml(form.submit)}</button>`,
  );
  // A form that asks for a file is sent in parts; any other stays a plain form.
  const enctype = form.fields.some((f) => f.type === "file")
    ? "multipart/form-data"
    : "application/x-www-form-urlencoded";
  return `<form class="oks-form" method="post" action="${form.action}" enctype="${enctype}">${parts.join("")}</form>`;
}

// ---- video: only a few hosts, drawn through their privacy-friendly player address ----

/** A video of an allowed host: the company, the id, the privacy-friendly player address, and the page to watch it on. */
export interface VideoSource {
  company: "YouTube" | "Vimeo";
  id: string;
  player: string;
  watch: string;
}

export function videoOf(raw: string): VideoSource | null {
  if (!isSafeVideoUrl(raw)) return null;
  // eslint-disable-next-line no-control-regex -- the same control characters the address check strips (EC-07)
  const url = new URL(raw.replace(/[\u0000- ]+/g, ""));
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const youtube = (id: string): VideoSource | null =>
    /^[\w-]{6,20}$/.test(id)
      ? {
          company: "YouTube",
          id,
          player: `https://www.youtube-nocookie.com/embed/${id}`,
          watch: `https://www.youtube.com/watch?v=${id}`,
        }
      : null;
  if (host === "youtu.be") return youtube(url.pathname.slice(1));
  if (host === "youtube.com" || host.endsWith(".youtube.com"))
    return youtube(
      url.pathname.startsWith("/embed/")
        ? url.pathname.slice(7)
        : (url.searchParams.get("v") ?? ""),
    );
  const vimeo = /^\/(?:video\/)?(\d{4,12})$/.exec(url.pathname);
  return host.endsWith("vimeo.com") && vimeo
    ? {
        company: "Vimeo",
        id: vimeo[1]!,
        player: `https://player.vimeo.com/video/${vimeo[1]}`,
        watch: `https://vimeo.com/${vimeo[1]}`,
      }
    : null;
}

const formatBytes = (size: number): string =>
  size >= 1_000_000
    ? `${(size / 1_000_000).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1000))} KB`;

// ---- blocks ----

interface Context {
  depth: number;
  skipped: Set<string>;
  /** The layout editor asks for each block's id on its first element, so a click in the preview can find the block. */
  ids: boolean;
}

const alignStyle = (block: Block): string => {
  const align = props(block)["align"];
  return align === "center" || align === "end" ? ` style="text-align:${align}"` : "";
};

function tableHtml(block: Block): string {
  const content = block.content as { rows?: { cells?: unknown[] }[] } | null;
  const rows = Array.isArray(content?.rows) ? content.rows : [];
  const header = props(block)["headerRow"] === true;
  const row = (r: { cells?: unknown[] }, cell: "td" | "th") =>
    `<tr>${(Array.isArray(r.cells) ? r.cells : []).map((c) => `<${cell}${cell === "th" ? ' scope="col"' : ""}>${inline(c)}</${cell}>`).join("")}</tr>`;
  const head = header && rows[0] ? `<thead>${row(rows[0], "th")}</thead>` : "";
  const body = rows.slice(header ? 1 : 0).map((r) => row(r, "td"));
  return `<table>${head}<tbody>${body.join("")}</tbody></table>`;
}

function listHtml(items: Block[], ctx: Context): string {
  const type = items[0]!.type;
  const tag = type === "numberedList" ? "ol" : "ul";
  const li = items.map((item) => {
    const box =
      type === "taskList"
        ? `<input type="checkbox" disabled${props(item)["checked"] === true ? " checked" : ""}> `
        : "";
    return `<li>${box}${inline(item.content)}${blocksHtml(item.children, ctx)}</li>`;
  });
  return `<${tag}${type === "taskList" ? ' class="task-list"' : ""}>${li.join("")}</${tag}>`;
}

function blockHtml(block: Block, ctx: Context): string {
  const p = props(block);
  const children = blocksHtml(block.children, ctx);
  switch (block.type) {
    case "paragraph":
      return `<p${alignStyle(block)}>${inline(block.content)}</p>${children}`;
    case "heading": {
      const level = Math.min(Math.max(Math.trunc(Number(p["level"])) || 2, 1), 6);
      return `<h${level}${alignStyle(block)}>${inline(block.content)}</h${level}>${children}`;
    }
    case "quote":
      return `<blockquote${alignStyle(block)}><p>${inline(block.content)}</p>${children}</blockquote>`;
    case "callout": {
      const variant = CALLOUTS.has(str(p["variant"])) ? str(p["variant"]) : "info";
      return `<aside class="callout callout-${variant}"><p>${inline(block.content)}</p>${children}</aside>`;
    }
    case "toggle":
      return `<details><summary>${inline(block.content)}</summary>${children}</details>`;
    case "codeBlock": {
      const language = str(p["language"]).replace(/[^\w#+.-]/g, "") || "plaintext";
      return `<pre><code class="language-${language}">${escapeHtml(inlineText(block.content))}</code></pre>`;
    }
    case "divider":
      return "<hr>";
    case "image": {
      const src = str(p["src"]).trim();
      if (!isSafeUrl(src)) return "";
      // A picture marked as decoration has an empty description, so a screen reader skips it.
      const alt = p["decorative"] === true ? "" : str(p["alt"]);
      let img = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy">`;
      // A shape cuts the picture to 4:5, 1:1 or 16:9; the focus point is the part kept in view (step 335).
      const shape = pictureShape(p["shape"]);
      const focus = readFocus(p["focus"]);
      const cls = [shape ? `pic pic-${shape}` : "", focus ? focusClass(focus) : ""]
        .filter(Boolean)
        .join(" ");
      const href = str(p["href"]).trim();
      if (href && isSafeUrl(href)) img = `<a href="${escapeHtml(href)}">${img}</a>`;
      const caption = str(p["caption"]);
      const open = cls ? `<figure class="${cls}">` : "<figure>";
      return caption
        ? `${open}${img}<figcaption>${escapeHtml(caption)}</figcaption></figure>`
        : `${open}${img}</figure>`;
    }
    case "video": {
      const video = videoOf(str(p["src"]));
      if (!video) return "";
      const title = str(p["caption"]) || "Video";
      // Nothing is asked of the company before a click (spec 06, 14.3, D126): a picture stored on this site (when the
      // server could fetch one) and a link that works without script; the page script swaps in the player on a click.
      // The owner may choose to load the player at once (`loadNow`); that needs the visitor's consent first (spec 18,
      // section 2), so the page only marks the video and the consent notice's script loads it once the visitor accepts
      // "videos and maps". Without script or consent it stays a click-to-load video.
      const consent = p["loadNow"] === true ? ' data-consent="media"' : "";
      const cover = str(p["cover"]);
      const picture =
        /^\/uploads\/[\w./-]{1,200}$/.test(cover) && !cover.includes("..")
          ? `<img src="${escapeHtml(cover)}" alt="" loading="lazy">`
          : "";
      return `<div class="video-load" data-player="${escapeHtml(video.player)}" data-title="${escapeHtml(title)}"${consent}><a class="video-open" href="${escapeHtml(video.watch)}" rel="noopener noreferrer">${picture}<span class="video-title">${escapeHtml(title)}</span><span class="video-note">Play the video. It loads from ${video.company}.</span></a></div>`;
    }
    case "embed": {
      const url = str(p["url"]).trim();
      return isSafeUrl(url)
        ? `<p><a href="${escapeHtml(url)}" rel="noopener noreferrer">${escapeHtml(url)}</a></p>`
        : "";
    }
    case "file": {
      const url = str(p["url"]).trim();
      const name = str(p["name"]) || url;
      if (!name) return "";
      const size =
        Number(p["size"]) > 0
          ? ` <span class="file-size">${formatBytes(Number(p["size"]))}</span>`
          : "";
      return isSafeUrl(url)
        ? `<p><a href="${escapeHtml(url)}" download rel="noopener noreferrer">${escapeHtml(name)}</a>${size}</p>`
        : `<p>${escapeHtml(name)}${size}</p>`;
    }
    case "bookmark": {
      const url = str(p["url"]).trim();
      const title = str(p["title"]) || url;
      const description = str(p["description"]);
      const text = description ? `<p>${escapeHtml(description)}</p>` : "";
      if (!title) return "";
      return isSafeUrl(url)
        ? `<p><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(title)}</a></p>${text}`
        : `<p>${escapeHtml(title)}</p>${text}`;
    }
    case "table":
      return tableHtml(block);
    case "columns":
      // A column of the layout editor draws itself; a block placed straight inside (a page of the writing editor) is wrapped.
      return `<div class="columns">${block.children.map((child) => (child.type === "column" ? blocksHtml([child], ctx) : `<div class="column">${blocksHtml([child], ctx)}</div>`)).join("")}</div>`;
    case "column":
      return `<div class="column">${children}</div>`;
    case "section": {
      const width = p["width"] === "full" ? "full" : "boxed";
      // A background picture from the site's own uploads (never another host), drawn behind the content; a band with
      // a tone ("dark" or "soft") lets the theme colour it when there is no picture (step 329).
      const picture = sectionPicture(p["picture"]);
      const tone = p["tone"] === "dark" || p["tone"] === "soft" ? ` section-${p["tone"]}` : "";
      const back = picture
        ? `<img class="section-bg" src="${escapeHtml(picture)}" alt="" loading="lazy">`
        : "";
      return `<section${anchorAttribute(p)} class="section section-${width}${picture ? " section-has-picture" : ""}${tone}">${back}${children}</section>`;
    }
    case "container":
      return `<div${anchorAttribute(p)} class="container">${children}</div>`;
    case "spacer": {
      const size = SPACER_SIZES.has(str(p["size"])) ? str(p["size"]) : "md";
      return `<div class="spacer spacer-${size}" aria-hidden="true"></div>`;
    }
    case "button": {
      const text = str(p["text"]).trim();
      if (!text) return "";
      const variant = BUTTON_STYLES.has(str(p["variant"])) ? str(p["variant"]) : "solid";
      const href = str(p["href"]).trim();
      const label = escapeHtml(text);
      return isSafeUrl(href)
        ? `<a class="button button-${variant}" href="${escapeHtml(href)}" rel="noopener noreferrer">${label}</a>`
        : `<span class="button button-${variant}">${label}</span>`;
    }
    case "buttonGroup":
      return `<div class="button-group">${children}</div>`;
    case "gallery": {
      const items = (Array.isArray(p["images"]) ? p["images"] : []).flatMap((raw: unknown) => {
        const item = (raw ?? {}) as Record<string, unknown>;
        const src = str(item["src"]).trim();
        if (!isSafeUrl(src)) return [];
        const caption = str(item["caption"]);
        const img = `<img src="${escapeHtml(src)}" alt="${escapeHtml(str(item["alt"]))}" loading="lazy">`;
        return [
          `<li><figure>${img}${caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : ""}</figure></li>`,
        ];
      });
      if (items.length === 0) return "";
      const columns = Math.min(Math.max(Math.trunc(Number(p["columns"])) || 3, 1), 6);
      return `<ul class="gallery gallery-${columns}">${items.join("")}</ul>`;
    }
    case "audio": {
      const src = str(p["src"]).trim();
      if (!isSafeUrl(src)) return "";
      const title = str(p["title"]);
      const link = `<a href="${escapeHtml(src)}" rel="noopener noreferrer">${escapeHtml(title || "Play the audio")}</a>`;
      return `<figure class="audio">${title ? `<figcaption>${escapeHtml(title)}</figcaption>` : ""}<audio controls preload="none" src="${escapeHtml(src)}">${link}</audio></figure>`;
    }
    case "icon": {
      const path = ICONS[str(p["name"])];
      if (!path) return "";
      const size = Math.min(Math.max(Math.trunc(Number(p["size"])) || 24, 8), 128);
      const label = str(p["label"]);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
      const href = str(p["href"]).trim();
      if (isSafeUrl(href))
        return `<a class="icon" href="${escapeHtml(href)}" rel="noopener noreferrer"${label ? ` aria-label="${escapeHtml(label)}"` : ""}>${svg}</a>`;
      return label
        ? `<span class="icon" role="img" aria-label="${escapeHtml(label)}">${svg}</span>`
        : `<span class="icon">${svg}</span>`;
    }
    case "socialLinks": {
      const items = (Array.isArray(p["items"]) ? p["items"] : []).flatMap((raw: unknown) => {
        const item = (raw ?? {}) as Record<string, unknown>;
        const href = str(item["href"]).trim();
        const name = SOCIAL[str(item["network"]).toLowerCase()] ?? (str(item["network"]) || "Link");
        return isSafeUrl(href)
          ? [
              `<li><a href="${escapeHtml(href)}" rel="noopener noreferrer me">${escapeHtml(name)}</a></li>`,
            ]
          : [];
      });
      return items.length > 0 ? `<ul class="social-links">${items.join("")}</ul>` : "";
    }
    case "form":
      return formHtml(block);
    case "openingHours":
      return hoursHtml(block);
    case "map": {
      // Nothing is sent to a map company until the visitor follows the link (spec 06, 14.3).
      const query = str(p["query"]).trim().slice(0, 200);
      if (!query) return "";
      const google = p["provider"] === "google";
      const href = google
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
        : `https://www.openstreetmap.org/search?query=${encodeURIComponent(query)}`;
      // A picture kept on this site, when the server could fetch one; the page still asks no map company for anything.
      const cover = str(p["cover"]);
      const picture =
        !google && /^\/uploads\/[\w./-]{1,200}$/.test(cover) && !cover.includes("..")
          ? `<img src="${escapeHtml(cover)}" alt="" loading="lazy"><small>&copy; OpenStreetMap contributors</small>`
          : "";
      // A map drawn on the page (step 335) loads like a video: after a click, or at once once the visitor accepted
      // "videos and maps". OpenStreetMap needs the place found when the page was saved; without it the link stays.
      const embed = p["show"] === "page" ? mapEmbed(query, google, readPlace(p["place"])) : "";
      if (embed) {
        const consent = p["loadNow"] === true ? ' data-consent="media"' : "";
        return `<div class="video-load map-load" data-player="${escapeHtml(embed)}" data-title="${escapeHtml(`Map: ${query}`)}"${consent}><a class="video-open" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${picture}<span class="video-title">${escapeHtml(query)}</span><span class="video-note">Show the map. It loads from ${google ? "Google Maps" : "OpenStreetMap"}.</span></a></div>`;
      }
      return `<p class="map"><a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${picture}Show the map: ${escapeHtml(query)}</a> <small>Opens ${google ? "Google Maps" : "OpenStreetMap"}.</small></p>`;
    }
    case "accordion": {
      // One open at a time: the browser's own grouping of details by name.
      const name = p["single"] === true ? ` name="a-${escapeHtml(block.id)}"` : "";
      return `<div class="accordion">${children.replace(/<details>/g, `<details${name}>`)}</div>`;
    }
    case "tabs":
      // Without script the tabs show one under another; each has its own heading.
      return `<div class="tabs">${children}</div>`;
    case "tab": {
      const title = str(p["title"]).trim() || "Tab";
      return `<section class="tab"><h3>${escapeHtml(title)}</h3>${children}</section>`;
    }
    case "grid":
      return `<div${anchorAttribute(p)} class="grid grid-${gridColumns(p["columns"])}">${children}</div>`;
    case "beforeAfter": {
      const before = str(p["beforeSrc"]).trim();
      const after = str(p["afterSrc"]).trim();
      if (!isSafeUrl(before) || !isSafeUrl(after)) return "";
      const side = (which: string, src: string, alt: string, label: string) =>
        `<div class="ba-side ba-${which}"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy"><span class="ba-label">${escapeHtml(label)}</span></div>`;
      // Without script the two pictures stand side by side; the page script lays them over each other with a handle.
      return `<figure class="before-after"><div class="ba-pair">${side("before", before, str(p["beforeAlt"]), str(p["beforeLabel"]) || "Before")}${side("after", after, str(p["afterAlt"]), str(p["afterLabel"]) || "After")}</div></figure>`;
    }
    case "team": {
      const people = readTeam(p["items"]);
      if (people.length === 0) return "";
      return `<ul class="team">${people
        .map(
          (m) =>
            `<li>${m.photo ? `<img src="${escapeHtml(m.photo)}" alt="" loading="lazy">` : ""}<p class="team-name">${escapeHtml(m.name)}</p>${m.role ? `<p class="team-role">${escapeHtml(m.role)}</p>` : ""}</li>`,
        )
        .join("")}</ul>`;
    }
    case "reviews": {
      const reviews = readReviews(p["items"]);
      if (reviews.length === 0) return "";
      return `<ul class="reviews">${reviews
        .map((r) => {
          const stars = r.stars
            ? `<p class="review-stars" role="img" aria-label="${r.stars} out of 5 stars">${"★".repeat(r.stars)}${"☆".repeat(5 - r.stars)}</p>`
            : "";
          const who = [
            r.name ? `<span class="review-name">${escapeHtml(r.name)}</span>` : "",
            r.detail ? `<span class="review-detail">${escapeHtml(r.detail)}</span>` : "",
          ].join("");
          return `<li><figure class="review">${stars}<blockquote><p>${escapeHtml(r.quote)}</p></blockquote>${who ? `<figcaption>${who}</figcaption>` : ""}</figure></li>`;
        })
        .join("")}</ul>`;
    }
    case "priceList": {
      const items = readPrices(p["items"]);
      if (items.length === 0) return "";
      return `<ul class="price-list">${items
        .map(
          (i) =>
            `<li><div class="price-line"><span class="price-name">${escapeHtml(i.name)}</span><span class="price-dots" aria-hidden="true"></span><span class="price-value">${escapeHtml(i.price)}</span></div>${i.description ? `<p class="price-desc">${escapeHtml(i.description)}</p>` : ""}</li>`,
        )
        .join("")}</ul>`;
    }
    case "counter": {
      const counter = readCounter(p);
      if (!counter) return "";
      // The page shows the end number; the page script counts up to it once it is seen.
      const number = counter.to.toFixed(counter.decimals);
      return `<div class="counter"><span class="counter-value">${escapeHtml(counter.prefix)}<span class="counter-number" data-count="${number}">${number}</span>${escapeHtml(counter.suffix)}</span>${counter.label ? `<span class="counter-label">${escapeHtml(counter.label)}</span>` : ""}</div>`;
    }
    case "slider": {
      // A card slider shows two to four slides at once (step 335).
      const inView = slidesInView(p["perView"]);
      const cards = inView > 1 ? ` slider-cards slider-${inView}` : "";
      return `<div class="slider${cards}" role="region" aria-roledescription="carousel" aria-label="${escapeHtml(str(p["label"]) || "Slides")}" tabindex="0">${children}</div>`;
    }
    case "slide":
      return `<div class="slide" role="group" aria-roledescription="slide">${children}</div>`;
    default:
      // A plugin's block is `<plugin-id>-<block>`: it leaves a marker, and the site draws the block when the page is shown
      // (the plugin may have changed or been switched off since the page was saved). Any other unknown type is skipped.
      if (PLUGIN_BLOCK_TYPE.test(block.type))
        return `<div data-oks-plugin-block="${escapeHtml(block.type)}" data-oks-block-id="${escapeHtml(block.id)}"></div>`;
      ctx.skipped.add(block.type);
      return "";
  }
}

/** The address of a map drawn on the page: Google from the words, OpenStreetMap around the place found at save. */
export function mapEmbed(
  query: string,
  google: boolean,
  place: { lat: number; lon: number } | null,
): string {
  if (google) return `https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`;
  if (!place) return "";
  const d = 0.006;
  const f = (n: number) => n.toFixed(6);
  return `https://www.openstreetmap.org/export/embed.html?bbox=${f(place.lon - d)},${f(place.lat - d)},${f(place.lon + d)},${f(place.lat + d)}&layer=mapnik&marker=${f(place.lat)},${f(place.lon)}`;
}

/** What the builder's canvas shows for a block that has nothing to draw yet, so it can still be chosen (step 335). */
const EMPTY_NOTE: Record<string, string> = {
  image: "Picture: choose one in the panel",
  gallery: "Gallery: add pictures in the panel",
  beforeAfter: "Before and after: choose two pictures in the panel",
  team: "Team: add people in the panel",
  reviews: "Reviews: add reviews in the panel",
  priceList: "Price list: add lines in the panel",
  counter: "Counter: type a number in the panel",
  map: "Map: type an address in the panel",
  video: "Video: paste a link in the panel",
  audio: "Audio: choose a file in the panel",
};

/** The type of a block a plugin adds: the plugin's id, a hyphen and the block's name. */
const PLUGIN_BLOCK_TYPE = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;

// ---- the style of a block: a class from the generated page CSS, never an inline style (spec 06, 4.3) ----

const ALL_SIZES = BREAKPOINTS.map((b) => b.name);

/** The checked style of a block. Every screen size is accepted here; the site's own list decides which are drawn. */
const blockStyle = (block: Block): Style => checkStyle(props(block)["style"], ALL_SIZES).style;

/** Puts the block's id on the first element of a written block (only for the editor's preview). */
function withId(html: string, id: string | null): string {
  if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return html;
  const open = /^<([a-z][a-z0-9]*)/.exec(html);
  return open ? `<${open[1]} data-oks-id="${id}"${html.slice(open[0].length)}` : html;
}

/** Puts the style class on the first element of a written block. */
function withStyleClass(html: string, style: Style, saved: unknown): string {
  const cls = [
    typeof saved === "string" && SAVED_STYLE_ID.test(saved) ? savedStyleClass(saved) : null,
    styleClass(style),
  ]
    .filter(Boolean)
    .join(" ");
  if (!cls) return html;
  const open = /^<([a-z][a-z0-9]*)([^>]*)>/.exec(html);
  if (!open) return html;
  const attributes = open[2]!;
  const next = / class="/.test(attributes)
    ? attributes.replace(/ class="/, ` class="${cls} `)
    : `${attributes} class="${cls}"`;
  return `<${open[1]}${next}>${html.slice(open[0].length)}`;
}

/** Gives a block's first tag the attributes of its motion (step 334). */
function withMotion(html: string, raw: unknown): string {
  const attributes = motionAttributes(checkMotion(raw));
  if (!attributes) return html;
  const open = /^<([a-z][a-z0-9]*)([^>]*)>/.exec(html);
  if (!open) return html;
  return `<${open[1]}${open[2]}${attributes}>${html.slice(open[0].length)}`;
}

/** The CSS for the styles of a page's blocks: one class for each distinct style. `enabled` is the site's screen sizes. */
export function pageCss(blocks: Block[], enabled?: readonly string[]): string {
  const styles: Style[] = [];
  const types = new Set<string>();
  const focuses = new Set<string>();
  const walk = (list: Block[] | undefined, depth: number): void => {
    if (!Array.isArray(list) || depth > MAX_DEPTH) return;
    for (const block of list) {
      if (block === null || typeof block !== "object") continue;
      types.add(block.type);
      if (checkMotion(props(block)["motion"])) types.add("motion");
      if (block.type === "image") {
        const focus = readFocus(props(block)["focus"]);
        if (focus) focuses.add(`${focus.x}-${focus.y}`);
      }
      // A plugin's block may draw a form when the page is shown, so the form's rules come with it.
      if (PLUGIN_BLOCK_TYPE.test(block.type)) types.add("form");
      styles.push(blockStyle(block));
      walk(block.children, depth + 1);
    }
  };
  walk(blocks, 0);
  // The base rules of the layout blocks come first, so a block's own style can change them.
  const focusCss = [...focuses]
    .sort()
    .map((k) => {
      const [x, y] = k.split("-");
      return `.pic-f-${x}-${y} img{object-position:${x}% ${y}%}`;
    })
    .join("");
  return [layoutCss(types), focusCss, generateCss(styles, enabled)].filter(Boolean).join("\n");
}

function blocksHtml(blocks: Block[] | undefined, parent: Context): string {
  if (!Array.isArray(blocks) || parent.depth >= MAX_DEPTH) return "";
  const ctx = { ...parent, depth: parent.depth + 1 };
  let out = "";
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i]!;
    if (block === null || typeof block !== "object") continue;
    if (LIST_TYPES.has(block.type)) {
      // Neighbouring items of one kind are one list.
      const items = [block];
      while (i + 1 < blocks.length && blocks[i + 1]?.type === block.type) items.push(blocks[++i]!);
      out += listHtml(items, ctx);
    } else
      out += withId(
        withMotion(
          withStyleClass(
            blockHtml(
              { ...block, children: Array.isArray(block.children) ? block.children : [] },
              ctx,
            ) ||
              (ctx.ids && EMPTY_NOTE[block.type]
                ? `<div data-oks-empty="">${EMPTY_NOTE[block.type]}</div>`
                : ""),
            blockStyle(block),
            props(block)["savedStyle"],
          ),
          props(block)["motion"],
        ),
        ctx.ids ? block.id : null,
      );
  }
  return out;
}

// ---- plain text ----

function blockText(block: Block, depth: number, lines: string[]): void {
  if (depth > MAX_DEPTH || block === null || typeof block !== "object") return;
  const p = props(block);
  const push = (text: string) => {
    const t = text.replace(/\s+/g, " ").trim();
    if (t) lines.push(t);
  };
  switch (block.type) {
    case "image":
      push((p["decorative"] === true ? "" : str(p["alt"])) + " " + str(p["caption"]));
      break;
    case "embed":
    case "video":
      push(str(p["url"]) || str(p["caption"]));
      break;
    case "file":
      push(str(p["name"]));
      break;
    case "bookmark":
      push(str(p["title"]));
      push(str(p["description"]));
      break;
    case "table": {
      const rows = (block.content as { rows?: { cells?: unknown[] }[] } | null)?.rows;
      for (const row of Array.isArray(rows) ? rows : [])
        push((Array.isArray(row.cells) ? row.cells : []).map(inlineText).join(" "));
      break;
    }
    case "divider":
    case "spacer":
      break;
    case "button":
      push(str(p["text"]));
      break;
    case "gallery":
      for (const item of Array.isArray(p["images"]) ? p["images"] : [])
        push(
          `${str((item as Record<string, unknown>)?.["alt"])} ${str((item as Record<string, unknown>)?.["caption"])}`,
        );
      break;
    case "audio":
      push(str(p["title"]));
      break;
    case "icon":
      push(str(p["label"]));
      break;
    case "map":
      push(str(p["query"]));
      break;
    case "tab":
      push(str(p["title"]));
      break;
    case "beforeAfter":
      push(`${str(p["beforeAlt"])} ${str(p["afterAlt"])}`);
      break;
    case "team":
      for (const m of readTeam(p["items"])) push(`${m.name} ${m.role}`);
      break;
    case "reviews":
      for (const r of readReviews(p["items"])) push(`${r.quote} ${r.name} ${r.detail}`);
      break;
    case "priceList":
      for (const i of readPrices(p["items"])) push(`${i.name} ${i.price} ${i.description}`);
      break;
    case "counter": {
      const counter = readCounter(p);
      if (counter) push(`${counter.prefix}${counter.to}${counter.suffix} ${counter.label}`);
      break;
    }
    case "socialLinks":
      break;
    case "openingHours": {
      const hours = readHours(props(block));
      if (hours) push(hours.title || "Opening hours");
      break;
    }
    default:
      push(inlineText(block.content));
  }
  for (const child of Array.isArray(block.children) ? block.children : [])
    blockText(child, depth + 1, lines);
}

/** The HTML and the plain text of a checked block list. Blocks the writer does not draw are listed in `skipped`. */
export function writeBlocks(blocks: Block[], options: { ids?: boolean } = {}): Written {
  const ctx: Context = { depth: 0, skipped: new Set(), ids: options.ids === true };
  const html = blocksHtml(blocks, ctx);
  const lines: string[] = [];
  for (const block of Array.isArray(blocks) ? blocks : []) blockText(block, 0, lines);
  return { html, plainText: lines.join("\n"), skipped: [...ctx.skipped].sort() };
}
