"use client";
// The saved copies of an entry: who saved when, what changed, a compare with the page as it is now, and a restore.
import { Alert, Button } from "oks-ui";
import { Modal } from "@oks-page/admin";
import { useCallback, useEffect, useState } from "react";
import { request } from "./admin-request";
import { ago } from "./dashboard-words";
import { ClosedSection } from "./panel-section";
import { useInBrowser, useWhen } from "./time-format";
import { adminReload } from "./admin-navigation";

interface Copy {
  id: string;
  summary: string;
  authorName: string;
  createdAt: string;
}

interface Compare {
  title: { before: string; now: string };
  lines: { kind: "same" | "added" | "removed"; text: string }[];
}

export interface EntryRevisionsProps {
  id: string;
  /** The entry's current revision number; the list is loaded again when it changes. */
  revision: number;
  /** The site time zone, or null for the browser own. */
  timeZone?: string | null;
  /** The name of the person looking, so their own copy reads "by you". */
  me?: string;
}

export function EntryRevisions({ id, revision, timeZone = null, me }: EntryRevisionsProps) {
  const when = useWhen(timeZone);
  const inBrowser = useInBrowser();
  const [listing, setListing] = useState(false);
  const [copies, setCopies] = useState<Copy[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<{ copy: Copy; compare: Compare } | null>(null);
  const [restoring, setRestoring] = useState<Copy | null>(null);

  const load = useCallback(async () => {
    const answer = await request<{ revisions?: Copy[] }>(`/api/admin/entries/${id}/revisions`, {
      fallback: "The earlier copies could not be loaded.",
    });
    if (answer.ok) setCopies(answer.body?.revisions ?? []);
    else setProblem(answer.message);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load, revision]);

  async function compare(copy: Copy) {
    setProblem(null);
    const answer = await request<Compare>(`/api/admin/entries/${id}/revisions?compare=${copy.id}`, {
      fallback: "The copy could not be compared.",
    });
    if (!answer.ok || !answer.body) {
      setProblem(answer.message);
      return;
    }
    setOpen({ copy, compare: answer.body });
  }

  async function restore(copy: Copy) {
    setProblem(null);
    const answer = await request(`/api/admin/entries/${id}/revisions`, {
      json: { revisionId: copy.id, revision },
      fallback: "The copy could not be restored.",
    });
    if (answer.ok) {
      adminReload();
      return;
    }
    setProblem(answer.message);
    setRestoring(null);
  }

  const last = copies?.[0];
  return (
    // Closed, as the boards do not draw it (the founder's rule of 30 November 2026); its name says how many there are.
    <ClosedSection
      title="Revisions"
      {...(copies && copies.length > 0 ? { note: `${copies.length} saved` } : {})}
    >
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      {copies === null ? (
        <p role="status">Loading…</p>
      ) : !last ? (
        <p>Every time you save, a copy is kept here. Nothing has been saved yet.</p>
      ) : (
        <>
          <p className="oks-revisions-line">
            {`${copies.length} saved ${copies.length === 1 ? "version" : "versions"}. The last one is by ${
              last.authorName && last.authorName === me ? "you" : last.authorName || "someone"
            }${inBrowser ? `, ${ago(Date.parse(last.createdAt), Date.now(), timeZone ?? undefined)}` : ""}.`}
          </p>
          <Button variant="bordered" size="sm" onPress={() => setListing(true)}>
            Compare
          </Button>
        </>
      )}
      <Modal
        isOpen={listing}
        onClose={() => {
          setListing(false);
          setOpen(null);
        }}
        title="Saved versions"
        size="lg"
      >
        <ul className="oks-copies" aria-label="Saved versions">
          {(copies ?? []).map((copy) => (
            <li key={copy.id}>
              <span>
                {when(copy.createdAt)} by {copy.authorName || "someone"}: {copy.summary}
              </span>
              <Button size="sm" variant="bordered" onPress={() => void compare(copy)}>
                Compare
              </Button>
              <Button
                size="sm"
                variant="bordered"
                onPress={() => {
                  setListing(false);
                  setRestoring(copy);
                }}
              >
                Restore
              </Button>
            </li>
          ))}
        </ul>
        {open ? (
          <div role="region" aria-label="Compare with this copy">
            <h3>The copy from {when(open.copy.createdAt)}, compared with now</h3>
            {open.compare.title.before !== open.compare.title.now ? (
              <p>
                Title: “{open.compare.title.before}” then, “{open.compare.title.now}” now.
              </p>
            ) : null}
            {open.compare.lines.every((l) => l.kind === "same") ? (
              <p>The text is the same as now.</p>
            ) : (
              <ul>
                {open.compare.lines.map((line, i) => (
                  <li key={i}>
                    {line.kind === "removed"
                      ? "Only in the copy: "
                      : line.kind === "added"
                        ? "Only in the page now: "
                        : ""}
                    {line.text}
                  </li>
                ))}
              </ul>
            )}
            <Button size="sm" variant="bordered" onPress={() => setOpen(null)}>
              Close the compare
            </Button>
          </div>
        ) : null}
      </Modal>
      <Modal
        isOpen={restoring !== null}
        onClose={() => setRestoring(null)}
        role="alertdialog"
        title="Restore this copy?"
        actions={
          <>
            <Button variant="bordered" onPress={() => setRestoring(null)}>
              Cancel
            </Button>
            <Button color="primary" onPress={() => restoring && void restore(restoring)}>
              Restore this copy
            </Button>
          </>
        }
      >
        <p>
          The title and content of the copy from {restoring ? when(restoring.createdAt) : ""} are
          saved as the newest version. Changes in the editor that are not saved will be lost. The
          address and the status stay as they are, and you can restore a later copy to undo this.
        </p>
      </Modal>
    </ClosedSection>
  );
}
