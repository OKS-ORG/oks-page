// More blocks a theme's layout may use (step 342): the footer's pieces, which show what the owner wrote in Settings
// (the tagline in General, the hours, address and social pages in the Business details), and the blog's lists of
// categories and tags. Each piece with nothing to show draws nothing, heading and all, so an empty column never shows
// a title over nothing. Used by the server and the export build alike.
import type { BusinessHours, BusinessInfo } from "@oks-page/core";
import type { TermList } from "./data/types";

/**
 * A day as people read it ("17 December 2026"), in the site's language; the day is the one stored (UTC). Plain English
 * puts the day first, as most English-speaking countries do; a site set to "en-US" gets "December 17, 2026".
 */
export function readableDay(ms: number, lang = "en"): string {
  const options = { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" } as const;
  try {
    return new Intl.DateTimeFormat(!lang || lang === "en" ? "en-GB" : lang, options).format(ms);
  } catch {
    return new Intl.DateTimeFormat("en", options).format(ms);
  }
}

/** The machine-readable day of a `<time>` (2026-12-17). */
export const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const title = (value: unknown, fallback: string): string =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, 80) : fallback;

/** The site's tagline (Settings › General). */
export function SiteTagline({ tagline }: { tagline: string }) {
  return tagline ? <p className="oks-site-tagline">{tagline}</p> : null;
}

const NETWORKS: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)(facebook|fb)\.com$/, "Facebook"],
  [/(^|\.)(wa\.me|whatsapp\.com)$/, "WhatsApp"],
  [/(^|\.)(x|twitter)\.com$/, "X"],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "YouTube"],
  [/(^|\.)linkedin\.com$/, "LinkedIn"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)pinterest\.[a-z.]+$/, "Pinterest"],
  [/(^|\.)github\.com$/, "GitHub"],
];

function networkOf(href: string): string {
  try {
    const host = new URL(href).hostname.toLowerCase();
    return NETWORKS.find(([test]) => test.test(host))?.[1] ?? host.replace(/^www\./, "");
  } catch {
    return "Link";
  }
}

const ICON = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
} as const;

function NetworkIcon({ name }: { name: string }) {
  switch (name) {
    case "Instagram":
      return (
        <svg {...ICON}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
        </svg>
      );
    case "Facebook":
      return (
        <svg {...ICON}>
          <path d="M15 3h-2a4 4 0 0 0-4 4v3H7v4h2v7h4v-7h3l1-4h-4V7a1 1 0 0 1 1-1h2z" />
        </svg>
      );
    case "WhatsApp":
      return (
        <svg {...ICON}>
          <path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z" />
        </svg>
      );
    case "X":
      return (
        <svg {...ICON}>
          <path d="M4 4l16 16M20 4L4 20" />
        </svg>
      );
    case "YouTube":
      return (
        <svg {...ICON}>
          <rect x="2.5" y="5" width="19" height="14" rx="4" />
          <path d="M10 9l5 3-5 3z" />
        </svg>
      );
    case "LinkedIn":
      return (
        <svg {...ICON}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M8 10v7M8 7v.01M12 17v-4a2 2 0 0 1 4 0v4M12 10v7" />
        </svg>
      );
    default:
      return (
        <svg {...ICON}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </svg>
      );
  }
}

/** The business's pages elsewhere (Business details › Social pages), as small icons. */
export function SocialLinks({
  business,
  props,
}: {
  business: BusinessInfo | null | undefined;
  props: Record<string, unknown>;
}) {
  const links = business?.social ?? [];
  if (links.length === 0) return null;
  const label = title(props["label"], "");
  return (
    <div className="oks-social-links">
      {label ? <span>{label}</span> : null}
      {links.map((href) => {
        const name = networkOf(href);
        return (
          <a key={href} href={href} aria-label={name} rel="me noopener" target="_blank">
            <NetworkIcon name={name} />
          </a>
        );
      })}
    </div>
  );
}

const time = (t: string): string => (t.startsWith("0") ? t.slice(1) : t);
const spans = (times: [string, string][]): string =>
  times.map(([from, to]) => `${time(from)} – ${time(to)}`).join(", ");

function dayName(day: number, lang: string): string {
  // 5 January 2026 was a Monday; the business's days count from Monday (0).
  const at = Date.UTC(2026, 0, 5 + day);
  try {
    return new Intl.DateTimeFormat(lang || "en", { weekday: "long", timeZone: "UTC" }).format(at);
  } catch {
    return new Intl.DateTimeFormat("en", { weekday: "long", timeZone: "UTC" }).format(at);
  }
}

