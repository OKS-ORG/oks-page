"use client";
// The dashboard screen, drawn from the Dashboard board (docs/18-new-look.md): a greeting with the quick buttons, four counts,
// what needs attention beside the editing activity, and the latest edits beside updates and backups, inside the admin frame.
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Chart,
  Chip,
  EmptyState,
  Stat,
  StatGroup,
} from "oks-ui";
import type { ReactNode } from "react";
import { AdminFrame } from "./admin-frame";
import { navHas, type NavItem } from "./admin-nav";
import type { DashboardData } from "./dashboard-data";
import type { NeedIcon } from "./dashboard-needs";
import { ago, dayAndTime, dayMonth, greeting, sizeInWords, summaryLine } from "./dashboard-words";
import { formatWhen, useInBrowser } from "./time-format";

export interface AdminDashboardProps {
  user: { name: string; email: string };
  nav: NavItem[];
  data: DashboardData;
  product: string;
  version: string;
}

const ICONS: Record<NeedIcon | "pages" | "posts" | "drafts" | "media", string> = {
  pages: "M6 3h9l4 4v14H6z M14 3v5h5",
  posts: "M4 5h16M4 10h16M4 15h10M4 20h7",
  drafts: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5l3 2",
  media: "M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6",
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
const DAY = 86_400_000;

const capital = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);

