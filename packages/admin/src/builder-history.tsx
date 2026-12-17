// The page builder's History (step 336, board builder-history): the saved versions of the page, and the changes made
// since the builder was opened. A saved version is shown on the page, read only, with what has changed since marked.
import type { Block } from "@oks-page/content-safety";
import { Button, SegmentedControl } from "oks-ui";
import { useEffect, useState } from "react";

/** A saved version, as the list of versions gives it. */
export interface SavedVersion {
  id: string;
  createdAt: string;
  authorName: string;
  /** The page's status in that version: "published", "draft", "scheduled"... */
  status: string;
  summary: string;
}

/** A saved version with its blocks, to show on the page. */
export interface VersionBlocks {
  id: string;
  createdAt: string;
  authorName: string;
  status: string;
  blocks: Block[];
}

/** What the screen gives the builder to read the saved versions of the page. */
export interface HistoryServices {
  list: () => Promise<SavedVersion[] | null>;
  read: (id: string) => Promise<VersionBlocks | null>;
  /** Said when there is no version yet (default: about saves). */
  emptyWords?: string;
  /** The line under the list, on how long versions are kept (default: about saves). */
  footWords?: string;
}

/** One change made since the builder was opened. */
export interface SessionStep {
  label: string;
  at: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const timeOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Today, 09:40", "Yesterday, 18:20", "14 Dec, 11:05" (with the year when it is another year). */
export function whenWords(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days === 0) return `Today, ${timeOf(d)}`;
  if (days === 1) return `Yesterday, ${timeOf(d)}`;
  const year = d.getFullYear() === now.getFullYear() ? "" : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year}, ${timeOf(d)}`;
}

/** "Published by Rosa", "Saved by Marta", "First published". */
export function versionWords(v: SavedVersion, oldest: boolean): string {
  const published = v.status === "published";
  if (oldest && v.summary === "First save") return published ? "First published" : "First saved";
  const who = v.authorName ? ` by ${v.authorName}` : "";
  return `${published ? "Published" : "Saved"}${who}`;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * What has changed in each block of an older version since then: the old version is shown and each block that is not the
 * same now is marked. Blocks added since cannot be shown on the old version; they are counted.
 */
export function changeMarks(
  old: Block[],
  now: Block[],
): { marks: Record<string, string>; added: number } {
  const nowById = new Map<string, Block>();
  const oldIds = new Set<string>();
  const index = (list: Block[], into: (b: Block) => void) => {
    for (const b of list) {
      into(b);
      index(b.children ?? [], into);
    }
  };
  index(now, (b) => nowById.set(b.id, b));
  index(old, (b) => oldIds.add(b.id));
  const marks: Record<string, string> = {};
  index(old, (b) => {
    const n = nowById.get(b.id);
    if (!n) {
      marks[b.id] = "Not there now";
      return;
    }
    if (n.type !== b.type) {
      marks[b.id] = "Changed";
      return;
    }
    const { style: oldStyle, ...oldProps } = (b.props ?? {}) as Record<string, unknown>;
    const { style: nowStyle, ...nowProps } = (n.props ?? {}) as Record<string, unknown>;
    const text = !same(b.content, n.content);
    const settings = !same(oldProps, nowProps);
    const style = !same(oldStyle, nowStyle);
    if (!text && !settings && !style) return;
    marks[b.id] =
      text && !settings && !style
        ? "Text changed"
        : style && !text && !settings
          ? "Style changed"
          : "Changed";
  });
  let added = 0;
  for (const id of nowById.keys()) if (!oldIds.has(id)) added += 1;
  return { marks, added };
}

function ClockIcon() {
  return (
    <svg className="oks-his-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7M3 4v4h4M12 8v4l3 2" />
    </svg>
  );
}

/** The bar over the page while an old version is shown. */
export function ViewingBanner({
  when,
  onBack,
  onRestore,
}: {
  when: string;
  onBack: () => void;
  onRestore: () => void;
}) {
  return (
    <div className="oks-his-banner" role="status">
      <ClockIcon />
      <span className="oks-his-banner-words">
        <strong>{`Looking at ${when}`}</strong>
        <small>Changes since then are marked.</small>
      </span>
      <Button variant="bordered" onPress={onBack}>
        Back to editing
      </Button>
      <Button color="primary" onPress={onRestore}>
        Restore this version
      </Button>
    </div>
  );
}

export interface HistoryWindowProps {
  services: HistoryServices;
  /** The page's status now ("published", "draft"...). */
  nowStatus: string;
  steps: SessionStep[];
  /** The version shown on the page, and how many of its blocks are marked. */
  viewing: { id: string; changes: number } | null;
  onView: (version: SavedVersion) => void;
  onNow: () => void;
  /** Undoes back to just before the change with this number (0 = the first change of the session). */
  onStep: (index: number) => void;
  onClose: () => void;
}

/** The History window, where the Structure window sits. */
export function HistoryWindow(props: HistoryWindowProps) {
  const [tab, setTab] = useState<"versions" | "session">("versions");
  const [versions, setVersions] = useState<SavedVersion[] | null | "loading">("loading");
  const { services } = props;
  useEffect(() => {
    let on = true;
    void services.list().then((list) => on && setVersions(list));
    return () => {
      on = false;
    };
  }, [services]);
  const nowLine =
    props.nowStatus === "published"
      ? "On the site · with your changes"
      : props.nowStatus === "scheduled"
        ? "Scheduled · with your changes"
        : "Draft · not published";
  return (
    <div className="oks-his" role="dialog" aria-label="History">
      <header>
        <h3>History</h3>
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          aria-label="Close History"
          onPress={props.onClose}
        >
          <svg className="oks-his-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </Button>
      </header>
      <div className="oks-his-tabs">
        <SegmentedControl
          aria-label="What to show"
          size="sm"
          fullWidth
          options={[
            { value: "versions", label: "Versions" },
            { value: "session", label: "This session" },
          ]}
          value={tab}
          onChange={(value) => setTab(value as "versions" | "session")}
        />
      </div>
      {tab === "versions" ? (
        <>
          <ul className="oks-his-list" aria-label="Saved versions">
            <li>
              <Button
                variant="ghost"
                className="oks-his-row"
                aria-current={props.viewing ? undefined : "true"}
                onPress={props.onNow}
              >
                <i aria-hidden="true" />
                <span className="oks-his-words">
                  <b>Now</b>
                  <small>{nowLine}</small>
                </span>
              </Button>
            </li>
            {versions === "loading" ? (
              <li className="oks-his-quiet">Looking for saved versions…</li>
            ) : versions === null ? (
              <li className="oks-his-quiet">
                The saved versions could not be read. Try again later.
              </li>
            ) : versions.length === 0 ? (
              <li className="oks-his-quiet">
                {services.emptyWords ?? "Nothing saved yet. Each save adds a version here."}
              </li>
            ) : (
              versions.map((v, i) => {
                const on = props.viewing?.id === v.id;
                return (
                  <li key={v.id}>
                    <Button
                      variant="ghost"
                      className="oks-his-row"
                      aria-current={on ? "true" : undefined}
                      onPress={() => props.onView(v)}
                    >
                      <i aria-hidden="true" />
                      <span className="oks-his-words">
                        <b>{whenWords(v.createdAt)}</b>
                        <small>{versionWords(v, i === versions.length - 1)}</small>
                      </span>
                      {on && props.viewing ? (
                        <em>
                          {props.viewing.changes === 1
                            ? "1 change"
                            : `${props.viewing.changes} changes`}
                        </em>
                      ) : null}
                    </Button>
                  </li>
                );
              })
            )}
          </ul>
          <p className="oks-his-foot">
            {services.footWords ??
              "Every save is kept for 30 days, and the last 25 are always kept."}
          </p>
        </>
      ) : (
        <>
          <ul className="oks-his-list" aria-label="Changes since you opened the page">
            {props.steps.length === 0 ? (
              <li className="oks-his-quiet">No changes yet since you opened the page.</li>
            ) : (
              props.steps
                .map((s, i) => ({ s, i }))
                .reverse()
                .map(({ s, i }) => (
                  <li key={`${i}-${s.at}`}>
                    <Button variant="ghost" className="oks-his-row" onPress={() => props.onStep(i)}>
                      <i aria-hidden="true" />
                      <span className="oks-his-words">
                        <b>{s.label}</b>
                        <small>{timeOf(new Date(s.at))}</small>
                      </span>
                    </Button>
                  </li>
                ))
            )}
          </ul>
          <p className="oks-his-foot">
            Choosing a change undoes it and everything after it. Redo brings them back.
          </p>
        </>
      )}
    </div>
  );
}
