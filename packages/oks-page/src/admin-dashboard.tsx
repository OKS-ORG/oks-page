"use client";
// The dashboard, as the approved board draws it (dashboard-simple.html, 9 December 2026): a greeting with the main button,
// what is left of setting the site up, four quick actions, four numbers, visitors and where they come from, the most visited
// pages beside the comments that wait, the drafts to go on with beside what happened lately, the website and its health,
// and the latest posts. Each card shows only to the people it is for, and says something helpful when it has nothing.
import { Button, Card, CardBody, Chart, Chip, Progress, Table } from "oks-ui";
import { PersonDot } from "./person-face";
import { useState, type ReactNode } from "react";
import { AdminFrame } from "./admin-frame";
import { adminReload } from "./admin-navigation";
import { navHas, type NavItem } from "./admin-nav";
import { announce, notify } from "./admin-notes";
import { request } from "./admin-request";
import type { DashboardData } from "./dashboard-data";
import type { PostRow } from "./dashboard-cards";
import { ago, greeting } from "./dashboard-words";
import { formatWhen, useInBrowser } from "./time-format";
import type { DashboardSpan } from "@oks-page/core/dashboard-layout";
import {
  AddCardPanel,
  DashboardGrid,
  useDashboardLayout,
  type DashboardItem,
} from "./dashboard-grid";

export interface AdminDashboardProps {
  user: { name: string; email: string };
  nav: NavItem[];
  data: DashboardData;
}

/** Line icons of the board (24 px grid, drawn with the text colour). */
const PATHS = {
  pen: "M4 20h4L19 9l-4-4L4 16z M14 6l4 4",
  page: "M6 3h8l4 4v14H6z M14 3v4h4 M9 13h6 M12 10v6",
  upload: "M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4 4 0 0 1-1 9 M12 12v8 M9 15l3-3 3 3",
  palette:
    "M12 3a9 9 0 1 0 0 18c1 0 1.5-.7 1.5-1.5 0-.5-.2-.8-.4-1.1-.3-.3-.4-.6-.4-1 0-.8.7-1.4 1.5-1.4H16a5 5 0 0 0 5-5c0-4.4-4-8-9-8z M7.5 11h.01 M10 7.5h.01 M14.5 7.5h.01",
  chart: "M4 19V5 M4 19h16 M8 15l3-4 3 2 5-6",
  route:
    "M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M8 17h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7",
  trend: "M3 17l6-6 4 4 8-8 M15 7h6v6",
  bubble: "M4 12a8 8 0 1 1 3.3 6.5L4 20l1-3.6A8 8 0 0 1 4 12z",
  doc: "M6 3h12v18H6z M9 8h6 M9 12h6 M9 16h4",
  history: "M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l3 2",
  globe:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3 12h18 M12 3a14 14 0 0 1 0 18 M12 3a14 14 0 0 0 0 18",
  pulse: "M4 4h16v12H4z M8 20h8 M12 16v4 M7 11h2l1.5-3 2 6 1.5-3h3",
  check: "M5 12l5 5 9-10",
  reply: "M9 14l-5-5 5-5 M4 9h10a6 6 0 0 1 6 6v3",
  more: "M5 12h.01 M12 12h.01 M19 12h.01",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 11v5 M12 8h.01",
  arrow: "M9 6l6 6-6 6",
  plus: "M12 5v14 M5 12h14",
  external: "M14 4h6v6 M20 4l-9 9 M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  photo: "M4 5h16v14H4z M4 15l4-4 4 4 3-3 5 5 M15 9h.01",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0",
  database:
    "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  warn: "M12 3l10 18H2z M12 10v5 M12 18h.01",
  restore: "M4 12a8 8 0 1 0 2.3-5.7 M4 4v4h4 M12 8v4l3 2",
  grid: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
  done: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M8 12l3 3 5-6",
} as const;
type IconName = keyof typeof PATHS;

