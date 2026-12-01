"use client";
// The dashboard screen, as the approved design has it (docs/20-ui-rules.md): a greeting with two buttons, what is left of
// setting the site up (or what needs attention), four counts, and where the person left off beside the state of the site.
import { Button, Card, CardBody, CardHeader, Chip, Progress, Stat, StatGroup } from "oks-ui";
import type { ReactNode } from "react";
import { AdminFrame } from "./admin-frame";
import { navHas, type NavItem } from "./admin-nav";
import type { DashboardData } from "./dashboard-data";
import type { NeedIcon } from "./dashboard-needs";
import { ago, countLine, dayAndTime, greeting, summaryLine } from "./dashboard-words";
import { formatWhen, useInBrowser } from "./time-format";

export interface AdminDashboardProps {
  user: { name: string; email: string };
  nav: NavItem[];
  data: DashboardData;
  product: string;
  version: string;
}

const ICONS: Record<NeedIcon, string> = {
  mail: "M3 6h18v12H3z M3 7l9 7 9-7",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  refresh: "M20 12a8 8 0 1 1-3-6.2 M20 4v5h-5",
  comments: "M4 5h16v11H9l-5 4z",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5l3 2",
  warn: "M12 3l10 18H2z M12 10v5 M12 18h.01",
};

const CHIP: Record<string, "success" | "warning" | "primary"> = {
  published: "success",
  draft: "warning",
  scheduled: "primary",
  pending: "primary",
  private: "primary",
};

const capital = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);

