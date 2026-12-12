"use client";
// The Inbox as the approved boards (inbox-comments.html, inbox-forms.html): two tabs, Comments and Form replies. Each has
// the list on the left (views with counts, search, one post or one form, a box to tick each, the ticked ones decided on
// together) and the one chosen on the right (its whole text, what can be done with it, and for a comment the reply).
import type { CommentHold, CommentStatus, CommentedEntry, ListedComment } from "@oks-page/core";
import { Modal, ScreenHead, useFrame } from "@oks-page/admin";
import {
  Alert,
  Avatar,
  Button,
  Checkbox,
  Chip,
  EmptyState,
  SegmentedControl,
  SelectField,
  Tab,
  Tabs,
  TextAreaField,
  TextField,
} from "oks-ui";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { request } from "./admin-request";
import { whenSent, whyHeld } from "./comment-words";
import { EditorIcon, type EditorIconName } from "./editor-icons";
import type { FormReply, ReplyStatus } from "./inbox-replies";
import { useInBrowser } from "./time-format";

/* ---------- shared ---------- */

/** The time now; times are only written once the page is in the browser (useInBrowser). */
const nowMs = () => Date.now();

/** "12 min", "3 h", "Yesterday", "2 Dec": how long ago, short, as a list shows it. */
function ago(then: number, now: number, timeZone: string | undefined): string {
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "Now";
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h`;
  const day = (ms: number) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).format(ms);
  if (day(then) === day(now - 86_400_000)) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short" }).format(
    then,
  );
}

function When({ ms, timeZone }: { ms: number; timeZone: string | null }) {
  const inBrowser = useInBrowser();
  const zone = timeZone ?? undefined;
  return (
    <time
      dateTime={new Date(ms).toISOString()}
      title={inBrowser ? whenSent(ms, nowMs(), zone) : undefined}
    >
      {inBrowser ? ago(ms, nowMs(), zone) : ""}
    </time>
  );
}

/** A soft colour per person, the same every time for the same name. */
const TONES = ["warning", "success", "primary", "secondary", "info", "danger"] as const;
const toneOf = (name: string) =>
  TONES[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % TONES.length]!;

const face = (name: string) => (
  // The name beside it says who: the picture is not read out.
  <span className="oks-ib-face" aria-hidden="true">
    <Avatar size="md" name={name || "?"} color={toneOf(name)} colorDepth={100} />
  </span>
);

/** "‹ Previous · Page 1 of 6 · Next ›": the end of every list (the CLAUDE.md rule for phones, the same on every width). */
function Pager({
  page,
  pages,
  label,
  onPage,
}: {
  page: number;
  pages: number;
  label: string;
  onPage: (page: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <nav className="oks-ib-pager" aria-label={label}>
      <Button size="sm" variant="ghost" isDisabled={page <= 1} onPress={() => onPage(page - 1)}>
        ‹ Previous
      </Button>
      <span>{`Page ${page} of ${pages}`}</span>
      <Button size="sm" variant="ghost" isDisabled={page >= pages} onPress={() => onPage(page + 1)}>
        Next ›
      </Button>
    </nav>
  );
}

/** Previous and next in the list, at the top of the chosen item. */
function Stepper({
  ids,
  current,
  onPick,
  what,
  menu,
}: {
  ids: string[];
  current: string;
  onPick: (id: string) => void;
  what: string;
  menu?: ReactNode;
}) {
  const at = ids.indexOf(current);
  return (
    <div className="oks-ib-step">
      <Button
        isIconOnly
        size="sm"
        variant="ghost"
        aria-label={`Previous ${what}`}
        isDisabled={at <= 0}
        onPress={() => onPick(ids[at - 1]!)}
      >
        <EditorIcon name="up" />
      </Button>
      <Button
        isIconOnly
        size="sm"
        variant="ghost"
        aria-label={`Next ${what}`}
        isDisabled={at < 0 || at >= ids.length - 1}
        onPress={() => onPick(ids[at + 1]!)}
      >
        <EditorIcon name="down" />
      </Button>
      {menu}
    </div>
  );
}

/** Waits a little after typing before asking the server again. */
function useSoon(value: string, run: (value: string) => void) {
  const first = useRef(true);
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => latest.current(value), 300);
    return () => clearTimeout(timer);
  }, [value]);
}

/* ---------- comments ---------- */

const VIEWS: { status: CommentStatus; label: string; word: string }[] = [
  { status: "pending", label: "Waiting", word: "waiting" },
  { status: "approved", label: "Approved", word: "approved" },
  { status: "spam", label: "Spam", word: "in spam" },
  { status: "trash", label: "Bin", word: "in the bin" },
];

type Action = "approve" | "spam" | "trash" | "restore" | "delete";

/** What is said once it is done, for one comment and for several. */
const DONE: Record<Action, [string, (n: number) => string]> = {
  approve: ["The comment is approved and shows on the post.", (n) => `${n} comments approved.`],
  spam: ["Marked as spam.", (n) => `${n} comments marked as spam.`],
  trash: ["Moved to the bin.", (n) => `${n} comments moved to the bin.`],
  restore: ["Back in the waiting list.", (n) => `${n} comments back in the waiting list.`],
  delete: ["Deleted for good.", (n) => `${n} comments deleted for good.`],
};

/** What can be done with a comment in each view. */
const OFFERED: Record<
  CommentStatus,
  { action: Action; label: string; icon: EditorIconName; danger?: boolean }[]
> = {
  pending: [
    { action: "approve", label: "Approve", icon: "ok" },
    { action: "spam", label: "Spam", icon: "block" },
    { action: "trash", label: "Delete", icon: "trash", danger: true },
  ],
  approved: [
    { action: "spam", label: "Spam", icon: "block" },
    { action: "trash", label: "Delete", icon: "trash", danger: true },
  ],
  spam: [
    { action: "restore", label: "Not spam", icon: "undo" },
    { action: "trash", label: "Delete", icon: "trash", danger: true },
  ],
  trash: [
    { action: "restore", label: "Restore", icon: "undo" },
    { action: "delete", label: "Delete for good", icon: "trash", danger: true },
  ],
};

const STATE: Record<
  CommentStatus,
  { word: string; color: "warning" | "success" | "danger" | "default" }
> = {
  pending: { word: "Waiting for approval", color: "warning" },
  approved: { word: "Approved", color: "success" },
  spam: { word: "Spam", color: "danger" },
  trash: { word: "In the bin", color: "default" },
};

export interface Listing {
  comments: ListedComment[];
  counts: Record<CommentStatus, number>;
  /** How many match the search and the post. */
  found: number;
  /** Which page of the view this is, from 1. */
  page: number;
  entries: CommentedEntry[];
}

/** The comments on a page of a view (core, COMMENT_PAGE_SIZE). */
const PAGE_SIZE = 50;

function CommentsTab({
  enabled,
  hold,
  initial,
  canSwitch,
  siteName,
  timeZone,
  onCount,
}: {
  enabled: boolean;
  hold: CommentHold;
  initial: Listing;
  canSwitch: boolean;
  siteName: string;
  timeZone: string | null;
  onCount: (waiting: number) => void;
}) {
  const [status, setStatus] = useState<CommentStatus>("pending");
  const [listing, setListing] = useState(initial);
  const [words, setWords] = useState("");
  const [entry, setEntry] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [reply, setReply] = useState("");
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const phone = Boolean(useFrame()?.phone);
  const view = VIEWS.find((v) => v.status === status)!;
  const current =
    listing.comments.find((c) => c.id === chosen) ?? (phone ? undefined : listing.comments[0]);
  const marked = ticked.filter((id) => listing.comments.some((c) => c.id === id));

  async function show(
    next: CommentStatus,
    page = 1,
    find: { q?: string; entry?: string } = {},
  ): Promise<void> {
    const q = find.q ?? words;
    const e = find.entry ?? entry;
    const answer = await request<Listing>(
      `/api/admin/comments?status=${next}&page=${page}&q=${encodeURIComponent(q)}&entry=${encodeURIComponent(e)}`,
      { fallback: "The comments could not be loaded." },
    );
    const body = answer.body;
    if (!answer.ok || !body?.comments) {
      setProblem(answer.message || "The comments could not be loaded.");
      return;
    }
    setStatus(next);
    setListing({
      comments: body.comments,
      counts: body.counts,
      found: body.found ?? body.counts[next],
      page: body.page ?? 1,
      entries: body.entries ?? [],
    });
    onCount(body.counts.pending);
    setTicked([]);
    setReply("");
  }

  useSoon(words, (q) => void show(status, 1, { q }));

  async function send(body: Record<string, unknown>): Promise<boolean> {
    const answer = await request("/api/admin/comments", {
      method: "PATCH",
      json: body,
      fallback: "That did not work.",
    });
    if (answer.ok) return true;
    setProblem(answer.message);
    return false;
  }

  /** Does one thing to each of these comments, then shows the list again. */
  async function act(ids: string[], action: Action) {
    setProblem(null);
    setNote("");
    setBusy(true);
    let done = 0;
    for (const id of ids) {
      if (!(await send({ id, action }))) break;
      done++;
    }
    setDeleting(null);
    if (done > 0) setNote(done === 1 ? DONE[action][0] : DONE[action][1](done));
    // The same page again: the server gives the last one when fewer are left.
    await show(status, listing.page);
    // The menu's count of waiting comments is drawn with the page: ask for it again.
    router.refresh();
    setBusy(false);
  }

  async function sendReply(id: string) {
    setProblem(null);
    setNote("");
    setBusy(true);
    if (await send({ id, action: "reply", content: reply })) {
      setNote(
        status === "pending"
          ? "The comment is approved and your reply shows under it."
          : "Your reply shows under the comment.",
      );
      await show(status, listing.page);
      router.refresh();
    }
    setBusy(false);
  }

  const press = (ids: string[], action: Action) =>
    action === "delete" ? setDeleting(ids) : void act(ids, action);
  const narrowed = words.trim() !== "" || entry !== "";

  const list = (
    <section className="oks-ib-list" aria-label="Comments list">
      <div className="oks-ib-tools">
        <SegmentedControl
          aria-label="Show comments that are"
          className="oks-ib-views"
          options={VIEWS.map((v) => ({
            value: v.status,
            label: (
              <span className="oks-ib-view" aria-label={`${v.label} ${listing.counts[v.status]}`}>
                {v.label}
                {listing.counts[v.status] > 0 ? (
                  <span className="oks-ib-count">{listing.counts[v.status]}</span>
                ) : null}
              </span>
            ),
          }))}
          value={status}
          onChange={(value) => void show(value as CommentStatus, 1)}
        />
        <div className="oks-ib-find">
          <TextField
            aria-label="Search comments"
            placeholder="Search comments…"
            startIcon={<EditorIcon name="search" />}
            value={words}
            onChange={setWords}
          />
          <SelectField
            native
            placeholderOption={null}
            aria-label="Which post"
            className="oks-ib-which"
            value={entry}
            onChange={(value) => {
              setEntry(String(value));
              void show(status, 1, { entry: String(value) });
            }}
            options={[
              { value: "", label: "All posts" },
              ...listing.entries.map((e) => ({ value: e.id, label: e.title })),
            ]}
          />
        </div>
      </div>
      {listing.comments.length === 0 ? (
        <EmptyState
          title={narrowed ? "No comment matches." : "No comments here."}
          description={
            narrowed
              ? "Try other words, or All posts."
              : status === "pending"
                ? enabled
                  ? "New comments that wait for your answer come here."
                  : "Comments are off, so no new ones come in."
                : "Choose another view above to see the other comments."
          }
        />
      ) : (
        <>
          <div className="oks-ib-bulk" data-on={marked.length > 0 ? "" : undefined}>
            <Checkbox
              label={marked.length > 0 ? `${marked.length} selected` : "Select all"}
              aria-label="Select all"
              checked={marked.length === listing.comments.length}
              isIndeterminate={marked.length > 0 && marked.length < listing.comments.length}
              onChange={(all) => setTicked(all ? listing.comments.map((c) => c.id) : [])}
            />
            {marked.length > 0 ? (
              <span className="oks-ib-bulk-actions" role="group" aria-label="The selected comments">
                {OFFERED[status].map((o) => (
                  <Button
                    key={o.action}
                    size="sm"
                    variant="ghost"
                    color={o.danger ? "danger" : "primary"}
                    aria-label={`${o.label} selected`}
                    isDisabled={busy}
                    onPress={() => press(marked, o.action)}
                  >
                    {o.label}
                  </Button>
                ))}
              </span>
            ) : (
              <span className="oks-ib-shown">{`${listing.found} ${view.word}`}</span>
            )}
          </div>
          <ul aria-label="Comments" className="oks-ib-rows">
            {listing.comments.map((c) => (
              <li
                key={c.id}
                className="oks-ib-row"
                data-current={c.id === current?.id ? "" : undefined}
              >
                <Checkbox
                  aria-label={`Select the comment by ${c.name}`}
                  checked={marked.includes(c.id)}
                  onChange={(on) =>
                    setTicked(on ? [...marked, c.id] : marked.filter((id) => id !== c.id))
                  }
                />
                {face(c.name)}
                <Button
                  variant="ghost"
                  className="oks-ib-pick"
                  aria-current={c.id === current?.id}
                  onPress={() => {
                    setChosen(c.id);
                    setReply("");
                  }}
                >
                  <span className="oks-ib-pick-top">
                    <b>{c.name}</b>
                    {c.links >= 2 ? (
                      <Chip size="sm" variant="soft" color="warning">{`${c.links} links`}</Chip>
                    ) : null}
                    {c.byAuthor ? (
                      <Chip size="sm" variant="soft" color="primary">
                        Author
                      </Chip>
                    ) : null}
                    <span className="oks-ib-when">
                      <When ms={Date.parse(c.createdAt)} timeZone={timeZone} />
                    </span>
                  </span>
                  <span className="oks-ib-on">
                    {c.replyTo ? (
                      <>
                        reply to <b>{c.replyTo}</b> on <b>{c.entryTitle}</b>
                      </>
                    ) : (
                      <>
                        on <b>{c.entryTitle}</b>
                      </>
                    )}
                  </span>
                  <span className="oks-ib-start">{c.content}</span>
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      <Pager
        page={listing.page}
        pages={Math.ceil(listing.found / PAGE_SIZE)}
        label="Comment pages"
        onPage={(page) => void show(status, page)}
      />
      <p className="oks-ib-foot">
        {status === "pending" ? (
          <>
            {`Showing ${listing.found} waiting · held because of your `}
            {canSwitch ? <a href="/admin/settings/writing">comment rules</a> : "comment rules"}
          </>
        ) : (
          `Showing ${listing.found} ${view.word}`
        )}
      </p>
    </section>
  );

  const one = current ? (
    <section className="oks-ib-one" aria-label="The chosen comment">
      <Stepper
        ids={listing.comments.map((c) => c.id)}
        current={current.id}
        what="comment"
        onPick={(id) => {
          setChosen(id);
          setReply("");
        }}
      />
      {phone ? (
        <Button variant="ghost" className="oks-ib-back" onPress={() => setChosen(null)}>
          ‹ All comments
        </Button>
      ) : null}
      <div className="oks-ib-one-body">
        <div className="oks-ib-about">
          <span className="oks-ib-about-icon" aria-hidden="true">
            <EditorIcon name="page" />
          </span>
          <span>
            <small>{current.replyTo ? `Reply to ${current.replyTo}, on` : "Comment on"}</small>
            <a href={`/admin/posts/${current.entryId}`}>{current.entryTitle}</a>
          </span>
          <Button
            size="sm"
            variant="bordered"
            href={`/${current.entrySlug}`}
            target="_blank"
            startContent={<EditorIcon name="external" />}
          >
            View on site
          </Button>
        </div>
        <div className="oks-ib-who">
          {face(current.name)}
          <div className="oks-ib-who-name">
            <h2>{current.name}</h2>
            <span className="oks-ib-sent">
              {whenSent(Date.parse(current.createdAt), nowMs(), timeZone ?? undefined)}
            </span>
          </div>
          <Chip size="sm" variant="soft" color={STATE[current.status].color}>
            {STATE[current.status].word}
          </Chip>
        </div>
        <p className="oks-ib-text">{current.content}</p>
        {current.status === "pending" ? (
          <p className="oks-ib-why">{whyHeld(hold, current.links)}</p>
        ) : null}
        <div className="oks-ib-actions">
          {OFFERED[current.status].map((o, i) => (
            <Button
              key={o.action}
              {...(i === 0 && o.action === "approve"
                ? { color: "primary" as const }
                : { variant: "bordered" as const })}
              {...(o.danger ? { color: "danger" as const } : {})}
              startContent={<EditorIcon name={o.icon} />}
              isDisabled={busy}
              onPress={() => press([current.id], o.action)}
            >
              {o.label}
            </Button>
          ))}
        </div>
      </div>
      {current.status === "pending" || current.status === "approved" ? (
        <form
          className="oks-ib-reply"
          aria-label="Reply"
          onSubmit={(event) => {
            event.preventDefault();
            void sendReply(current.id);
          }}
        >
          <div className="oks-ib-reply-head">
            <span className="oks-ib-me" aria-hidden="true">
              <Avatar size="sm" name={siteName} />
            </span>
            <b>{`Reply as ${siteName}`}</b>
            <Chip size="sm" variant="soft" color="primary">
              Author
            </Chip>
          </div>
          <TextAreaField
            label="Your reply"
            value={reply}
            onChange={setReply}
            rows={4}
            maxLength={2000}
          />
          <div className="oks-ib-reply-foot">
            <span className="oks-ib-note">
              <EditorIcon name="info" />
              {`Your reply shows under ${current.name}'s comment on the post.`}
            </span>
            <Button type="submit" color="primary" isDisabled={busy || reply.trim() === ""}>
              {current.status === "pending" ? "Approve and reply" : "Send reply"}
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  ) : null;

  return (
    <>
      {enabled ? null : (
        <div className="oks-ib-off">
          <div>
            <h2>Comments are off</h2>
            <p>Posts show no comments and no form.</p>
          </div>
          {canSwitch ? (
            <Button variant="bordered" href="/admin/settings/writing">
              Turn them on
            </Button>
          ) : null}
        </div>
      )}
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <p className="oks-status-line" role="status">
        {note}
      </p>
      <div className="oks-ib-body">
        {phone && current ? null : list}
        {one}
      </div>
      <Modal
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        role="alertdialog"
        title="Delete for good?"
        actions={
          <>
            <Button variant="bordered" onPress={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button color="danger" onPress={() => deleting && void act(deleting, "delete")}>
              Delete for good
            </Button>
          </>
        }
      >
        <p>
          {deleting && deleting.length > 1 ? `${deleting.length} comments` : "The comment"} will be
          removed. This cannot be undone.
        </p>
      </Modal>
    </>
  );
}

