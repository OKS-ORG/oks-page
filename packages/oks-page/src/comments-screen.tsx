"use client";
// Comments (their board): the views as pills, the comments on the left with a box to tick each, and the one chosen on
// the right with its whole text, why it waits, and what can be done with it. Ticked comments are decided on together.
import type { CommentHold, CommentStatus, ListedComment } from "@oks-page/core";
import { Modal, useFrame } from "@oks-page/admin";
import {
  Alert,
  Avatar,
  Button,
  Card,
  Checkbox,
  Chip,
  EmptyState,
  Pagination,
  Tab,
  Tabs,
  TextAreaField,
} from "oks-ui";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { request } from "./admin-request";
import { whenSent, whyHeld } from "./comment-words";
import { useInBrowser, useWhen } from "./time-format";

const VIEWS: { status: CommentStatus; label: string; word: string }[] = [
  { status: "pending", label: "Waiting", word: "waiting" },
  { status: "approved", label: "Approved", word: "approved" },
  { status: "spam", label: "Spam", word: "marked as spam" },
  { status: "trash", label: "Trash", word: "in the trash" },
];

type Action = "approve" | "spam" | "trash" | "restore" | "delete";

/** What is said once it is done, for one comment and for several. */
const DONE: Record<Action, [string, (n: number) => string]> = {
  approve: ["The comment is approved and shows on the post.", (n) => `${n} comments approved.`],
  spam: ["Marked as spam.", (n) => `${n} comments marked as spam.`],
  trash: ["Moved to the trash.", (n) => `${n} comments moved to the trash.`],
  restore: ["Back in the waiting list.", (n) => `${n} comments back in the waiting list.`],
  delete: ["Deleted for good.", (n) => `${n} comments deleted for good.`],
};

/** What can be done with a comment in each view: the button's words and how it looks. */
const OFFERED: Record<CommentStatus, { action: Action; label: string; danger?: boolean }[]> = {
  pending: [
    { action: "approve", label: "Approve" },
    { action: "spam", label: "Spam" },
    { action: "trash", label: "Trash", danger: true },
  ],
  approved: [
    { action: "spam", label: "Spam" },
    { action: "trash", label: "Trash", danger: true },
  ],
  spam: [
    { action: "restore", label: "Not spam" },
    { action: "trash", label: "Trash", danger: true },
  ],
  trash: [
    { action: "restore", label: "Restore" },
    { action: "delete", label: "Delete for good", danger: true },
  ],
};

export interface Listing {
  comments: ListedComment[];
  counts: Record<CommentStatus, number>;
  /** Which page of the view this is, from 1. */
  page?: number;
}

/** The comments on a page of a view (core, COMMENT_PAGE_SIZE). */
const PAGE_SIZE = 50;

const face = (name: string) => (
  // The name beside it says who: the picture is not read out.
  <span className="oks-person" aria-hidden="true">
    <Avatar size="sm" color="primary" name={name || "?"} />
  </span>
);

function Marks({ comment }: { comment: ListedComment }) {
  return (
    <>
      {comment.links >= 2 ? (
        <Chip size="sm" variant="soft" color="danger">{`Has ${comment.links} links`}</Chip>
      ) : comment.status === "pending" ? (
        <Chip size="sm" variant="soft" color="primary">
          Held for review
        </Chip>
      ) : null}
      {comment.byAuthor ? (
        <Chip size="sm" variant="soft">
          Author
        </Chip>
      ) : null}
    </>
  );
}

