"use client";
// The restore screen (decision D60): the page, what the client's change was (the earlier text against the text now), and the button
// that puts the earlier version back. The page stays live.
import type { ClientEditView } from "@oks-page/core";
import { Alert, Button } from "oks-ui";
import { useState } from "react";
import { request } from "./admin-request";

export function RestoreScreen({ token, view }: { token: string; view: ClientEditView }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState("");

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

  return (
    <section aria-labelledby="restore-heading">
      <h2 id="restore-heading">{view.title}</h2>
      <p>
        A client changed this live page. Below is what the client did to the text: a line marked{" "}
        <strong>Removed</strong> was taken out, and a line marked <strong>Added</strong> was put in.
        Putting the earlier version back undoes all of it.
      </p>
      {view.savedSince ? (
        <Alert
          color="warning"
          title="The page was saved again after the client's change"
          description="Putting the earlier version back replaces those later changes too. Look at the page first if you are not sure."
        />
      ) : null}
      {view.compare.title.before !== view.compare.title.now ? (
        <p>
          Title: it was “{view.compare.title.before}”, it is now “{view.compare.title.now}”.
        </p>
      ) : null}
      {view.compare.lines.length === 0 ? (
        <p>The text is the same; the change was in the layout or the pictures.</p>
      ) : (
        <ul className="oks-link-rows">
          {view.compare.lines.map((line, i) => (
            <li key={i}>
              <strong>
                {line.kind === "removed" ? "Removed" : line.kind === "added" ? "Added" : "Same"}:
              </strong>{" "}
              {line.text}
            </li>
          ))}
        </ul>
      )}
      {problem ? <Alert color="danger" title="Not put back" description={problem} /> : null}
      {done ? (
        <p role="status">
          The earlier version is back, and the page is still live.{" "}
          <a href={`/admin/pages/${view.entryId}`}>Open the page</a>
        </p>
      ) : (
        <div>
          <Button color="primary" isDisabled={busy} onPress={() => void restore()}>
            {busy ? "Putting it back…" : "Put the earlier version back"}
          </Button>
        </div>
      )}
    </section>
  );
}