function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ?? "oks-d-icon"}
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** One card: a soft icon tile, a title with a line under it, a link or control at the end, then its body. */
function DCard({
  id,
  icon,
  title,
  sub,
  aside,
  className,
  children,
}: {
  id: string;
  icon: IconName;
  title: string;
  sub?: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card
      as="section"
      className={`oks-d-card${className ? ` ${className}` : ""}`}
      aria-labelledby={id}
    >
      <CardBody className="oks-d-card-body">
        <header className="oks-d-head">
          <span className="oks-d-tile">
            <Icon name={icon} />
          </span>
          <span className="oks-d-heading">
            <h2 id={id}>{title}</h2>
            {sub ? <small>{sub}</small> : null}
          </span>
          {aside ? <span className="oks-d-aside">{aside}</span> : null}
        </header>
        {children}
      </CardBody>
    </Card>
  );
}

/** "+12.4%" in green or "-0.8%" in red, against the 30 days before; nothing when there was nothing before. */
function Change({ now, before }: { now: number; before: number }) {
  if (before <= 0) return null;
  const pct = ((now - before) / before) * 100;
  const up = pct >= 0;
  return (
    <span className="oks-d-change" data-up={up ? "true" : "false"}>
      {`${up ? "↑" : "↓"} ${Math.abs(pct).toFixed(1)}%`}
    </span>
  );
}

const number = (n: number): string => n.toLocaleString("en-GB");
/** The chart colours of the design tokens, in order; the legend swatches use the same ones. */
const CHART = [
  "var(--oks-chart-1)",
  "var(--oks-chart-2)",
  "var(--oks-chart-3)",
  "var(--oks-chart-4)",
];
const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

const STATUS: Record<string, "success" | "warning" | "primary" | "default"> = {
  published: "success",
  draft: "default",
  scheduled: "primary",
  pending: "warning",
  private: "default",
};
const capital = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);