/* ---------- form replies ---------- */

export interface RepliesListing {
  replies: FormReply[];
  counts: Record<ReplyStatus, number>;
  found: number;
  forms: { id: string; title: string }[];
  next: string | null;
  cut: boolean;
}

const REPLY_VIEWS: { status: ReplyStatus; label: string; word: string }[] = [
  { status: "new", label: "New", word: "new" },
  { status: "read", label: "Done", word: "done" },
  { status: "spam", label: "Spam", word: "in spam" },
];

type ReplyAction = "done" | "new" | "spam" | "delete";

const REPLY_DONE: Record<ReplyAction, [string, (n: number) => string]> = {
  done: ["Marked as done.", (n) => `${n} replies marked as done.`],
  new: ["Marked as new.", (n) => `${n} replies marked as new.`],
  spam: ["Moved to spam.", (n) => `${n} replies moved to spam.`],
  delete: ["Deleted, with its files.", (n) => `${n} replies deleted, with their files.`],
};

const REPLY_OFFERED: Record<
  ReplyStatus,
  { action: ReplyAction; label: string; icon: EditorIconName; danger?: boolean }[]
> = {
  new: [
    { action: "done", label: "Mark done", icon: "ok" },
    { action: "spam", label: "Spam", icon: "block" },
    { action: "delete", label: "Delete", icon: "trash", danger: true },
  ],
  read: [
    { action: "new", label: "Mark as new", icon: "undo" },
    { action: "spam", label: "Spam", icon: "block" },
    { action: "delete", label: "Delete", icon: "trash", danger: true },
  ],
  spam: [
    { action: "new", label: "Not spam", icon: "undo" },
    { action: "delete", label: "Delete", icon: "trash", danger: true },
  ],
};

