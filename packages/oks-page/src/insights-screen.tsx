"use client";
// Insights (insights.html, insights-pages.html, insights-search.html): who visits the site and what they read, from the
// counts the site keeps without cookies. Three tabs: Overview, Pages and posts, and Search (the words typed in the site's
// own search box). The range (7, 30 or 90 days) is in the address, so changing it loads its numbers without a reload.
import { ListTable, ScreenHead, useFrame } from "@oks-page/admin";
import type { Insights, PageInsight } from "@oks-page/core";
import {
  Alert,
  Button,
  Card,
  Chart,
  Chip,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  Progress,
  SegmentedControl,
  Tab,
  Tabs,
  TextField,
  type TableColumn,
} from "oks-ui";
import { useState, type ReactNode } from "react";
import { adminMove } from "./admin-navigation";
import { ListFilter } from "./list-filter";
import {
  change,
  countryName,
  deviceName,
  highlights,
  kindWord,
  number,
  pageChange,
  pageName,
  rangeWords,
  sourceName,
  type Trend,
} from "./insights-words";

export type InsightsView = "overview" | "pages" | "search";

const RANGES = [7, 30, 90];
const VIEWS: { key: InsightsView; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "pages", label: "Pages and posts" },
  { key: "search", label: "Search" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="oks-in-svg" focusable="false" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICONS = {
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  down: "M6 9l6 6 6-6",
  shield: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  link: "M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1",
  typed: "M4 6h16v12H4zM8 10h.01M12 10h.01M16 10h.01M8 14h8",
  rising: "M3 17l6-6 4 4 8-8M15 7h6v6",
  star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z",
  falling: "M12 4l9 16H3zM12 10v4M12 17h.01",
  sort: "M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3",
  export: "M12 4v11M7 10l5 5 5-5M5 20h14",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01",
  none: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9l6 6M15 9l-6 6",
  page: "M6 3h8l4 4v14H6zM14 3v4h4",
};

const TREND_COLOUR: Record<Trend, string> = {
  up: "var(--oks-color-success-600)",
  new: "var(--oks-color-success-600)",
  down: "var(--oks-color-danger-600)",
  same: "var(--oks-color-default-400)",
  none: "var(--oks-color-default-400)",
};

/** "↑ 23%" in green, "↓ 3%" in red; `lowerIsBetter` swaps the colours. */
function ChangeChip({ now, before }: { now: number; before: number }) {
  const c = change({ now, before });
  if (c.trend === "none") return null;
  const colour =
    c.trend === "up" || c.trend === "new" ? "success" : c.trend === "down" ? "danger" : "default";
  return (
    <Chip size="sm" variant="soft" color={colour} className="oks-in-change">
      {c.words}
    </Chip>
  );
}

function Spark({ values, trend, label }: { values: number[]; trend: Trend; label: string }) {
  return (
    <Chart
      type="sparkline"
      sparkline={{ kind: "line" }}
      height={28}
      className="oks-in-spark"
      ariaLabel={label}
      palette={{ colors: [TREND_COLOUR[trend]] }}
      data={{ categories: values.map((_, i) => i), series: [{ values }] }}
    />
  );
}

function Panel({
  id,
  title,
  sub,
  more,
  children,
  className = "",
}: {
  id: string;
  title: ReactNode;
  sub?: ReactNode;
  more?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card as="section" aria-labelledby={id} className={`oks-in-card ${className}`}>
      <div className="oks-in-card-head">
        <span>
          <h2 id={id}>{title}</h2>
          {sub ? <p className="oks-in-sub">{sub}</p> : null}
        </span>
        {more}
      </div>
      {children}
    </Card>
  );
}

function Numbers({
  label,
  items,
}: {
  label: string;
  items: {
    key: string;
    label: string;
    value: string;
    now?: number;
    before?: number;
    note: string;
  }[];
}) {
  return (
    <Card as="section" aria-label={label} className="oks-in-numbers">
      <ul>
        {items.map((n) => (
          <li key={n.key}>
            <span className="oks-in-num-label">{n.label}</span>
            <b className="oks-in-num">{n.value}</b>
            <span className="oks-in-num-note">
              {n.now !== undefined && n.before !== undefined ? (
                <ChangeChip now={n.now} before={n.before} />
              ) : null}
              <span>{n.note}</span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Bars({
  label,
  rows,
}: {
  label: string;
  rows: { key: string; name: ReactNode; count: number; words?: string }[];
}) {
  const most = rows[0]?.count ?? 0;
  return (
    <ul className="oks-in-bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key}>
          <span className="oks-in-bar-name">{r.name}</span>
          <b>{r.words ?? number(r.count)}</b>
          <Progress
            className="oks-in-bar"
            size="sm"
            aria-label={`${typeof r.name === "string" ? r.name : r.key}: ${number(r.count)}`}
            value={Math.max(r.count, most / 40)}
            maxValue={Math.max(most, 1)}
          />
        </li>
      ))}
    </ul>
  );
}

const csv = (name: string, lines: string[][]) => {
  const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const url = URL.createObjectURL(
    new Blob([lines.map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n"], {
      type: "text/csv",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

const SORTS = [
  { key: "views", label: "Most views" },
  { key: "fewest", label: "Fewest views" },
  { key: "rising", label: "Rising" },
  { key: "falling", label: "Falling" },
  { key: "name", label: "Name" },
];

type PageRow = PageInsight & { name: string; kind: string; [key: string]: unknown };

export function InsightsScreen({
  data,
  view,
  counting,
}: {
  data: Insights;
  view: InsightsView;
  /** Counting visitors is on (Settings › Privacy). */
  counting: boolean;
}) {
  const phone = Boolean(useFrame()?.phone);
  const [tab, setTab] = useState<InsightsView>(view);
  const days = data.days;
  const address = (d: number, v: InsightsView) =>
    `/admin/insights?days=${d}${v === "overview" ? "" : `&view=${v}`}`;
  const showTab = (v: InsightsView) => {
    setTab(v);
    // The tab is part of the address, so Back and a shared link open the same tab; the numbers are already here.
    window.history.replaceState(window.history.state, "", address(days, v));
  };

  const before = `the ${days} days before`;
  const first = data.series[0]?.day ?? "";
  const last = data.series[data.series.length - 1]?.day ?? "";
  const nothing = data.visitors.now === 0 && data.views.now === 0 && data.pages.length === 0;
  const empty = (words = "No visits counted yet. They show here from the first visitor on.") => (
    <p className="oks-in-empty">{words}</p>
  );

  // ----- Overview
  const today = data.series[data.series.length - 1];
  const todayPages = data.pages
    .map((p) => ({ p, n: p.trend[p.trend.length - 1] ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 4);
  const lead = highlights(data.pages);
  const leadNote = lead.rising
    ? (() => {
        const c = change({ now: lead.rising.views, before: lead.rising.before });
        return (
          <>
            <b>{pageName(lead.rising)}</b>
            {` had ${number(lead.rising.views)} views, `}
            {c.trend === "new"
              ? "all of them new."
              : `${c.words.replace("↑ ", "up ")} on ${before}.`}
          </>
        );
      })()
    : null;
  const sourceTotal = data.sources.reduce((s, x) => s + x.visitors, 0);
  const deviceTotal = data.devices.reduce((s, x) => s + x.visitors, 0);
  const percent = (n: number, of: number) => (of > 0 ? `${Math.round((n / of) * 100)}%` : "0%");

  const overview = (
    <div className="oks-in-tab">
      <Numbers
        label="This period"
        items={[
          {
            key: "visitors",
            label: "Visitors",
            value: number(data.visitors.now),
            now: data.visitors.now,
            before: data.visitors.before,
            note: `vs ${before}`,
          },
          {
            key: "views",
            label: "Page views",
            value: number(data.views.now),
            now: data.views.now,
            before: data.views.before,
            note:
              data.visitors.now > 0
                ? `${(data.views.now / data.visitors.now).toFixed(1)} pages per visit`
                : "pages opened",
          },
          {
            key: "search",
            label: "From search engines",
            value: number(data.fromSearch.now),
            now: data.fromSearch.now,
            before: data.fromSearch.before,
            note: "Google and others",
          },
          {
            key: "searches",
            label: "Searches on your site",
            value: number(data.siteSearch.searches.now),
            now: data.siteSearch.searches.now,
            before: data.siteSearch.searches.before,
            note: "with its search box",
          },
        ]}
      />
      <div className="oks-in-row oks-in-row-chart">
        <Panel
          id="in-chart"
          title="Visitors per day"
          sub={first ? rangeWords(first, last) : null}
          more={
            <p className="oks-in-legend" aria-hidden="true">
              <span data-series="now">This period</span>
              <span data-series="before">{`${days} days before`}</span>
            </p>
          }
        >
          <Chart
            type="area"
            height={phone ? 220 : 280}
            className="oks-in-chart"
            ariaLabel={`Visitors each day, this period and ${before}`}
            legend={false}
            palette={{ colors: ["var(--oks-chart-1)", "var(--oks-color-default-400)"] }}
            line={{ curve: "smooth", strokeWidth: 2, markers: { show: false } }}
            data={{
              categories: data.series.map((d, i) =>
                i === data.series.length - 1 ? "Today" : rangeWords(d.day, d.day).split(" to ")[0]!,
              ),
              series: [
                { id: "now", name: "This period", values: data.series.map((d) => d.visitors) },
                {
                  id: "before",
                  name: `${days} days before`,
                  values: data.series.map((d) => d.beforeVisitors),
                  isProjection: true,
                },
              ],
            }}
          />
        </Panel>
        <Panel
          id="in-today"
          className="oks-in-today"
          title={
            <span className="oks-in-today-title">
              <span className="oks-in-dot" aria-hidden="true" />
              Today
            </span>
          }
        >
          <b className="oks-in-big">{number(today?.visitors ?? 0)}</b>
          <p className="oks-in-sub">
            {today?.visitors === 1 ? "visitor so far" : "visitors so far"}
          </p>
          {todayPages.length > 0 ? (
            <ul className="oks-in-lines" aria-label="Pages opened today">
              {todayPages.map(({ p, n }) => (
                <li key={p.path}>
                  <span>{p.path === "/" ? "/ (home page)" : p.path}</span>
                  <b>{number(n)}</b>
                </li>
              ))}
            </ul>
          ) : (
            empty("No pages opened yet today.")
          )}
          {leadNote ? (
            <p className="oks-in-note">
              <Icon d={ICONS.spark} />
              <span>{leadNote}</span>
            </p>
          ) : null}
        </Panel>
      </div>
      <div className="oks-in-row oks-in-row-three">
        <Panel
          id="in-top"
          title="Most visited"
          more={
            <Button variant="link" className="oks-in-more" onPress={() => showTab("pages")}>
              All pages
            </Button>
          }
        >
          {data.pages.length === 0 ? (
            empty()
          ) : (
            <Bars
              label="Most visited"
              rows={data.pages
                .filter((p) => p.views > 0)
                .slice(0, 5)
                .map((p) => ({ key: p.path, name: pageName(p), count: p.views }))}
            />
          )}
        </Panel>
        <Panel id="in-from" title="Where visitors come from">
          {sourceTotal === 0 ? (
            empty()
          ) : (
            <Bars
              label="Where visitors come from"
              rows={data.sources.slice(0, 5).map((s) => ({
                key: `${s.kind}:${s.key}`,
                name: (
                  <>
                    <Icon
                      d={
                        s.kind === "search"
                          ? ICONS.search
                          : s.kind === "site"
                            ? ICONS.link
                            : ICONS.typed
                      }
                    />
                    {sourceName(s)}
                  </>
                ),
                count: s.visitors,
              }))}
            />
          )}
        </Panel>
        <Panel id="in-devices" title="Devices and countries">
          {deviceTotal === 0 ? (
            empty()
          ) : (
            <>
              <Bars
                label="Devices"
                rows={data.devices.map((d) => ({
                  key: d.key,
                  name: deviceName(d.key),
                  count: d.visitors,
                  words: percent(d.visitors, deviceTotal),
                }))}
              />
              {data.countries.length > 0 ? (
                <p className="oks-in-countries">
                  {data.countries.slice(0, 3).map((c) => (
                    <span key={c.key}>
                      {countryName(c.key)} <b>{percent(c.visitors, deviceTotal)}</b>
                    </span>
                  ))}
                </p>
              ) : null}
            </>
          )}
        </Panel>
      </div>
    </div>
  );

  // ----- Pages and posts
  const [find, setFind] = useState("");
  const [kind, setKind] = useState("all");
  const [sortKey, setSortKey] = useState("views");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const rows: PageRow[] = data.pages.map((p) => ({ ...p, name: pageName(p), kind: kindWord(p) }));
  const ofKind = (k: string) => rows.filter((r) => k === "all" || r.entry?.type === k);
  const needle = find.trim().toLowerCase();
  const growth = (r: PageRow) => r.views - r.before;
  const shown = ofKind(kind)
    .filter((r) => !needle || r.name.toLowerCase().includes(needle) || r.path.includes(needle))
    .sort((a, b) =>
      sortKey === "fewest"
        ? a.views - b.views
        : sortKey === "rising"
          ? growth(b) - growth(a)
          : sortKey === "falling"
            ? growth(a) - growth(b)
            : sortKey === "name"
              ? a.name.localeCompare(b.name)
              : b.views - a.views,
    );
  const lastPage = Math.max(1, Math.ceil(shown.length / pageSize));
  const onPage = Math.min(page, lastPage);
  const allViews = data.pages.reduce((s, p) => s + p.views, 0);

  const nameCell = (r: PageRow) => (
    <span className="oks-in-page">
      <b>{r.name}</b>
      <span className="oks-in-page-meta">
        <Chip size="sm" variant="soft" color={r.kind === "Post" ? "primary" : "default"}>
          {r.kind}
        </Chip>
        <span className="oks-in-path">{r.path}</span>
      </span>
    </span>
  );
  const trendCell = (r: PageRow) => {
    const c = pageChange(r);
    return (
      <span className="oks-in-trend">
        <Spark
          values={r.trend.slice(0, -1)}
          trend={c.trend}
          label={`${r.name}, views each of the last 14 days`}
        />
        <span className="oks-in-trend-words" data-trend={c.trend}>
          {c.words}
        </span>
      </span>
    );
  };
  const columns: TableColumn<PageRow>[] = [
    { key: "name", header: "Page or post", render: nameCell },
    {
      key: "views",
      header: "Views",
      align: "end",
      render: (r) => <b className="oks-in-strong">{number(r.views)}</b>,
    },
    {
      key: "before",
      header: `${days} days before`,
      align: "end",
      headerClassName: "oks-in-wide",
      cellClassName: "oks-in-wide",
      render: (r) => number(r.before),
    },
    {
      key: "share",
      header: "Share of views",
      align: "end",
      headerClassName: "oks-in-wide",
      cellClassName: "oks-in-wide",
      render: (r) => percent(r.views, allViews),
    },
    { key: "trend", header: "Last 14 days", render: trendCell },
  ];

  const pick = (
    key: string,
    icon: string,
    label: string,
    p: PageInsight | null,
    words: (p: PageInsight) => string,
  ) => (
    <Card as="section" aria-label={label} className="oks-in-pick" data-kind={key}>
      <span className="oks-in-pick-mark" aria-hidden="true">
        <Icon d={icon} />
      </span>
      <span>
        <span className="oks-in-sub">{label}</span>
        <b>{p ? pageName(p) : "Nothing yet"}</b>
        <span className="oks-in-sub">
          {p ? words(p) : "It shows here once visits are counted."}
        </span>
      </span>
    </Card>
  );

  const pages = (
    <div className="oks-in-tab">
      <div className="oks-in-picks">
        {pick("rising", ICONS.rising, "Rising fast", lead.rising, (p) =>
          p.before === 0
            ? `${number(p.views)} views, new in these ${days} days`
            : `${number(p.views)} views, ${change({ now: p.views, before: p.before }).words.replace("↑ ", "up ")} on ${before}`,
        )}
        {pick(
          "top",
          ICONS.star,
          "Most visited",
          lead.top,
          (p) => `${number(p.views)} views, ${percent(p.views, allViews)} of all page views`,
        )}
        {pick(
          "falling",
          ICONS.falling,
          "Worth a look",
          lead.falling,
          (p) =>
            `Views fell from ${number(p.before)} to ${number(p.views)}. Share it again or bring it up to date?`,
        )}
      </div>
      <div className="oks-in-bar-row">
        <TextField
          type="search"
          className="oks-in-find"
          aria-label="Search pages and posts"
          placeholder="Search pages and posts"
          startIcon={<Icon d={ICONS.search} />}
          value={find}
          onChange={(v) => {
            setFind(v);
            setPage(1);
          }}
        />
        <SegmentedControl
          aria-label="Show"
          className="oks-in-kinds"
          options={[
            {
              value: "all",
              label: (
                <span>
                  All <small>{ofKind("all").length}</small>
                </span>
              ),
            },
            {
              value: "page",
              label: (
                <span>
                  Pages <small>{ofKind("page").length}</small>
                </span>
              ),
            },
            {
              value: "post",
              label: (
                <span>
                  Posts <small>{ofKind("post").length}</small>
                </span>
              ),
            },
          ]}
          value={kind}
          onChange={(v) => {
            setKind(String(v));
            setPage(1);
          }}
        />
        <span className="oks-in-bar-end">
          <ListFilter
            label="Sort"
            all={SORTS[0]!.label}
            sayAll
            end
            icon={<Icon d={ICONS.sort} />}
            choices={SORTS.slice(1).map((s) => ({ value: s.key, label: s.label }))}
            value={sortKey === "views" ? "" : sortKey}
            onChange={(v) => setSortKey(v || "views")}
          />
          {phone ? null : (
            <Button
              variant="bordered"
              startContent={<Icon d={ICONS.export} />}
              onPress={() =>
                csv("insights-pages.csv", [
                  ["Page or post", "Address", "Kind", "Views", `${days} days before`],
                  ...shown.map((r) => [r.name, r.path, r.kind, String(r.views), String(r.before)]),
                ])
              }
            >
              Download
            </Button>
          )}
        </span>
      </div>
      <Card className="oks-in-list">
        <ListTable
          label="Pages and posts by views"
          rows={shown.slice((onPage - 1) * pageSize, onPage * pageSize)}
          getRowKey={(r) => r.path}
          selectable={false}
          columns={columns}
          paged={{
            total: shown.length,
            page: onPage,
            onPageChange: setPage,
            pageSize,
            onPageSizeChange: (size) => {
              setPageSize(size);
              setPage(1);
            },
          }}
          unit={shown.length === 1 ? "page" : "pages"}
          phoneCard={(r) => ({
            title: nameCell(r),
            meta: (
              <span className="oks-in-phone-row">
                <span className="oks-in-phone-views">
                  <b>{number(r.views)}</b> views
                </span>
                {trendCell(r)}
              </span>
            ),
          })}
        />
      </Card>
      <p className="oks-in-foot">
        <Icon d={ICONS.info} />
        <span>
          A view is a page opened once. Counted without cookies, so nobody is followed from page to
          page or day to day.
        </span>
      </p>
    </div>
  );

  // ----- Search (the site's own search box)
  const s = data.siteSearch;
  const noneFound = s.terms
    .filter((t) => t.noResults > 0)
    .sort((a, b) => b.noResults - a.noResults);
  const nothingFound = s.terms.reduce((n, t) => n + t.noResults, 0);
  const allSearches = s.terms.reduce((n, t) => n + t.searches, 0);
  const [termPage, setTermPage] = useState(1);
  const [termSize, setTermSize] = useState(10);
  type TermRow = { term: string; searches: number; noResults: number; [key: string]: unknown };
  const termLast = Math.max(1, Math.ceil(s.terms.length / termSize));
  const termOn = Math.min(termPage, termLast);
  const foundCell = (t: TermRow) =>
    t.noResults > 0 ? (
      <Chip size="sm" variant="soft" color="warning">
        {`${number(t.noResults)} found nothing`}
      </Chip>
    ) : (
      <span className="oks-in-muted">Found pages</span>
    );
  const termColumns: TableColumn<TermRow>[] = [
    { key: "term", header: "Search", render: (t) => <b className="oks-in-term">{t.term}</b> },
    {
      key: "searches",
      header: "Searches",
      align: "end",
      render: (t) => <b className="oks-in-strong">{number(t.searches)}</b>,
    },
    {
      key: "share",
      header: "Share",
      align: "end",
      headerClassName: "oks-in-wide",
      cellClassName: "oks-in-wide",
      render: (t) => percent(t.searches, allSearches),
    },
    { key: "found", header: "What they found", render: foundCell },
  ];
  const engines = data.sources.filter((x) => x.kind === "search");

  const search = (
    <div className="oks-in-tab">
      <Card as="section" aria-label="About these numbers" className="oks-in-about">
        <span className="oks-in-pick-mark" aria-hidden="true">
          <Icon d={ICONS.search} />
        </span>
        <span>
          <b>Searches on your site</b>
          <span className="oks-in-sub">
            {`What people typed in your site's search box${s.days < days ? `, the last ${s.days} days` : ""}. Only the words and the day are kept, for 90 days.`}
          </span>
        </span>
      </Card>
      <Numbers
        label="Searches this period"
        items={[
          {
            key: "searches",
            label: "Searches",
            value: number(s.searches.now),
            now: s.searches.now,
            before: s.searches.before,
            note: `vs ${before}`,
          },
          {
            key: "words",
            label: "Different words",
            value: number(s.terms.length),
            note: "searched for",
          },
          {
            key: "none",
            label: "Found nothing",
            value: number(nothingFound),
            note: "no page found",
          },
          {
            key: "found",
            label: "Found a page",
            value: percent(allSearches - nothingFound, allSearches),
            note: "of all searches",
          },
        ]}
      />
      <div className="oks-in-row oks-in-row-search">
        <Panel
          id="in-terms"
          title="What people searched"
          sub="Most searched first"
          className="oks-in-table-card"
        >
          {s.terms.length === 0 ? (
            empty("No searches yet. They show here once people use your site's search box.")
          ) : (
            <ListTable
              label="What people searched"
              rows={s.terms.slice((termOn - 1) * termSize, termOn * termSize) as TermRow[]}
              getRowKey={(t) => t.term}
              selectable={false}
              columns={termColumns}
              paged={{
                total: s.terms.length,
                page: termOn,
                onPageChange: setTermPage,
                pageSize: termSize,
                onPageSizeChange: (size) => {
                  setTermSize(size);
                  setTermPage(1);
                },
              }}
              unit={s.terms.length === 1 ? "search" : "searches"}
              phoneCard={(t) => ({
                title: <b className="oks-in-term">{t.term}</b>,
                meta: `${number(t.searches)} ${t.searches === 1 ? "search" : "searches"}`,
                end: foundCell(t),
              })}
            />
          )}
        </Panel>
        <div className="oks-in-side">
          <Panel id="in-none" title="Found nothing" sub="Words your site has no page for yet">
            {noneFound.length === 0 ? (
              empty("Every search found something.")
            ) : (
              <>
                <ul
                  className="oks-in-lines oks-in-missing"
                  aria-label="Searches that found nothing"
                >
                  {noneFound.slice(0, 4).map((t) => (
                    <li key={t.term}>
                      <span>
                        <b>{t.term}</b>
                        <small>{`${number(t.noResults)} ${t.noResults === 1 ? "search" : "searches"} found nothing`}</small>
                      </span>
                      <Button variant="link" className="oks-in-more" href="/admin/pages/new">
                        Write a page
                      </Button>
                    </li>
                  ))}
                </ul>
                <p className="oks-in-tip">
                  <Icon d={ICONS.spark} />
                  <span>
                    Use these words in a page title and its first lines, so the search finds it.
                  </span>
                </p>
              </>
            )}
          </Panel>
          <Panel id="in-engines" title="From search engines" sub="Visitors who came from a search">
            {engines.length === 0 ? (
              empty("No visitors from search engines yet.")
            ) : (
              <Bars
                label="From search engines"
                rows={engines.map((e) => ({ key: e.key, name: e.key, count: e.visitors }))}
              />
            )}
          </Panel>
        </div>
      </div>
    </div>
  );

  const panels: Record<InsightsView, ReactNode> = { overview, pages, search };

  return (
    <div className="oks-insights">
      <ScreenHead
        title="Insights"
        subtitle="Who visits your site and what they read."
        actions={
          <Dropdown placement="bottom-end">
            <DropdownTrigger>
              <Button
                variant="bordered"
                className="oks-in-range"
                startContent={<Icon d={ICONS.calendar} />}
                endContent={<Icon d={ICONS.down} />}
              >
                {`Last ${days} days`}
              </Button>
            </DropdownTrigger>
            <DropdownMenu
              aria-label="Time range"
              selectionMode="single"
              selectedKeys={new Set([String(days)])}
              onAction={(key) => adminMove(address(Number(key), tab))}
            >
              {RANGES.map((r) => (
                <DropdownItem key={String(r)}>{`Last ${r} days`}</DropdownItem>
              ))}
            </DropdownMenu>
          </Dropdown>
        }
      />
      <div className="oks-in-privacy">
        <Chip size="sm" variant="soft" color="success" startContent={<Icon d={ICONS.shield} />}>
          No cookies, so no cookie banner
        </Chip>
      </div>
      {counting ? null : (
        <Alert
          color="warning"
          title="Counting visitors is switched off"
          description={
            <>
              Nothing new is added. <a href="/admin/settings/privacy">Turn it on in Privacy</a>
            </>
          }
        />
      )}
      {nothing && counting ? (
        <Alert
          color="primary"
          title="No visits counted yet"
          description="Numbers show here from the first visitor on. Visits by people signed in to this admin are not counted."
        />
      ) : null}
      <Tabs
        aria-label="Insights"
        variant="underlined"
        color="primary"
        className="oks-in-tabs"
        selectedKey={tab}
        onSelectionChange={(key) => showTab(String(key) as InsightsView)}
      >
        {VIEWS.map((v) => (
          <Tab key={v.key} title={v.label}>
            {tab === v.key ? panels[v.key] : null}
          </Tab>
        ))}
      </Tabs>
    </div>
  );
}
