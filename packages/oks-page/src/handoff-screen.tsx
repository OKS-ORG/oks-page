"use client";
// Tools > Handoff (spec 11, section 9): the checklist for giving a site to a client. Each item has a plain explanation, a link
// to the place where it is done, a note when the site can already tell, and a tick that is saved at once.
import type { HandoffView } from "@oks-page/core";
import { ScreenHead } from "@oks-page/admin";
import { Alert, Button, Checkbox } from "oks-ui";
import { useState } from "react";

export interface ClientChange {
  entryId: string;
  title: string;
  client: string;
  at: number;
  restored: boolean;
  restoreHref: string | null;
}

export function HandoffScreen({
  initial,
  bundle,
  edits,
  noticeOn,
}: {
  initial: HandoffView;
  bundle: boolean;
  edits: ClientChange[];
  noticeOn: boolean;
}) {
  const [done, setDone] = useState<string[]>(initial.items.filter((i) => i.done).map((i) => i.id));
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  async function toggle(id: string, on: boolean) {
    const next = on ? [...done, id] : done.filter((x) => x !== id);
    const before = done;
    setDone(next);
    setProblem(null);
    setNote("Saving…");
    const response = await fetch("/api/admin/handoff", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ done: next }),
    });
    if (!response.ok) {
      setDone(before);
      setNote("");
      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setProblem(body?.error?.message ?? "The checklist could not be saved.");
      return;
    }
    setNote(`Saved. ${next.length} of ${initial.total} done.`);
  }

  return (
    <>
      <ScreenHead
        title="Handoff"
        subtitle="Go through this list before you give the site to its owner. Giving a site away never needs a licence. Tick an item when it is really done; the site only tells you what it can see."
      />
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <section aria-labelledby="handoff-list">
        <h2 id="handoff-list">
          {done.length} of {initial.total} done
          {done.length === initial.total ? " — ready to hand over" : ""}
        </h2>
        <ul className="oks-link-rows">
          {initial.items.map((item) => (
            <li key={item.id} className="oks-handoff-item">
              <Checkbox
                label={item.title}
                checked={done.includes(item.id)}
                onChange={(on) => void toggle(item.id, on)}
              />
              <p>{item.why}</p>
              {item.hint ? <p className="oks-handoff-hint">{item.hint}</p> : null}
              {item.href ? <a href={item.href}>Open the place to do it</a> : null}
            </li>
          ))}
        </ul>
        <p role="status" className="oks-menu-note">
          {note}
        </p>
      </section>
      <ClientChangesSection edits={edits} noticeOn={noticeOn} />
      {bundle ? <BundleSection /> : null}
    </>
  );
}

/** What a client changed on live pages: the email notice and the latest changes, each with a way back. */
function ClientChangesSection({ edits, noticeOn }: { edits: ClientChange[]; noticeOn: boolean }) {
  const [on, setOn] = useState(noticeOn);
  const [problem, setProblem] = useState("");

  async function change(next: boolean) {
    setProblem("");
    const before = on;
    setOn(next);
    const response = await fetch("/api/admin/client-notice", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: next }),
    });
    if (!response.ok) {
      setOn(before);
      setProblem("The setting could not be saved.");
    }
  }

  return (
    <section aria-labelledby="client-changes-title">
      <h2 id="client-changes-title">Changes by clients to live pages</h2>
      <p>
        When someone with the Client role changes a page that is already live, the change goes live
        at once. You are told, and you can put the earlier version back with one click.
      </p>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <Checkbox
        label="Email me when a client changes a live page (at most one email for a page in half an hour)"
        checked={on}
        onChange={(next) => void change(next)}
      />
      {edits.length === 0 ? (
        <p>No client has changed a live page yet.</p>
      ) : (
        <ul className="oks-link-rows">
          {edits.map((e, i) => (
            <li key={`${e.entryId}-${e.at}-${i}`} className="oks-handoff-item">
              <strong>{e.title}</strong> by {e.client || "a client"} on{" "}
              {new Date(e.at).toISOString().replace("T", " ").slice(0, 16)} UTC.{" "}
              {e.restored ? (
                "The earlier version was put back."
              ) : e.restoreHref ? (
                <a href={e.restoreHref}>
                  See what changed and put the earlier version back ({e.title})
                </a>
              ) : (
                "There is no earlier version to put back."
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The site bundle: the whole site in one file, to give away or to start a copy. */
function BundleSection() {
  const [file, setFile] = useState<File | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  async function send() {
    if (!file) return;
    setBusy(true);
    setProblem(null);
    setDone("");
    try {
      const response = await fetch("/api/admin/bundle?confirm=replace", {
        method: "POST",
        headers: { "content-type": "application/gzip" },
        body: file,
      });
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: { message?: string };
        counts?: { entries: number; media: number; menus: number; settings: number };
        skippedThemes?: string[];
      } | null;
      if (!response.ok || !body?.ok || !body.counts) {
        setProblem(body?.error?.message ?? "The bundle could not be imported.");
        return;
      }
      const c = body.counts;
      const skipped = body.skippedThemes ?? [];
      setDone(
        `Imported: ${c.entries} pages and posts, ${c.media} media files, ${c.menus} menus and ${c.settings} settings.` +
          (skipped.length > 0
            ? ` The look of ${skipped.join(", ")} was not taken, because this site does not have that theme.`
            : ""),
      );
      setFile(null);
      setSure(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="bundle-title">
      <h2 id="bundle-title">Site bundle</h2>
      <p>
        A bundle is the whole site in one file: its pages and posts, pictures and other files,
        menus, redirects, saved sections and look. Use it to give the site to its owner, or to start
        a copy on another site.
      </p>
      <p>
        <strong>Left out on purpose:</strong> people and their sign-in details, comments, the
        history of changes, plugins, email and publishing settings, the licence, privacy records and
        statistics, and every secret and password. The site that takes the bundle keeps its own.
      </p>
      <div>
        <Button variant="bordered" href="/api/admin/bundle" download>
          Download the site bundle
        </Button>
      </div>
      <h3>Import a bundle</h3>
      <p>
        <strong>This replaces</strong> the pages, posts, media, menus, redirects, saved sections and
        look of this site with what is in the bundle. Download this site&apos;s own bundle first if
        you may want it back.
      </p>
      {problem ? <Alert color="danger" title="Not imported" description={problem} /> : null}
      <label className="oks-handoff-file">
        Bundle file (.tgz)
        <input
          type="file"
          accept=".tgz,.gz,application/gzip"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </label>
      <Checkbox
        label="I understand this replaces what is on this site now."
        checked={sure}
        onChange={setSure}
      />
      <div>
        <Button color="danger" isDisabled={!file || !sure || busy} onPress={() => void send()}>
          {busy ? "Importing…" : "Import the bundle"}
        </Button>
      </div>
      <p role="status">{done}</p>
    </section>
  );
}