function Icon({ name }: { name: keyof typeof ICONS }) {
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
  // The moment the page was made, so the server and the browser count from the same one.
  const now = Date.parse(data.activity.to);
  const zone = data.timeZone ?? undefined;
  // Without a time zone of its own the site writes times in the reader's, which only the browser knows.
  const clock = data.timeZone !== null || inBrowser;
  const first = user.name.split(" ")[0] || user.name;
  const hello = `${clock ? greeting(now, zone) : "Welcome back"}, ${first}`;
  const when = (iso: string) => (clock ? ago(Date.parse(iso), now, zone) : "");
  const dayTime = (iso: string) => (clock ? dayAndTime(Date.parse(iso), now, zone) : "");
  // The full time, in the site's zone or the reader's, for whoever holds the pointer over "2 days ago".
  const full = (iso: string) => formatWhen(iso, data.timeZone, inBrowser);
  const edits = data.activity.days.reduce((sum, n) => sum + n, 0);
  const from = Date.parse(data.activity.from);
  // One point for each day, named by its date once the reader's clock is known.
  const activity = data.activity.days.map((count, i) => ({
    day: clock ? dayMonth(from + i * DAY, zone) : String(i + 1),
    edits: count,
  }));
  const n = data.notes;
  const week = (count: number) => (count > 0 ? `+${count} this week` : "None new this week");
  const stats = [
    { key: "pages", label: "Pages", value: data.counts.pages, note: week(n.pagesThisWeek) },
    { key: "posts", label: "Posts", value: data.counts.posts, note: week(n.postsThisWeek) },
    {
      key: "drafts",
      label: "Drafts",
      value: data.counts.drafts,
      note: n.oldDrafts > 0 ? `${n.oldDrafts} older than a week` : "None older than a week",
    },
    {
      key: "media",
      label: "Media",
      value: data.counts.media,
      note: data.counts.media > 0 ? `${sizeInWords(n.mediaBytes)} used` : "Nothing uploaded yet",
    },
  ] as const;
  const s = data.system;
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
        // The buttons are only for the places this person may use.
        <>
          {navHas(nav, "posts") ? (
            <Button color="primary" href="/admin/posts">
              New post
            </Button>
          ) : null}
          {navHas(nav, "pages") ? (
            <Button variant="bordered" href="/admin/pages">
              New page
            </Button>
          ) : null}
          {navHas(nav, "media") ? (
            <Button variant="bordered" href="/admin/media">
              Upload media
            </Button>
          ) : null}
        </>
      }
      breadcrumbs={[{ label: data.siteName }, { label: "Overview" }]}
    >
      <StatGroup columns={4} className="oks-stats" role="group" aria-label="Your content">
        {stats.map((t) => (
          <Card className="oks-stat-card" key={t.key}>
            <Stat
              label={t.label}
              value={t.value}
              help={t.note}
              icon={<Icon name={t.key} />}
              classNames={{
                base: "oks-stat",
                icon: "oks-stat-icon",
                label: "oks-stat-label",
                value: "oks-stat-value",
                help: "oks-stat-note",
              }}
            />
          </Card>
        ))}
      </StatGroup>
      <div className="oks-dash-row">
        <Box
          id="needs-title"
          title="Needs attention"
          aside={
            data.needs.length > 0 ? (
              <Chip size="sm" color="danger" variant="soft">
                {data.needs.length}
              </Chip>
            ) : null
          }
        >
          {data.needs.length === 0 ? (
            <p className="oks-dcard-empty">Nothing needs you.</p>
          ) : (
            <ul aria-labelledby="needs-title" className="oks-needs">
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
                  <a href={item.href} aria-label={`${item.action}: ${item.title}`}>
                    {item.action}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Box>
        <Box
          id="activity-title"
          title="Editing activity"
          aside={<span className="oks-dcard-quiet">Last 30 days</span>}
        >
          <p className="oks-activity-total">
            <b>{edits}</b> {edits === 1 ? "edit" : "edits"}
          </p>
          {edits === 0 ? (
            <EmptyState
              title="No edits yet"
              description="Saved changes are drawn here."
              size="sm"
            />
          ) : (
            <Chart
              type="area"
              data={activity}
              x="day"
              series={[{ key: "edits", name: "Edits" }]}
              height={160}
              unstyled
              legend={false}
              ariaLabel={`Edits per day over the last 30 days: ${edits} in all`}
            />
          )}
        </Box>
      </div>
      <div className="oks-dash-row" data-single={s ? undefined : "true"}>
        <Box
          id="recent-title"
          title="Recent edits"
          aside={
            navHas(nav, "pages") ? (
              <a className="oks-dcard-link" href="/admin/pages">
                View all pages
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
                    <span>{capital(entry.type)}</span>
                  </span>
                  <span className="oks-recent-who">
                    <span aria-hidden="true">{entry.author.slice(0, 1).toUpperCase()}</span>
                    {entry.author.split(" ")[0]}
                  </span>
                  <span className="oks-recent-state">
                    <Chip size="sm" variant="soft" color={CHIP[entry.status] ?? "primary"}>
                      {capital(entry.status)}
                    </Chip>
                  </span>
                  <time
                    className="oks-recent-when"
                    dateTime={entry.updatedAt}
                    title={full(entry.updatedAt)}
                  >
                    {capital(when(entry.updatedAt))}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </Box>
        {s ? (
          <Box
            id="system-title"
            title="Updates and backups"
            aside={
              <a className="oks-health-link" data-health-line="" href="/admin/tools/health">
                <Chip
                  size="sm"
                  variant="soft"
                  color={s.health === "Healthy" ? "success" : "warning"}
                >
                  {s.health ?? "Not checked"}
                </Chip>
              </a>
            }
          >
            <dl className="oks-system">
              <div>
                <dt>{product || "Software"}</dt>
                <dd data-state={s.core === "current" ? "ok" : s.core === "behind" ? "warn" : ""}>
                  {s.core === "current"
                    ? "Up to date"
                    : s.core === "behind"
                      ? "Update available"
                      : "Not checked yet"}
                </dd>
              </div>
              <div>
                <dt>Plugin updates</dt>
                <dd data-state={s.pluginUpdates > 0 ? "warn" : ""}>
                  {s.pluginUpdates > 0 ? `${s.pluginUpdates} available` : "None"}
                </dd>
              </div>
              <div>
                <dt>Last backup</dt>
                <dd>{s.lastBackup ? dayTime(s.lastBackup) : "None yet"}</dd>
              </div>
              <div>
                <dt>Next backup</dt>
                <dd>{s.nextBackup ? dayTime(s.nextBackup) : "Daily backup is off"}</dd>
              </div>
              <div>
                <dt>Certificate</dt>
                <dd>
                  {s.certificate === "none"
                    ? "No HTTPS address set"
                    : s.certificate === "unknown"
                      ? "Not read yet"
                      : `${s.certificate} ${s.certificate === 1 ? "day" : "days"} left`}
                </dd>
              </div>
            </dl>
          </Box>
        ) : null}
      </div>
    </AdminFrame>
  );
}