export function AdminDashboard({ user, nav, data }: AdminDashboardProps) {
  const inBrowser = useInBrowser();
  const now = Date.parse(data.at);
  const zone = data.timeZone ?? undefined;
  // Without a time zone of its own the site writes times in the reader's, which only the browser knows.
  const clock = data.timeZone !== null || inBrowser;
  const first = user.name.split(" ")[0] || user.name;
  const hello = `${clock ? greeting(now, zone) : "Welcome back"}, ${first}`;
  const when = (iso: string) => (clock ? ago(Date.parse(iso), now, zone) : "");
  const full = (iso: string) => formatWhen(iso, data.timeZone, inBrowser);
  const day = (iso: string) =>
    clock
      ? new Intl.DateTimeFormat("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          ...(zone ? { timeZone: zone } : {}),
        }).format(Date.parse(iso))
      : "";
  const [postTab, setPostTab] = useState<"all" | "published" | "scheduled" | "draft">("all");
  const [settingUpHidden, setSettingUpHidden] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const { layout, change, reset } = useDashboardLayout(data.layout);

  const can = {
    posts: navHas(nav, "posts"),
    pages: navHas(nav, "pages"),
    media: navHas(nav, "media"),
    themes: navHas(nav, "themes"),
  };
  const v = data.visitors;
  const stats = v?.on === true;
  const waiting = data.comments;

  async function approve(id: string) {
    setBusy(id);
    const answer = await request("/api/admin/comments", {
      method: "PATCH",
      json: { id, action: "approve" },
      fallback: "The comment could not be approved.",
    });
    setBusy(null);
    if (!answer.ok) {
      notify(answer.message, "danger");
      return;
    }
    announce("The comment is approved and shows on your website.");
    adminReload();
  }

  type Quick = { key: string; icon: IconName; title: string; sub: string; href: string };
  const quick = (
    [
      can.posts && {
        key: "post",
        icon: "pen" as const,
        title: "Write a post",
        sub: "News, recipes, updates",
        href: "/admin/posts/new",
      },
      can.pages && {
        key: "page",
        icon: "page" as const,
        title: "Add a page",
        sub: "About, Menu, Contact",
        href: "/admin/pages/new",
      },
      can.media && {
        key: "media",
        icon: "upload" as const,
        title: "Upload media",
        sub: "Photos, videos, files",
        href: "/admin/media",
      },
      can.themes && {
        key: "look",
        icon: "palette" as const,
        title: "Change the look",
        sub: "Colours, fonts, layout",
        href: "/admin/themes",
      },
    ] as (Quick | false)[]
  ).filter((q): q is Quick => q !== false);

  // Four numbers: visitors and views once the statistics count them, else the content's own counts.
  const spark = (values: number[]) => (
    <Chart
      type="sparkline"
      sparkline={{ kind: "area" }}
      height={36}
      className="oks-d-spark"
      ariaLabel="The last 30 days"
      data={{ categories: values.map((_, i) => i), series: [{ values }] }}
    />
  );
  const numbers: {
    key: string;
    label: string;
    value: number;
    change?: ReactNode;
    note: string;
    trend?: number[];
    href: string;
  }[] = [
    ...(stats
      ? [
          {
            key: "visitors",
            label: "Visitors",
            value: v.visitors.now,
            change: <Change now={v.visitors.now} before={v.visitors.before} />,
            note: "last 30 days",
            trend: v.days.map((d) => d.visitors),
            href: "/admin/insights",
          },
          {
            key: "views",
            label: "Page views",
            value: v.views.now,
            change: <Change now={v.views.now} before={v.views.before} />,
            note:
              v.visitors.now > 0
                ? `${(v.views.now / v.visitors.now).toFixed(1)} pages per visit`
                : "last 30 days",
            href: "/admin/insights",
          },
        ]
      : [
          {
            key: "pages",
            label: "Pages",
            value: data.counts.pages,
            note: `${data.notes.pagesPublished} live · ${data.notes.pagesDraft} drafts`,
            href: "/admin/pages",
          },
        ]),
    {
      key: "posts",
      label: "Posts",
      value: data.counts.posts,
      note:
        data.notes.postsScheduled > 0
          ? `${data.notes.postsScheduled} planned · ${data.notes.postsDraft} drafts`
          : `${data.notes.postsPublished} live · ${data.notes.postsDraft} drafts`,
      href: "/admin/posts",
    },
    waiting
      ? {
          key: "comments",
          label: "Comments waiting",
          value: waiting.count,
          note: waiting.oldest ? `oldest from ${when(waiting.oldest)}`.trim() : "none waiting",
          href: "/admin/inbox",
        }
      : {
          key: "drafts",
          label: "Drafts",
          value: data.counts.drafts,
          note:
            data.notes.oldDrafts > 0
              ? `${data.notes.oldDrafts} older than a week`
              : "none older than a week",
          href: "/admin/pages",
        },
    ...(stats
      ? []
      : [
          {
            key: "media",
            label: "Media",
            value: data.counts.media,
            note:
              data.counts.media === 0
                ? "nothing uploaded yet"
                : data.notes.undescribed > 0
                  ? `${data.notes.undescribed} without a description`
                  : "every picture is described",
            href: "/admin/media",
          },
        ]),
  ];

  const posts = data.posts.filter((p) => postTab === "all" || p.status === postTab).slice(0, 4);
  const sourceTotal = v ? v.sources.reduce((n, s) => n + s.count, 0) : 0;
  const s = data.system;
  const updates = !s
    ? null
    : s.core === "behind"
      ? { ok: false, text: "An update is ready", href: "/admin/tools/updates", action: "Update" }
      : s.pluginUpdates > 0
        ? {
            ok: false,
            text: `${s.pluginUpdates} ${s.pluginUpdates === 1 ? "plugin can" : "plugins can"} be updated`,
            href: "/admin/tools/updates",
            action: "Update",
          }
        : {
            ok: s.core === "current",
            text: s.core === "current" ? "Up to date" : "Not checked yet",
            href: null,
            action: "",
          };
  const healthy = s ? s.health === null || /^healthy/i.test(s.health) : true;

  // Every card the dashboard can show, in its default order and width (twelfths of the row); the person's own layout orders,
  // sizes and hides them (Edit dashboard).
  const items: DashboardItem[] = [];
  const add = (
    key: string,
    title: string,
    about: string,
    icon: IconName,
    span: DashboardSpan,
    spans: DashboardSpan[],
    node: ReactNode,
    small = false,
  ) => items.push({ key, title, about, icon: <Icon name={icon} />, span, spans, node, small });
  const WIDE: DashboardSpan[] = [4, 6, 8, 12];
  if (quick.length > 0)
    add(
      "quick",
      "Quick actions",
      "Write a post, add a page, upload, change the look",
      "plus",
      12,
      [12],
      <nav className="oks-d-quick" aria-label="Quick actions">
        {quick.map((q) => (
          <a key={q.key} href={q.href} className="oks-d-quick-item">
            <span className="oks-d-tile">
              <Icon name={q.icon} />
            </span>
            <span>
              <b>{q.title}</b>
              <small>{q.sub}</small>
            </span>
            <Icon name="arrow" className="oks-d-chevron" />
          </a>
        ))}
      </nav>,
    );
  for (const n of numbers)
    add(
      `number-${n.key}`,
      n.label,
      "A number at the top of your dashboard",
      "chart",
      3,
      [3, 6, 12],
      <a href={n.href} className="oks-d-number">
        <span className="oks-d-number-label">{n.label}</span>
        <span className="oks-d-number-row">
          <b>{number(n.value)}</b>
          {n.trend && n.trend.some((x) => x > 0) ? spark(n.trend) : null}
        </span>
        <span className="oks-d-number-note">
          {n.change}
          <span>{n.note}</span>
        </span>
      </a>,
      true,
    );
  if (v && stats) {
    add(
      "visitors",
      "Visitors",
      "People each day, last 30 days",
      "chart",
      8,
      WIDE,
      <DCard
        id="visitors-title"
        icon="chart"
        title="Visitors"
        sub="How many people came to your website each day"
      >
        {v.visitors.now === 0 && v.visitors.before === 0 ? (
          <p className="oks-d-empty">
            No visitors counted yet. The graph starts with the first one.
          </p>
        ) : (
          <>
            <p className="oks-d-legend" aria-hidden="true">
              <span data-series="now">Last 30 days</span>
              <span data-series="before">30 days before</span>
            </p>
            <Chart
              type="area"
              height={260}
              className="oks-d-chart"
              ariaLabel="Visitors each day, the last 30 days and the 30 days before"
              legend={false}
              palette={{ colors: [CHART[0]!, "var(--oks-color-primary-300)"] }}
              line={{ curve: "smooth", strokeWidth: 2.5 }}
              data={{
                categories: v.days.map((d) =>
                  new Intl.DateTimeFormat("en-GB", {
                    day: "numeric",
                    month: "short",
                    timeZone: "UTC",
                  }).format(Date.parse(`${d.day}T12:00:00Z`)),
                ),
                series: [
                  {
                    id: "now",
                    name: "Last 30 days",
                    values: v.days.map((d) => d.visitors),
                  },
                  {
                    id: "before",
                    name: "30 days before",
                    values: v.days.map((d) => d.before),
                    isProjection: true,
                  },
                ],
              }}
            />
          </>
        )}
      </DCard>,
    );
    add(
      "sources",
      "Where visitors come from",
      "Search, social media, other sites",
      "route",
      4,
      WIDE,
      <DCard id="sources-title" icon="route" title="Where visitors come from" sub="Last 30 days">
        {sourceTotal === 0 ? (
          <p className="oks-d-empty">
            No visits counted yet. They show here from the first visitor on.
          </p>
        ) : (
          <>
            <Chart
              type="donut"
              height={180}
              className="oks-d-donut"
              ariaLabel="Where visitors come from"
              legend={false}
              palette={{ colors: CHART }}
              pie={{
                donut: true,
                center: true,
                renderCenter: ({ formatted }) => (
                  <span className="oks-d-donut-center">
                    <b>{formatted}</b>
                    <small>views</small>
                  </span>
                ),
              }}
              data={{
                categories: v.sources.map((x) => x.label),
                series: [{ values: v.sources.map((x) => x.count) }],
              }}
            />
            <ul className="oks-d-sources">
              {v.sources.map((x, i) => (
                <li key={x.key}>
                  <span className="oks-d-swatch" data-i={i} aria-hidden="true" />
                  <span>{x.label}</span>
                  <b>{number(x.count)}</b>
                  <small>{`${Math.round((x.count / sourceTotal) * 100)}%`}</small>
                </li>
              ))}
            </ul>
          </>
        )}
      </DCard>,
    );
  } else if (v)
    add(
      "stats-off",
      "See who visits your website",
      "Turn on visitor numbers",
      "chart",
      12,
      [12],
      <section className="oks-d-off" aria-labelledby="stats-off-title">
        <span className="oks-d-tile">
          <Icon name="chart" />
        </span>
        <span>
          <h2 id="stats-off-title">See who visits your website</h2>
          <p>
            Turn on visitor numbers to see visitors, page views and where they come from. No cookies
            are used.
          </p>
        </span>
        <Button variant="bordered" href="/admin/insights">
          Turn on
        </Button>
      </section>,
    );
  if (stats && v)
    add(
      "popular",
      "Most visited",
      "Pages and posts people read most",
      "trend",
      6,
      WIDE,
      <DCard
        id="popular-title"
        icon="trend"
        title="Most visited"
        sub="Pages and posts people read most"
        aside={
          <a className="oks-d-link" href="/admin/insights">
            See Insights
          </a>
        }
      >
        {v.popular.length === 0 ? (
          <p className="oks-d-empty">Nothing read yet in the last 30 days.</p>
        ) : (
          <ol className="oks-d-popular">
            {v.popular.map((p, i) => (
              <li key={p.path}>
                <span className="oks-d-rank">{i + 1}</span>
                <span className="oks-d-popular-what">
                  <span>{p.title}</span>
                  <Progress
                    className="oks-d-bar"
                    size="sm"
                    aria-label={`${p.title}: ${number(p.count)} visits`}
                    value={Math.max(p.count, v.popular[0]!.count / 25)}
                    maxValue={v.popular[0]!.count}
                  />
                </span>
                <b>{number(p.count)}</b>
              </li>
            ))}
          </ol>
        )}
      </DCard>,
    );
  if (waiting)
    add(
      "comments",
      "Comments waiting for you",
      "Approve or reply in one press",
      "bubble",
      6,
      WIDE,
      <DCard
        id="comments-title"
        icon="bubble"
        title="Comments waiting for you"
        sub="Approve them to show them on your website"
        aside={
          waiting.count > 0 ? (
            <Chip size="sm" variant="soft" color="warning">
              {`${waiting.count} new`}
            </Chip>
          ) : null
        }
      >
        {data.waitingList.length === 0 ? (
          <p className="oks-d-empty">No comments are waiting. New ones show here first.</p>
        ) : (
          <ul className="oks-d-comments">
            {data.waitingList.map((c) => (
              <li key={c.id}>
                <span className="oks-d-avatar" aria-hidden="true">
                  {initials(c.author)}
                </span>
                <span className="oks-d-comment-words">
                  <span>
                    <b>{c.author}</b>
                    {` · on ${c.entryTitle} · `}
                    <time dateTime={c.at} title={full(c.at)}>
                      {when(c.at)}
                    </time>
                  </span>
                  <q>{c.text}</q>
                </span>
                <span className="oks-d-comment-actions">
                  <Button
                    isIconOnly
                    size="sm"
                    variant="soft"
                    color="success"
                    aria-label={`Approve the comment by ${c.author}`}
                    isDisabled={busy !== null}
                    onPress={() => void approve(c.id)}
                  >
                    <Icon name="check" className="oks-d-btn-icon" />
                  </Button>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="bordered"
                    aria-label={`Reply to ${c.author} in the Inbox`}
                    href="/admin/inbox"
                  >
                    <Icon name="reply" className="oks-d-btn-icon" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </DCard>,
    );
  if (can.posts || can.pages)
    add(
      "drafts",
      "Continue writing",
      "Your drafts and planned posts",
      "doc",
      6,
      WIDE,
      <DCard
        id="drafts-title"
        icon="doc"
        title="Continue writing"
        sub="Your drafts and planned posts"
        aside={
          <a
            className="oks-d-link"
            href={can.posts ? "/admin/posts?status=draft" : "/admin/pages?status=draft"}
          >
            All drafts
          </a>
        }
      >
        {data.drafts.length === 0 ? (
          <p className="oks-d-empty">
            No drafts. Anything you start and do not publish waits here.
          </p>
        ) : (
          <ul className="oks-d-drafts" aria-label="Continue writing">
            {data.drafts.map((d) => (
              <li key={d.id}>
                <span className="oks-d-draft-mark" data-type={d.type} aria-hidden="true" />
                <span className="oks-d-draft-words">
                  <b>{d.title || "(no title)"}</b>
                  <span>
                    <Chip
                      size="sm"
                      variant="soft"
                      color={d.status === "scheduled" ? "primary" : "default"}
                    >
                      {d.status === "scheduled" ? "Scheduled" : "Draft"}
                    </Chip>
                    {d.status === "scheduled" && d.scheduledAt ? (
                      <span>
                        Goes live{" "}
                        <time dateTime={d.scheduledAt} title={full(d.scheduledAt)}>
                          {full(d.scheduledAt)}
                        </time>
                      </span>
                    ) : (
                      <span>
                        Edited{" "}
                        <time dateTime={d.updatedAt} title={full(d.updatedAt)}>
                          {when(d.updatedAt)}
                        </time>
                        {d.words > 0 ? ` · ${number(d.words)} words` : ""}
                      </span>
                    )}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="bordered"
                  href={d.href}
                  aria-label={`Open ${d.title || "the draft"}`}
                >
                  Open
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DCard>,
    );
  if (data.website)
    add(
      "activity",
      "Recent activity",
      "What happened on your website",
      "history",
      6,
      WIDE,
      <DCard
        id="activity-title"
        icon="history"
        title="Recent activity"
        sub="What happened on your website"
      >
        {data.activity.length === 0 ? (
          <p className="oks-d-empty">Nothing yet. Publishing, uploads and new people show here.</p>
        ) : (
          <ul className="oks-d-activity">
            {data.activity.map((a) => (
              <li key={a.key}>
                <span className="oks-d-activity-icon" data-kind={a.kind} aria-hidden="true">
                  <Icon
                    name={
                      a.kind === "published"
                        ? "globe"
                        : a.kind === "uploaded"
                          ? "photo"
                          : a.kind === "joined"
                            ? "user"
                            : "database"
                    }
                  />
                </span>
                <span className="oks-d-activity-words">
                  <span>
                    {a.kind === "published" ? (
                      <>
                        {`${a.who === user.name ? "You" : a.who} published `}
                        {a.href ? <a href={a.href}>{a.what}</a> : a.what}
                      </>
                    ) : a.kind === "uploaded" ? (
                      `${a.who === user.name ? "You" : a.who} uploaded ${a.what}`
                    ) : a.kind === "joined" ? (
                      `${a.who} joined as ${/^[aeiou]/.test(a.what) ? "an" : "a"} ${a.what}`
                    ) : (
                      a.what
                    )}
                  </span>
                  <small>{a.where}</small>
                </span>
                <time dateTime={a.at} title={full(a.at)}>
                  {when(a.at)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </DCard>,
    );
  if (data.website && s) {
    add(
      "website",
      "Your website",
      "Theme, last change, view site",
      "globe",
      6,
      WIDE,
      <DCard
        id="website-title"
        icon="globe"
        title="Your website"
        aside={<span className="oks-d-online">Online</span>}
      >
        <div className="oks-d-site-preview" aria-hidden="true">
          <span className="oks-d-site-dots">
            <i />
            <i />
            <i />
          </span>
          <b>{data.siteName}</b>
          <span className="oks-d-site-line" />
        </div>
        <dl className="oks-d-facts">
          <div>
            <dt>Theme</dt>
            <dd>{data.website.theme}</dd>
          </div>
          <div>
            <dt>Last change</dt>
            <dd>
              {data.website.lastChange ? when(data.website.lastChange) : "Nothing published yet"}
            </dd>
          </div>
        </dl>
        <span className="oks-d-two">
          {can.themes ? (
            <Button
              variant="bordered"
              href="/admin/themes"
              startContent={<Icon name="palette" className="oks-d-btn-icon" />}
            >
              Edit look
            </Button>
          ) : null}
          <Button
            color="primary"
            href="/"
            target="_blank"
            rel="noopener"
            startContent={<Icon name="external" className="oks-d-btn-icon" />}
          >
            View site
          </Button>
        </span>
      </DCard>,
    );
    add(
      "health",
      "Website health",
      "Updates, secure connection, backups",
      "pulse",
      6,
      WIDE,
      <DCard
        id="health-title"
        icon="pulse"
        title="Website health"
        sub={s.health ?? "Not checked yet"}
        aside={
          <a className="oks-d-link" href="/admin/tools/health">
            Details
          </a>
        }
      >
        <div className="oks-d-health-state">
          <Chip size="sm" variant="soft" color={healthy ? "success" : "warning"}>
            {healthy ? "Good" : "Needs attention"}
          </Chip>
        </div>
        <ul className="oks-d-checks">
          <li data-ok={updates?.ok ? "true" : "false"}>
            <Icon name={updates?.ok ? "done" : "warn"} className="oks-d-check-icon" />
            <span>{updates?.text}</span>
            {updates?.href ? (
              <a className="oks-d-link" href={updates.href}>
                {updates.action}
              </a>
            ) : null}
          </li>
          <li data-ok={s.certificate === "none" ? "false" : "true"}>
            <Icon name={s.certificate === "none" ? "warn" : "done"} className="oks-d-check-icon" />
            <span>Secure connection</span>
            <b>{s.certificate === "none" ? "Off" : "On"}</b>
          </li>
          <li data-ok={s.lastBackup ? "true" : "false"}>
            <Icon name={s.lastBackup ? "done" : "warn"} className="oks-d-check-icon" />
            <span>Backups</span>
            <b>
              {s.lastBackup
                ? s.nextBackup
                  ? "Daily"
                  : when(s.lastBackup)
                : s.nextBackup
                  ? "Daily, none yet"
                  : "None yet"}
            </b>
          </li>
        </ul>
      </DCard>,
    );
  }
  if (can.posts)
    add(
      "posts",
      "Recent posts",
      "The latest posts on your website",
      "pen",
      12,
      [8, 12],
      <DCard
        id="posts-title"
        icon="pen"
        title="Recent posts"
        sub="The latest posts on your website"
        className="oks-d-posts"
        aside={
          <span className="oks-d-posts-tools">
            <span className="oks-d-tabs" role="group" aria-label="Show">
              {(["all", "published", "scheduled", "draft"] as const).map((t) => (
                <Button
                  key={t}
                  size="sm"
                  variant={postTab === t ? "bordered" : "ghost"}
                  aria-pressed={postTab === t}
                  onPress={() => setPostTab(t)}
                >
                  {t === "all" ? "All" : t === "draft" ? "Drafts" : capital(t)}
                </Button>
              ))}
            </span>
            <Button size="sm" variant="bordered" href="/admin/posts">
              See all posts
            </Button>
          </span>
        }
      >
        {posts.length === 0 ? (
          <p className="oks-d-empty">
            {data.posts.length === 0
              ? "No posts yet. Your first one shows here."
              : "None of these."}
          </p>
        ) : (
          <Table
            aria-label="Recent posts"
            removeWrapper
            selectionMode="none"
            rows={posts}
            getRowKey={(row: PostRow) => row.id}
            columns={[
              {
                key: "title",
                header: "Title",
                render: (row: PostRow) => (
                  <a className="oks-d-post-title" href={row.href}>
                    {row.title || "(no title)"}
                  </a>
                ),
              },
              {
                key: "author",
                header: "Author",
                render: (row: PostRow) => (
                  <span className="oks-d-author">
                    <PersonDot
                      className="oks-d-avatar"
                      size="sm"
                      name={row.author}
                      letters={initials(row.author)}
                    />
                    {row.author.split(" ")[0]}
                  </span>
                ),
              },
              {
                key: "category",
                header: "Category",
                render: (row: PostRow) => row.category || "—",
              },
              {
                key: "date",
                header: "Date",
                render: (row: PostRow) => (row.date ? day(row.date) : "—"),
              },
              ...(stats
                ? [
                    {
                      key: "views",
                      header: "Views",
                      render: (row: PostRow) => (row.views === null ? "—" : number(row.views)),
                    },
                  ]
                : []),
              {
                key: "comments",
                header: "Comments",
                render: (row: PostRow) => (row.status === "published" ? number(row.comments) : "—"),
              },
              {
                key: "status",
                header: "Status",
                render: (row: PostRow) => (
                  <Chip size="sm" variant="soft" color={STATUS[row.status] ?? "default"}>
                    {capital(row.status)}
                  </Chip>
                ),
              },
            ]}
          />
        )}
      </DCard>,
    );

  const newButton = can.posts ? (
    <Button
      color="primary"
      href="/admin/posts/new"
      startContent={<Icon name="plus" className="oks-d-btn-icon" />}
    >
      New post
    </Button>
  ) : can.pages ? (
    <Button
      color="primary"
      href="/admin/pages/new"
      startContent={<Icon name="plus" className="oks-d-btn-icon" />}
    >
      New page
    </Button>
  ) : null;

  return (
    <AdminFrame
      title={hello}
      subtitle="Here is what is happening on your website today."
      actions={
        editing ? (
          <>
            <Button
              variant="bordered"
              startContent={<Icon name="restore" className="oks-d-btn-icon" />}
              onPress={() => void reset()}
            >
              Reset to default
            </Button>
            <Button
              color="primary"
              startContent={<Icon name="check" className="oks-d-btn-icon" />}
              onPress={() => {
                setEditing(false);
                announce("Your dashboard is saved.");
              }}
            >
              Done
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="bordered"
              startContent={<Icon name="grid" className="oks-d-btn-icon" />}
              onPress={() => setEditing(true)}
            >
              Edit dashboard
            </Button>
            {newButton}
          </>
        )
      }
      breadcrumbs={[{ label: "Dashboard" }]}
    >
      <div className="oks-d" data-editing={editing ? "true" : undefined}>
        {editing ? (
          <div className="oks-d-editbar" role="status">
            <span className="oks-d-tile">
              <Icon name="grid" />
            </span>
            <p>
              <b>Editing your dashboard.</b>{" "}
              <span className="oks-d-wide-words">
                Drag a card by its handle to move it, make it wider or narrower, or hide it.
              </span>
              <span className="oks-d-phone-words">Move a card with its arrows, or hide it.</span>{" "}
              Only you see this layout; it is saved as you go.
            </p>
          </div>
        ) : null}
        {data.setup && !settingUpHidden ? (
          <section className="oks-d-setup" aria-labelledby="setup-title" inert={editing}>
            <div className="oks-d-setup-words">
              <h2 id="setup-title">Finish setting up your website</h2>
              <p>{`${data.setup.total - data.setup.done} ${data.setup.total - data.setup.done === 1 ? "step" : "steps"} left. Each one takes about a minute.`}</p>
              <ul className="oks-d-steps" aria-label="Steps left">
                {data.needs.map((item) => (
                  <li key={item.key}>
                    <a
                      href={item.href}
                      aria-label={`${item.action}: ${item.title}`}
                      title={item.text}
                    >
                      <span className="oks-d-step-dot" aria-hidden="true" />
                      {item.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
            <div className="oks-d-setup-count">
              <b>{`${data.setup.done}/${data.setup.total}`}</b>
              <small>done</small>
              <Progress
                className="oks-d-setup-bar"
                size="sm"
                aria-label="Setting up"
                value={data.setup.done}
                maxValue={data.setup.total}
              />
            </div>
            <Button
              isIconOnly
              variant="ghost"
              size="sm"
              className="oks-d-setup-close"
              aria-label="Hide for now"
              onPress={() => setSettingUpHidden(true)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" className="oks-d-btn-icon">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </Button>
          </section>
        ) : !data.setup && data.needs.length > 0 ? (
          <section
            className="oks-d-setup"
            data-tone="attention"
            aria-labelledby="needs-title"
            inert={editing}
          >
            <div className="oks-d-setup-words">
              <h2 id="needs-title">Needs your attention</h2>
              <ul className="oks-d-steps" aria-label="Needs attention">
                {data.needs.map((item) => (
                  <li key={item.key}>
                    <a
                      href={item.href}
                      aria-label={`${item.action}: ${item.title}`}
                      title={item.text}
                    >
                      <span className="oks-d-step-dot" aria-hidden="true" />
                      {item.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        <DashboardGrid items={items} layout={layout} editing={editing} onLayout={change} />

        <section className="oks-d-addcard" aria-labelledby="addcard-title">
          <span className="oks-d-tile">
            <Icon name="plus" />
          </span>
          <span>
            <b id="addcard-title">Add a card</b>
            Put back a card you hid. Plugins can offer their own cards here later, like orders or
            bookings.
          </span>
          <Button
            size="sm"
            {...(editing ? { color: "primary" as const } : { variant: "bordered" as const })}
            onPress={() => setPanelOpen(true)}
          >
            {editing ? "Add a card" : "Browse cards"}
          </Button>
        </section>
        <AddCardPanel
          isOpen={panelOpen}
          onClose={() => setPanelOpen(false)}
          items={items}
          layout={layout}
          onLayout={change}
        />
      </div>
    </AdminFrame>
  );
}