/** The field that says who sent it: the one called name (not an email). */
const nameField = (r: FormReply) =>
  r.values.find((f) => /name/i.test(f.label) && f.type !== "email");

/** Who sent it: the field called name, else the email, else the form. */
function senderOf(r: FormReply): string {
  return nameField(r)?.value.slice(0, 80) || r.emails[0] || r.title;
}

const sizeOf = (bytes: number) =>
  bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1000))} KB`;

function RepliesTab({
  timeZone,
  onCount,
}: {
  timeZone: string | null;
  onCount: (fresh: number) => void;
}) {
  const [status, setStatus] = useState<ReplyStatus>("new");
  const [listing, setListing] = useState<RepliesListing | null>(null);
  const [words, setWords] = useState("");
  const [form, setForm] = useState("");
  // The keys each page started after, so Previous can go back (the first page starts after nothing).
  const [starts, setStarts] = useState<(string | null)[]>([null]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const phone = Boolean(useFrame()?.phone);

  async function show(
    next: ReplyStatus,
    find: { q?: string; form?: string } = {},
    pageStarts: (string | null)[] = [null],
  ): Promise<void> {
    const q = find.q ?? words;
    const f = find.form ?? form;
    const after = pageStarts[pageStarts.length - 1];
    const answer = await request<RepliesListing>(
      `/api/admin/inbox/replies?status=${next}&q=${encodeURIComponent(q)}&form=${encodeURIComponent(f)}${after ? `&after=${encodeURIComponent(after)}` : ""}`,
      { fallback: "The form replies could not be loaded." },
    );
    if (!answer.ok || !answer.body?.replies) {
      setProblem(answer.message || "The form replies could not be loaded.");
      return;
    }
    setStatus(next);
    setStarts(pageStarts);
    setListing(answer.body);
    onCount(answer.body.counts.new);
    setTicked([]);
  }

  // The replies are read when the tab is first opened.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void show("new");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);
  useSoon(words, (q) => void show(status, { q }));

  async function act(keys: string[], action: ReplyAction) {
    setProblem(null);
    setNote("");
    setBusy(true);
    let done = 0;
    for (const key of keys) {
      const answer = await request("/api/admin/inbox/replies", {
        method: "PATCH",
        json: { key, action },
        fallback: "That did not work.",
      });
      if (!answer.ok) {
        setProblem(answer.message);
        break;
      }
      done++;
    }
    setDeleting(null);
    if (done > 0) setNote(done === 1 ? REPLY_DONE[action][0] : REPLY_DONE[action][1](done));
    await show(status, {}, starts);
    setBusy(false);
  }

  const press = (keys: string[], action: ReplyAction) =>
    action === "delete" ? setDeleting(keys) : void act(keys, action);

  if (!listing)
    return (
      <div className="oks-ib-body">
        <section className="oks-ib-list" aria-label="Form replies list" aria-busy="true">
          <p className="oks-ib-foot">Loading the replies…</p>
        </section>
      </div>
    );

  const view = REPLY_VIEWS.find((v) => v.status === status)!;
  const current =
    listing.replies.find((r) => r.key === chosen) ?? (phone ? undefined : listing.replies[0]);
  const marked = ticked.filter((k) => listing.replies.some((r) => r.key === k));
  const narrowed = words.trim() !== "" || form !== "";
  const page = starts.length;
  const email = current?.emails[0];

  const list = (
    <section className="oks-ib-list" aria-label="Form replies list">
      <div className="oks-ib-tools">
        <SegmentedControl
          aria-label="Show replies that are"
          className="oks-ib-views"
          options={REPLY_VIEWS.map((v) => ({
            value: v.status,
            label: (
              <span className="oks-ib-view" aria-label={`${v.label} ${listing.counts[v.status]}`}>
                {v.label}
                {listing.counts[v.status] > 0 ? (
                  <span className="oks-ib-count">{listing.counts[v.status]}</span>
                ) : null}
              </span>
            ),
          }))}
          value={status}
          onChange={(value) => void show(value as ReplyStatus)}
        />
        <div className="oks-ib-find">
          <TextField
            aria-label="Search replies"
            placeholder="Search replies…"
            startIcon={<EditorIcon name="search" />}
            value={words}
            onChange={setWords}
          />
          <SelectField
            native
            placeholderOption={null}
            aria-label="Which form"
            className="oks-ib-which"
            value={form}
            onChange={(value) => {
              setForm(String(value));
              void show(status, { form: String(value) });
            }}
            options={[
              { value: "", label: "All forms" },
              ...listing.forms.map((f) => ({ value: f.id, label: f.title })),
            ]}
          />
        </div>
      </div>
      {listing.replies.length === 0 ? (
        <EmptyState
          title={narrowed ? "No reply matches." : "No replies here."}
          description={
            narrowed
              ? "Try other words, or All forms."
              : status === "new"
                ? "What visitors send with your forms comes here."
                : "Choose another view above to see the other replies."
          }
        />
      ) : (
        <>
          <div className="oks-ib-bulk" data-on={marked.length > 0 ? "" : undefined}>
            <Checkbox
              label={marked.length > 0 ? `${marked.length} selected` : "Select all"}
              aria-label="Select all"
              checked={marked.length === listing.replies.length}
              isIndeterminate={marked.length > 0 && marked.length < listing.replies.length}
              onChange={(all) => setTicked(all ? listing.replies.map((r) => r.key) : [])}
            />
            {marked.length > 0 ? (
              <span className="oks-ib-bulk-actions" role="group" aria-label="The selected replies">
                {REPLY_OFFERED[status].map((o) => (
                  <Button
                    key={o.action}
                    size="sm"
                    variant="ghost"
                    color={o.danger ? "danger" : "primary"}
                    aria-label={`${o.label} selected`}
                    isDisabled={busy}
                    onPress={() => press(marked, o.action)}
                  >
                    {o.label}
                  </Button>
                ))}
              </span>
            ) : (
              <span className="oks-ib-shown">{`${listing.found} ${view.word}`}</span>
            )}
          </div>
          <ul aria-label="Form replies" className="oks-ib-rows">
            {listing.replies.map((r) => (
              <li
                key={r.key}
                className="oks-ib-row"
                data-current={r.key === current?.key ? "" : undefined}
              >
                <Checkbox
                  aria-label={`Select the reply from ${senderOf(r)}`}
                  checked={marked.includes(r.key)}
                  onChange={(on) =>
                    setTicked(on ? [...marked, r.key] : marked.filter((k) => k !== r.key))
                  }
                />
                {face(senderOf(r))}
                <Button
                  variant="ghost"
                  className="oks-ib-pick"
                  aria-current={r.key === current?.key}
                  onPress={() => setChosen(r.key)}
                >
                  <span className="oks-ib-pick-top">
                    <b>{senderOf(r)}</b>
                    <span className="oks-ib-when">
                      <When ms={r.at} timeZone={timeZone} />
                    </span>
                  </span>
                  <span className="oks-ib-form">
                    <EditorIcon name="form" />
                    {r.title}
                  </span>
                  <span className="oks-ib-start">
                    {r.values
                      .filter((f) => f.type !== "email" && !/name/i.test(f.label))
                      .map((f) => f.value)
                      .join(" · ") || r.values.map((f) => f.value).join(" · ")}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      <Pager
        page={page}
        pages={listing.next ? page + 1 : page}
        label="Reply pages"
        onPage={(to) =>
          void show(
            status,
            {},
            to > page
              ? [...starts, listing.replies[listing.replies.length - 1]?.key ?? null]
              : starts.slice(0, to),
          )
        }
      />
      <p className="oks-ib-foot">
        {`Showing ${listing.found} ${view.word}`}
        {listing.cut ? " · only the newest 2,000 replies are read here; Export has them all" : ""}
      </p>
    </section>
  );

  const one = current ? (
    <section className="oks-ib-one" aria-label="The chosen reply">
      <Stepper
        ids={listing.replies.map((r) => r.key)}
        current={current.key}
        what="reply"
        onPick={setChosen}
      />
      {phone ? (
        <Button variant="ghost" className="oks-ib-back" onPress={() => setChosen(null)}>
          ‹ All replies
        </Button>
      ) : null}
      <div className="oks-ib-one-body">
        <div className="oks-ib-about" data-form="">
          <span className="oks-ib-about-icon" aria-hidden="true">
            <EditorIcon name="form" />
          </span>
          <span>
            <small>Sent with the form</small>
            <b>{current.title}</b>
          </span>
        </div>
        <div className="oks-ib-who">
          {face(senderOf(current))}
          <div className="oks-ib-who-name">
            <h2>{senderOf(current)}</h2>
            <span className="oks-ib-sent">
              {whenSent(current.at, nowMs(), timeZone ?? undefined)}
            </span>
          </div>
          <Chip
            size="sm"
            variant="soft"
            color={
              current.status === "new"
                ? "primary"
                : current.status === "spam"
                  ? "danger"
                  : "success"
            }
          >
            {current.status === "new" ? "New" : current.status === "spam" ? "Spam" : "Done"}
          </Chip>
        </div>
        {current.why ? <p className="oks-ib-why">{`Put in spam: ${current.why}`}</p> : null}
        <dl className="oks-ib-fields">
          {current.values
            .filter((f) => f !== nameField(current))
            .map((f, i) => (
              <div
                key={`${f.label}-${i}`}
                data-wide={f.value.length > 40 || f.type === "textarea" ? "" : undefined}
              >
                <dt>{f.label}</dt>
                <dd>
                  {f.type === "email" ? (
                    <a href={`mailto:${f.value}`}>{f.value}</a>
                  ) : f.type === "tel" ? (
                    <a href={`tel:${f.value.replace(/[^\d+]/g, "")}`}>{f.value}</a>
                  ) : (
                    f.value
                  )}
                </dd>
              </div>
            ))}
          {current.files.length > 0 ? (
            <div data-wide="">
              <dt>{current.files.length === 1 ? "File" : "Files"}</dt>
              <dd className="oks-ib-files">
                {current.files.map((f) => (
                  <a key={f.id} href={`/api/admin/plugin-files/${f.id}`} className="oks-ib-file">
                    <EditorIcon name="photo" />
                    {f.name}
                    <small>{sizeOf(f.size)}</small>
                  </a>
                ))}
              </dd>
            </div>
          ) : null}
        </dl>
        <div className="oks-ib-actions">
          {email ? (
            <Button
              color="primary"
              href={`mailto:${email}?subject=${encodeURIComponent(`Re: ${current.title}`)}`}
              startContent={<EditorIcon name="mail" />}
            >
              Reply by email
            </Button>
          ) : null}
          {REPLY_OFFERED[current.status].map((o) => (
            <Button
              key={o.action}
              variant="bordered"
              {...(o.danger ? { color: "danger" as const, className: "oks-ib-end" } : {})}
              startContent={<EditorIcon name={o.icon} />}
              isDisabled={busy}
              onPress={() => press([current.key], o.action)}
            >
              {o.label}
            </Button>
          ))}
        </div>
        <p className="oks-ib-note">
          <EditorIcon name="lock" />
          Only people who may manage plugins can see form replies.
        </p>
      </div>
    </section>
  ) : null;

  return (
    <>
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <p className="oks-status-line" role="status">
        {note}
      </p>
      <div className="oks-ib-body">
        {phone && current ? null : list}
        {one}
      </div>
      <Modal
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        role="alertdialog"
        title={
          deleting && deleting.length > 1
            ? `Delete ${deleting.length} replies?`
            : "Delete this reply?"
        }
        actions={
          <>
            <Button variant="bordered" onPress={() => setDeleting(null)}>
              Keep
            </Button>
            <Button color="danger" onPress={() => deleting && void act(deleting, "delete")}>
              Delete
            </Button>
          </>
        }
      >
        <p>What was sent, and its files, are removed. This cannot be undone.</p>
      </Modal>
    </>
  );
}

/* ---------- the screen ---------- */

export function InboxScreen({
  enabled,
  hold,
  initial,
  canSwitch,
  siteName,
  replies,
  freshReplies,
  firstTab,
  timeZone = null,
}: {
  enabled: boolean;
  hold: CommentHold;
  initial: Listing;
  canSwitch: boolean;
  siteName: string;
  /** Whether this member sees Form replies, and whether the Forms plugin gives them now. */
  replies: "yes" | "not_allowed" | "no_forms";
  freshReplies: number;
  firstTab: "comments" | "replies";
  /** The site time zone, or null for the browser own. */
  timeZone?: string | null;
}) {
  const [tab, setTab] = useState<"comments" | "replies">(
    replies === "not_allowed" ? "comments" : firstTab,
  );
  const [waiting, setWaiting] = useState(initial.counts.pending);
  const [fresh, setFresh] = useState(freshReplies);

  const actions =
    tab === "comments" ? (
      canSwitch ? (
        <Button
          variant="bordered"
          href="/admin/settings/writing"
          startContent={<EditorIcon name="settings" />}
        >
          Comment settings
        </Button>
      ) : null
    ) : replies === "yes" ? (
      <>
        <Button
          variant="bordered"
          href="/api/admin/plugin-pages?plugin=forms&page=messages&export=1"
          download
          startContent={<EditorIcon name="download" />}
        >
          Export
        </Button>
        <Button
          variant="bordered"
          href="/admin/tools/plugins"
          startContent={<EditorIcon name="form" />}
        >
          Manage forms
        </Button>
      </>
    ) : null;

  const count = (n: number) => (n > 0 ? <span className="oks-ib-tab-count">{n}</span> : null);

  return (
    <div className="oks-ib">
      <ScreenHead
        title="Inbox"
        subtitle="Comments on your posts and messages from your website's forms."
        {...(actions ? { actions } : {})}
      />
      {replies === "not_allowed" ? null : (
        <Tabs
          aria-label="Inbox"
          variant="underlined"
          color="primary"
          selectedKey={tab}
          onSelectionChange={(key) => setTab(String(key) === "replies" ? "replies" : "comments")}
          className="oks-themes-tabs"
        >
          <Tab
            key="comments"
            titleValue={`Comments ${waiting}`}
            title={
              <span className="oks-themes-tab">
                <EditorIcon name="comment" />
                Comments
                {count(waiting)}
              </span>
            }
          />
          <Tab
            key="replies"
            titleValue={`Form replies ${fresh}`}
            title={
              <span className="oks-themes-tab">
                <EditorIcon name="form" />
                Form replies
                {count(fresh)}
              </span>
            }
          />
        </Tabs>
      )}
      <div hidden={tab !== "comments"}>
        <CommentsTab
          enabled={enabled}
          hold={hold}
          initial={initial}
          canSwitch={canSwitch}
          siteName={siteName}
          timeZone={timeZone}
          onCount={setWaiting}
        />
      </div>
      {tab === "replies" ? (
        replies === "yes" ? (
          <RepliesTab timeZone={timeZone} onCount={setFresh} />
        ) : (
          <section className="oks-ib-list oks-ib-noforms" aria-label="Form replies list">
            <EmptyState
              title="The Forms plugin is not on."
              description="Form replies come from the Forms plugin. Install it, or switch it on, in Plugins."
            />
            <Button variant="bordered" href="/admin/tools/plugins">
              Go to Plugins
            </Button>
          </section>
        )
      ) : null}
    </div>
  );
}