function Icon({ name }: { name: NeedIcon }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

function Box({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card as="section" className="oks-dcard" aria-labelledby={id}>
      <CardHeader className="oks-dcard-head">
        <h2 id={id}>{title}</h2>
        {aside}
      </CardHeader>
      <CardBody className="oks-dcard-body">{children}</CardBody>
    </Card>
  );
}

export function AdminDashboard({ user, nav, data, product, version }: AdminDashboardProps) {
  const inBrowser = useInBrowser();
  const now = Date.parse(data.at);
  const zone = data.timeZone ?? undefined;
  // Without a time zone of its own the site writes times in the reader's, which only the browser knows.
  const clock = data.timeZone !== null || inBrowser;
  const first = user.name.split(" ")[0] || user.name;
  const hello = `${clock ? greeting(now, zone) : "Welcome back"}, ${first}`;
  const when = (iso: string) => (clock ? ago(Date.parse(iso), now, zone) : "");
  const dayTime = (iso: string) => (clock ? dayAndTime(Date.parse(iso), now, zone) : "");
  // The full time, in the site's zone or the reader's, for whoever holds the pointer over "2 days ago".
  const full = (iso: string) => formatWhen(iso, data.timeZone, inBrowser);
  const n = data.notes;
  const waiting = data.comments;
  const stats = [
    {
      key: "pages",
      label: "Pages",
      value: data.counts.pages,
      note: countLine(n.pagesPublished, n.pagesDraft),
      href: "/admin/pages",
    },
    {
      key: "posts",
      label: "Posts",
      value: data.counts.posts,
      note: countLine(
        n.postsPublished,
        n.postsDraft,
        n.postsScheduled,
        clock && n.nextPost ? Date.parse(n.nextPost) : null,
        now,
        zone,
      ),
      href: "/admin/posts",
    },
    // Those who decide on comments see how many wait; everyone else sees the drafts.
    waiting
      ? {
          key: "comments",
          label: "Comments waiting",
          value: waiting.count,
          note: waiting.oldest ? `Oldest from ${when(waiting.oldest)}`.trim() : "None waiting",
          href: "/admin/comments",
        }
      : {
          key: "drafts",
          label: "Drafts",
          value: data.counts.drafts,
          note: n.oldDrafts > 0 ? `${n.oldDrafts} older than a week` : "None older than a week",
          href: "/admin/pages",
        },
    {
      key: "media",
      label: "Media",
      value: data.counts.media,
      note:
        data.counts.media === 0
          ? "Nothing uploaded yet"
          : n.undescribed > 0
            ? `${n.undescribed} without a description`
            : "Every picture is described",
      href: "/admin/media",
    },
  ];
  const s = data.system;
  const setup = data.setup;
  const updates = !s
    ? ""
    : s.core === "behind"
      ? "Update available"
      : s.pluginUpdates > 0
        ? `${s.pluginUpdates} ${s.pluginUpdates === 1 ? "plugin update" : "plugin updates"}`
        : s.core === "current"
          ? "Up to date"
          : "Not checked yet";
  const secure = !s
    ? ""
    : s.certificate === "none"
      ? "Off (no https)"
      : typeof s.certificate === "number" && s.certificate <= 14
        ? `Certificate ends in ${s.certificate} ${s.certificate === 1 ? "day" : "days"}`
        : "On (https)";
  return (
    <AdminFrame
      user={user}
      nav={nav}
      product={product}
      version={version}
      selectedKey="home"
      title={hello}
      subtitle={summaryLine(data.needs.length)}
      actions={
        // The buttons are only for the places this person may use; the main one stands at the end.
        <>
          {navHas(nav, "posts") ? (
            <Button variant="bordered" href="/admin/posts">
              Write a post
            </Button>
          ) : null}
          {navHas(nav, "pages") ? (
            <Button color="primary" href="/admin/pages">
              New page
            </Button>
          ) : null}
        </>
      }
      breadcrumbs={[{ label: data.siteName }, { label: "Dashboard" }]}
    >
      {data.needs.length > 0 ? (
        <Box
          id="needs-title"
          title={setup ? "Finish setting up your site" : "Needs attention"}
          aside={
            setup ? (
              <span className="oks-setup">
                <span>{`${setup.done} of ${setup.total} done`}</span>
                <Progress
                  className="oks-setup-bar"
                  size="sm"
                  aria-label="Setting up"
                  value={setup.done}
                  maxValue={setup.total}
                />
              </span>
            ) : null
          }
        >
          <ul aria-label="Needs attention" className="oks-needs">
            {data.needs.map((item) => (
              <li key={item.key}>
                <span className="oks-need-icon" data-kind={item.kind}>
                  <Icon name={item.icon} />
                </span>
                <span className="oks-need-words">
                  <b>{item.title}</b>
                  <span>
                    {item.text}
                    {item.since ? ` ${when(item.since)}` : ""}
                  </span>
                </span>
                <Button
                  variant="bordered"
                  href={item.href}
                  aria-label={`${item.action}: ${item.title}`}
                >
                  {item.action}
                </Button>
              </li>
            ))}
          </ul>
        </Box>
      ) : null}
      <StatGroup columns={4} className="oks-stats" role="group" aria-label="Your content">
        {stats.map((t) => (
          <a className="oks-stat-link" href={t.href} key={t.key}>
            <Card className="oks-stat-card">
              <Stat
                label={t.label}
                value={t.value}
                help={t.note}
                classNames={{
                  base: "oks-stat",
                  label: "oks-stat-label",
                  value: "oks-stat-value",
                  help: "oks-stat-note",
                }}
              />
            </Card>
          </a>
        ))}
      </StatGroup>
      <div className="oks-dash-row" data-single={s ? undefined : "true"}>
        <Box
          id="recent-title"
          title="Continue where you left off"
          aside={
            navHas(nav, "pages") ? (
              <a className="oks-dcard-link" href="/admin/pages">
                All pages
              </a>
            ) : null
          }
        >
          {data.recent.length === 0 ? (
            <p className="oks-dcard-empty">Nothing has been edited yet.</p>
          ) : (
            <ul aria-labelledby="recent-title" className="oks-recent">
              {data.recent.map((entry) => (
                <li key={entry.id}>
                  <span className="oks-recent-what">
                    <a
                      className="oks-list-title"
                      href={
                        entry.type === "page" || entry.type === "post"
                          ? `/admin/${entry.type}s/${entry.id}`
                          : `/admin/content/${entry.type}/${entry.id}`
                      }
                    >
                      {entry.title || "(no title)"}
                    </a>
                    <span>
                      {`${capital(entry.type)} \u00b7 edited `}
                      <time dateTime={entry.updatedAt} title={full(entry.updatedAt)}>
                        {when(entry.updatedAt)}
                      </time>
                      {entry.author
                        ? ` by ${entry.author === user.name ? "you" : entry.author.split(" ")[0]}`
                        : ""}
                    </span>
                  </span>
                  <Chip size="sm" variant="soft" color={CHIP[entry.status] ?? "primary"}>
                    {capital(entry.status)}
                  </Chip>
                </li>
              ))}
            </ul>
          )}
        </Box>
        {s ? (
          <Box id="system-title" title="Site health">
            <dl className="oks-system">
              <div>
                <dt>Last backup</dt>
                <dd>{s.lastBackup ? dayTime(s.lastBackup) : "None yet"}</dd>
              </div>
              <div>
                <dt>Updates</dt>
                <dd data-state={updates === "Up to date" ? "ok" : ""}>{updates}</dd>
              </div>
              <div>
                <dt>Secure connection</dt>
                <dd>{secure}</dd>
              </div>
            </dl>
            <a className="oks-dcard-link" href="/admin/tools/health">
              See all checks
            </a>
          </Box>
        ) : null}
      </div>
    </AdminFrame>
  );
}