export function CommentsScreen({
  enabled,
  hold,
  initial,
  canSwitch,
  timeZone = null,
}: {
  enabled: boolean;
  hold: CommentHold;
  initial: Listing;
  canSwitch: boolean;
  /** The site time zone, or null for the browser own. */
  timeZone?: string | null;
}) {
  const [status, setStatus] = useState<CommentStatus>("pending");
  const [listing, setListing] = useState(initial);
  const [chosen, setChosen] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [reply, setReply] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const phone = Boolean(useFrame()?.phone);
  const inBrowser = useInBrowser();
  const when = useWhen(timeZone);
  const sent = (iso: string) => (
    <time dateTime={iso} title={when(iso)}>
      {inBrowser ? whenSent(Date.parse(iso), Date.now(), timeZone ?? undefined) : ""}
    </time>
  );
  const view = VIEWS.find((v) => v.status === status)!;
  const current = listing.comments.find((c) => c.id === chosen) ?? listing.comments[0];
  const marked = ticked.filter((id) => listing.comments.some((c) => c.id === id));

  async function show(next: CommentStatus, page = 1) {
    const answer = await request<Listing>(`/api/admin/comments?status=${next}&page=${page}`, {
      fallback: "The comments could not be loaded.",
    });
    const body = answer.body;
    if (!answer.ok || !body?.comments) {
      setProblem(answer.message || "The comments could not be loaded.");
      return;
    }
    setStatus(next);
    setListing({ comments: body.comments, counts: body.counts, page: body.page ?? 1 });
    setTicked([]);
    setReply(null);
  }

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
    await show(status, listing.page ?? 1);
    // The menu's count of waiting comments is drawn with the page: ask for it again.
    router.refresh();
    setBusy(false);
  }

  async function sendReply(id: string) {
    setProblem(null);
    setNote("");
    setBusy(true);
    if (await send({ id, action: "reply", content: reply ?? "" })) {
      setNote(
        status === "pending"
          ? "The comment is approved and your reply shows under it."
          : "Your reply shows under the comment.",
      );
      await show(status);
      router.refresh();
    }
    setBusy(false);
  }

  const press = (ids: string[], action: Action) =>
    action === "delete" ? setDeleting(ids) : void act(ids, action);

  const list: ReactNode =
    listing.comments.length === 0 ? (
      <EmptyState
        title="No comments here."
        description={
          status === "pending"
            ? enabled
              ? "New comments that wait for your answer come here."
              : "Comments are off, so no new ones come in. Turn them on above."
            : "Choose another view above to see the other comments."
        }
      />
    ) : (
      <div className="oks-moderate">
        <Card className="oks-moderate-list">
          <div className="oks-moderate-all">
            <Checkbox
              label="Select all"
              checked={marked.length === listing.comments.length}
              isIndeterminate={marked.length > 0 && marked.length < listing.comments.length}
              onChange={(all) => setTicked(all ? listing.comments.map((c) => c.id) : [])}
            />
            <span className="oks-list-count">
              {marked.length > 0
                ? `${marked.length} selected`
                : `${listing.counts[status]} ${view.word}`}
            </span>
          </div>
          {marked.length > 0 ? (
            <div className="oks-moderate-bulk" role="group" aria-label="The selected comments">
              {OFFERED[status].map((o) => (
                <Button
                  key={o.action}
                  size="sm"
                  variant="bordered"
                  {...(o.danger ? { color: "danger" as const } : {})}
                  isDisabled={busy}
                  onPress={() => press(marked, o.action)}
                >
                  {`${o.label} selected`}
                </Button>
              ))}
            </div>
          ) : null}
          <ul aria-label="Comments">
            {listing.comments.map((c) => (
              <li key={c.id} data-current={c.id === current?.id}>
                <Checkbox
                  aria-label={`Select the comment by ${c.name}`}
                  checked={marked.includes(c.id)}
                  onChange={(on) =>
                    setTicked(on ? [...marked, c.id] : marked.filter((id) => id !== c.id))
                  }
                />
                {face(c.name)}
                <div className="oks-moderate-line">
                  <Button
                    variant="ghost"
                    className="oks-moderate-pick"
                    aria-current={c.id === current?.id}
                    onPress={() => {
                      setChosen(c.id);
                      setReply(null);
                    }}
                  >
                    <span className="oks-moderate-words">
                      <span>
                        <b>{c.name}</b> {sent(c.createdAt)}
                      </span>
                      <span className="oks-list-path">{`On ${c.entryTitle}`}</span>
                      <span className="oks-moderate-start">{c.content}</span>
                    </span>
                  </Button>
                  <span className="oks-list-labels">
                    <Marks comment={c} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {listing.counts[status] > PAGE_SIZE ? (
            <Pagination
              aria-label="Comment pages"
              total={listing.counts[status]}
              pageSize={PAGE_SIZE}
              page={listing.page ?? 1}
              onChange={(page) => void show(status, page)}
            />
          ) : null}
        </Card>
        {current ? (
          <Card as="section" aria-label="The chosen comment" className="oks-moderate-one">
            <div className="oks-moderate-head">
              {face(current.name)}
              <div>
                <h2>{current.name}</h2>
                {current.replyTo ? (
                  <span className="oks-list-path">{`Reply to ${current.replyTo}`}</span>
                ) : null}
              </div>
              <span className="oks-list-count">{sent(current.createdAt)}</span>
            </div>
            <p className="oks-list-path">
              On <a href={`/admin/posts/${current.entryId}`}>{current.entryTitle}</a>
            </p>
            <p className="oks-moderate-text">{current.content}</p>
            {current.status === "pending" ? (
              <p className="oks-moderate-why">{whyHeld(hold, current.links)}</p>
            ) : null}
            {reply !== null ? (
              <div className="oks-moderate-reply">
                <TextAreaField
                  label="Your reply"
                  value={reply}
                  onChange={setReply}
                  rows={4}
                  maxLength={2000}
                />
                <div className="oks-moderate-actions">
                  <Button
                    color="primary"
                    isDisabled={busy || reply.trim() === ""}
                    onPress={() => void sendReply(current.id)}
                  >
                    {current.status === "pending" ? "Approve and send" : "Send reply"}
                  </Button>
                  <Button variant="bordered" onPress={() => setReply(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}
            <div className="oks-moderate-actions">
              {OFFERED[current.status].map((o, i) => (
                <Button
                  key={o.action}
                  {...(i === 0 && o.action === "approve"
                    ? { color: "primary" as const }
                    : { variant: "bordered" as const })}
                  {...(o.danger ? { color: "danger" as const } : {})}
                  {...(o.action === "spam" ? { className: "oks-moderate-end" } : {})}
                  isDisabled={busy}
                  onPress={() => press([current.id], o.action)}
                >
                  {o.label}
                </Button>
              ))}
              {reply === null && (current.status === "pending" || current.status === "approved") ? (
                <Button
                  variant="bordered"
                  className="oks-moderate-answer"
                  onPress={() => setReply("")}
                >
                  {current.status === "pending" ? "Approve and reply" : "Reply"}
                </Button>
              ) : null}
            </div>
          </Card>
        ) : null}
      </div>
    );

  return (
    <div className="oks-comments-screen">
      {enabled ? null : (
        <div className="oks-comments-off">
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
      {phone ? (
        // On a phone the views are chips, as on Pages and Posts (board 7), and the list sits under them.
        <>
          <div className="oks-phone-chips" role="group" aria-label="Show comments that are">
            {VIEWS.map((v) => (
              <Chip
                key={v.status}
                variant="bordered"
                radius="full"
                selected={status === v.status}
                onSelectedChange={() => void show(v.status)}
              >
                {`${v.label} ${listing.counts[v.status]}`}
              </Chip>
            ))}
          </div>
          {list}
        </>
      ) : (
        <div className="oks-pills">
          <Tabs
            aria-label="Show comments that are"
            variant="underlined"
            color="primary"
            keyboardActivation="manual"
            shouldSelectOnPressUp
            selectedKey={status}
            onSelectionChange={(key) => void show(String(key) as CommentStatus)}
          >
            {VIEWS.map((v) => (
              <Tab
                key={v.status}
                titleValue={`${v.label} ${listing.counts[v.status]}`}
                title={`${v.label} ${listing.counts[v.status]}`}
              >
                {v.status === status ? list : null}
              </Tab>
            ))}
          </Tabs>
        </div>
      )}
      <Modal
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        role="alertdialog"
        title="Delete for good?"
        actions={
          <>
            <Button onPress={() => setDeleting(null)}>Cancel</Button>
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
    </div>
  );
}
