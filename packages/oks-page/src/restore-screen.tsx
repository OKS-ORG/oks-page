"use client";
// The restore screen (decision D60; page-restore.html, approved 10 Dec 2026): who changed the live page and when, Open the
// page and the one button that puts the earlier version back, a warning when the page was saved again since, and what the
// client did to the text: each line taken out (red, struck through) and each line put in (green). The page stays live.
import { ScreenHead } from "@oks-page/admin";
import type { ClientEditView } from "@oks-page/core";
import { Alert, Button } from "oks-ui";
import { useState } from "react";
import { request } from "./admin-request";
import { useWhen } from "./time-format";

const icon = (d: string) => (
  <svg
    className="oks-restore-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d={d} />
  </svg>
);
const OPEN = "M12 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6M11 13l9-9M15 4h5v5";
const BACK = "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5";

/** "One line was taken out, and two were added." */
function changedWords(removed: number, added: number): string {
  const n = (k: number) =>
    k === 1 ? "One line" : `${k === 2 ? "Two" : k === 3 ? "Three" : k} lines`;
  const was = (k: number) => (k === 1 ? "was" : "were");
  if (removed && added)
    return `${n(removed)} ${was(removed)} taken out, and ${n(added).toLowerCase()} ${was(added)} added.`;
  if (removed) return `${n(removed)} ${was(removed)} taken out.`;
  if (added) return `${n(added)} ${was(added)} added.`;
  return "The text is the same; the change was in the layout or the pictures.";
}

export function RestoreScreen({
  token,
  view,
  timeZone,
}: {
  token: string;
  view: ClientEditView;
  timeZone: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState("");
  const when = useWhen(timeZone);

  async function restore() {
    setBusy(true);
    setProblem("");
    const answer = await request<{ ok?: boolean }>("/api/admin/restore", {
      json: { token },
      fallback: "It could not be put back.",
    });
    setBusy(false);
    if (!answer.ok || !answer.body?.ok) {
      setProblem(answer.message);
      return;
    }
    setDone(true);
  }

  const lines = view.compare.lines.filter((l) => l.kind !== "same");
  const removed = lines.filter((l) => l.kind === "removed").length;
  const added = lines.length - removed;
  const at = view.at ? when(view.at) : "";
  const who = view.client ?? "A client";
  const subtitle = `${who} changed this live page${at ? ` on ${at}` : ""}. Opening this link changed nothing.`;
  const pageHref = `/admin/pages/${view.entryId}`;

  return (
    <>
      <ScreenHead
        title="Put the earlier version back"
        subtitle={subtitle}
        actions={
          <>
            <Button variant="bordered" href={pageHref} startContent={icon(OPEN)}>
              Open the page
            </Button>
            {done ? null : (
              <Button
                color="primary"
                isDisabled={busy}
                startContent={icon(BACK)}
                onPress={() => void restore()}
              >
                {busy ? "Putting it back…" : "Put the earlier version back"}
              </Button>
            )}
          </>
        }
      />
      <div className="oks-restore">
        {done ? (
          <Alert
            color="success"
            title="The earlier version is back, and the page is still live."
            description="Open the page to see it."
          />
        ) : view.savedSince ? (
          <Alert
            color="warning"
            title="Saved again after the client's change"
            description="Putting the earlier version back replaces those later changes too. Look at the page first if you are not sure."
          />
        ) : null}
        {problem ? <Alert color="danger" title="Not put back" description={problem} /> : null}
        <section className="oks-restore-card" aria-labelledby="restore-heading">
          <div className="oks-restore-intro">
            <h2 id="restore-heading">What changed</h2>
            <p>{changedWords(removed, added)}</p>
          </div>
          <div className="oks-restore-side">
            {view.compare.title.before !== view.compare.title.now ? (
              <p className="oks-restore-title">
                {`Title: it was “${view.compare.title.before}”, it is now “${view.compare.title.now}”.`}
              </p>
            ) : null}
            {lines.length > 0 ? (
              <ul className="oks-restore-lines" aria-label="The client's change">
                {lines.map((line, i) => (
                  <li key={i} data-kind={line.kind}>
                    <strong>{line.kind === "removed" ? "Removed" : "Added"}</strong>
                    <span className="oks-sr-only">: </span>
                    {line.kind === "removed" ? <del>{line.text}</del> : <span>{line.text}</span>}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </section>
      </div>
    </>
  );
}
