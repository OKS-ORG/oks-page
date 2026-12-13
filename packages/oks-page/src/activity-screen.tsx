"use client";
// Settings › Activity log (settings-activity.html): who changed what, and when. Find in the log, filter by person, kind
// and time, open a line for its details, and download what the filters show. Every change asks the server again, so
// no click reloads the page.
import type { ActivityLine, ActivityPage } from "@oks-page/core";
import { Alert, Button, SelectField, TextField } from "oks-ui";
import { useEffect, useRef, useState } from "react";
import { request } from "./admin-request";
import { MARKS } from "./settings-rows";

const KINDS = [
  "Content",
  "People",
  "Security",
  "Plugins",
  "Backups",
  "Emails",
  "Privacy",
  "Settings",
];
const DAYS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "0", label: "Everything kept" },
];
const MARK_OF: Record<string, { mark: keyof typeof MARKS; tone: string }> = {
  Content: { mark: "pencil", tone: "info" },
  People: { mark: "people", tone: "warning" },
  Security: { mark: "lock", tone: "warning" },
  Plugins: { mark: "plug", tone: "neutral" },
  Backups: { mark: "data", tone: "success" },
  Emails: { mark: "mail", tone: "neutral" },
  Privacy: { mark: "key", tone: "neutral" },
  Settings: { mark: "list", tone: "neutral" },
};

const when = (at: number) =>
  new Date(at).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export interface ActivityFilters {
  who: string;
  kind: string;
  days: string;
  find: string;
  page: number;
}

const queryOf = (f: ActivityFilters) =>
  new URLSearchParams({
    who: f.who,
    kind: f.kind,
    days: f.days,
    find: f.find,
    page: String(f.page),
  }).toString();

export function ActivityScreen({ initial }: { initial: ActivityPage }) {
  const [data, setData] = useState(initial);
  const [filters, setFilters] = useState<ActivityFilters>({
    who: "",
    kind: "",
    days: "30",
    find: "",
    page: 1,
  });
  const [open, setOpen] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    let gone = false;
    const timer = setTimeout(
      async () => {
        setBusy(true);
        const answer = await request<ActivityPage>(`/api/admin/activity?${queryOf(filters)}`, {
          fallback: "The log could not be read. Try again.",
        });
        if (gone) return;
        setBusy(false);
        if (!answer.ok || !answer.body) return setProblem(answer.message);
        setProblem("");
        setData(answer.body);
      },
      filters.find ? 250 : 0,
    );
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [filters]);

  const change = (part: Partial<ActivityFilters>) =>
    setFilters((f) => ({ ...f, page: 1, ...part }));

  return (
    <div className="oks-set-form oks-activity">
      <Alert
        color="primary"
        variant="soft"
        title="Who changed what, and when"
        description="Only administrators see this. Entries are kept as long as Settings › Privacy says."
      />
      {problem ? <Alert color="danger" title="Not shown" description={problem} /> : null}
      <section className="oks-set-card oks-activity-card" aria-label="Activity">
        <div className="oks-activity-tools" role="search">
          <div className="oks-activity-find">
            <TextField
              type="search"
              aria-label="Find in the log"
              placeholder="Find in the log"
              autoComplete="off"
              value={filters.find}
              onChange={(find) => change({ find })}
              startIcon={<span className="oks-activity-icon">{MARKS.search}</span>}
            />
          </div>
          <div className="oks-activity-pick">
            <SelectField
              native
              aria-label="Person"
              placeholderOption={null}
              value={filters.who}
              onChange={(who) => change({ who: String(who) })}
              options={[
                { value: "", label: "Everyone" },
                ...data.people.map((p) => ({ value: p.id, label: p.name })),
              ]}
            />
          </div>
          <div className="oks-activity-pick">
            <SelectField
              native
              aria-label="Kind"
              placeholderOption={null}
              value={filters.kind}
              onChange={(kind) => change({ kind: String(kind) })}
              options={[
                { value: "", label: "All kinds" },
                ...KINDS.map((k) => ({ value: k, label: k })),
              ]}
            />
          </div>
          <div className="oks-activity-pick">
            <SelectField
              native
              aria-label="Time"
              placeholderOption={null}
              value={filters.days}
              onChange={(days) => change({ days: String(days) })}
              options={DAYS}
            />
          </div>
          <Button
            className="oks-activity-download"
            variant="bordered"
            href={`/api/admin/activity?${queryOf(filters)}&format=csv`}
            download
            startContent={<span className="oks-activity-icon">{MARKS.download}</span>}
          >
            Download
          </Button>
        </div>
        <div className="oks-set-list" aria-busy={busy}>
          {data.lines.length === 0 ? (
            <p className="oks-set-empty">
              {filters.find || filters.who || filters.kind
                ? "Nothing in the log matches. Try other filters."
                : "Nothing was changed in this time."}
            </p>
          ) : (
            <ul aria-label="Activity log">
              {data.lines.map((l) => (
                <Line
                  key={l.id}
                  line={l}
                  open={open === l.id}
                  toggle={() => setOpen(open === l.id ? "" : l.id)}
                />
              ))}
            </ul>
          )}
          {data.pages > 1 ? (
            <nav className="oks-set-pages" aria-label="Pages of the activity log">
              <Button
                variant="ghost"
                size="sm"
                isDisabled={data.page === 1}
                onPress={() => setFilters((f) => ({ ...f, page: data.page - 1 }))}
              >
                ‹ Previous
              </Button>
              <span>{`Page ${data.page} of ${data.pages}`}</span>
              <Button
                variant="ghost"
                size="sm"
                isDisabled={data.page === data.pages}
                onPress={() => setFilters((f) => ({ ...f, page: data.page + 1 }))}
              >
                Next ›
              </Button>
            </nav>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function Line({ line, open, toggle }: { line: ActivityLine; open: boolean; toggle: () => void }) {
  const look = MARK_OF[line.kind] ?? MARK_OF["Settings"]!;
  const panel = `activity-${line.id}`;
  return (
    <li className="oks-set-item oks-activity-line" data-open={open}>
      <span className="oks-set-mark" data-tone={look.tone} aria-hidden="true">
        {MARKS[look.mark]}
      </span>
      <span className="oks-set-item-words">
        <b>{line.what}</b>
        <span>{`${line.who} · ${line.kind} · ${when(line.at)}`}</span>
      </span>
      <span className="oks-set-item-end">
        <Button
          isIconOnly
          variant="bordered"
          size="sm"
          aria-expanded={open}
          aria-controls={panel}
          aria-label={`Details: ${line.what}`}
          onPress={toggle}
        >
          <span className="oks-activity-chevron">{MARKS.chevron}</span>
        </Button>
      </span>
      {open ? (
        <dl id={panel} className="oks-activity-details">
          <dt>When</dt>
          <dd>{new Date(line.at).toLocaleString("en-GB")}</dd>
          <dt>Who</dt>
          <dd>{line.who}</dd>
          {line.details.map((d, i) => (
            <div key={i} className="oks-activity-pair">
              <dt>{d.label}</dt>
              <dd>{d.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </li>
  );
}