/** Days next to each other with the same times share one line ("Tuesday – Thursday"). */
export function weekRows(
  week: BusinessHours[],
  lang = "en",
): { days: string; times: string; closed: boolean }[] {
  const byDay = new Map(week.map((d) => [d.day, spans(d.times)]));
  const rows: { from: number; to: number; times: string }[] = [];
  for (let day = 0; day < 7; day++) {
    const times = byDay.get(day) ?? "";
    const last = rows[rows.length - 1];
    if (last && last.times === times && last.to === day - 1) last.to = day;
    else rows.push({ from: day, to: day, times });
  }
  return rows.map((r) => ({
    days:
      r.from === r.to ? dayName(r.from, lang) : `${dayName(r.from, lang)} – ${dayName(r.to, lang)}`,
    times: r.times,
    closed: r.times === "",
  }));
}

/** The opening hours (Business details), one line a day or a run of days with the same times. */
export function BusinessHoursList({
  business,
  props,
  lang,
}: {
  business: BusinessInfo | null | undefined;
  props: Record<string, unknown>;
  lang: string;
}) {
  if (!business || business.week.length === 0) return null;
  return (
    <div className="oks-business-hours">
      <h2 className="oks-block-title">{title(props["title"], "Opening hours")}</h2>
      <ul>
        {weekRows(business.week, lang).map((row) => (
          <li key={row.days}>
            <span>{row.days}</span> <b>{row.closed ? "Closed" : row.times}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The address, phone and email (Business details), with a link to find the place on a map. */
export function BusinessContact({
  business,
  props,
}: {
  business: BusinessInfo | null | undefined;
  props: Record<string, unknown>;
}) {
  if (!business) return null;
  const town = [business.postal, business.city].filter(Boolean).join(" ");
  const lines = [business.street, town].filter(Boolean);
  if (lines.length === 0 && !business.phone && !business.email) return null;
  const where = [business.name, business.street, town].filter(Boolean).join(", ");
  return (
    <div className="oks-business-contact">
      <h2 className="oks-block-title">{title(props["title"], "Visit us")}</h2>
      <p>
        {lines.map((line) => (
          <span key={line} className="oks-line">
            {line}
          </span>
        ))}
        {business.phone ? (
          <span className="oks-line">
            {"Phone: "}
            <a href={`tel:${business.phone.replace(/[^\d+]/g, "")}`}>{business.phone}</a>
          </span>
        ) : null}
        {business.email ? (
          <span className="oks-line">
            <a href={`mailto:${business.email}`}>{business.email}</a>
          </span>
        ) : null}
        {lines.length > 0 ? (
          <span className="oks-line">
            <a
              href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(where)}`}
              rel="noopener"
              target="_blank"
            >
              Get directions
            </a>
          </span>
        ) : null}
      </p>
    </div>
  );
}

/** "© 2026 Rosa's Bakery": the year and the site's name. */
export function Copyright({ siteName, year }: { siteName: string; year?: number | undefined }) {
  return <p className="oks-copyright">{year ? `© ${year} ${siteName}` : `© ${siteName}`}</p>;
}

/** The words "Made with …" and the product's name (brand.json, given to the site at build); the owner may take it out. */
export function SiteCredit() {
  const product = process.env["OKS_PRODUCT"]?.trim();
  return product ? <p className="oks-site-credit">{`Made with ${product}`}</p> : null;
}

/** The categories or tags that hold published posts, each with how many; categories may start with "All posts". */
export function TermLinks({
  list,
  kind,
  props,
}: {
  list: TermList;
  kind: "category" | "tag";
  props: Record<string, unknown>;
}) {
  if (list.terms.length === 0) return null;
  const heading = title(props["title"], kind === "category" ? "Categories" : "Tags");
  if (kind === "tag")
    return (
      <div className="oks-term-list oks-tag-list">
        <h2 className="oks-block-title">{heading}</h2>
        <p>
          {list.terms.map((t) => (
            <a key={t.slug} href={`/tag/${t.slug}`}>
              {t.name}
            </a>
          ))}
        </p>
      </div>
    );
  return (
    <div className="oks-term-list oks-category-list">
      <h2 className="oks-block-title">{heading}</h2>
      <ul>
        {props["allPosts"] === true && list.postsHref ? (
          <li>
            <a href={list.postsHref}>All posts</a> <span>{list.total}</span>
          </li>
        ) : null}
        {list.terms.map((t) => (
          <li key={t.slug}>
            <a href={`/category/${t.slug}`}>{t.name}</a> <span>{t.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
