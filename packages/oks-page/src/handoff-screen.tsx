"use client";
// Settings › Connected services › Handoff (settings-handoff.html, spec 11 section 9): the checklist for giving a site to a client. Each item has a plain explanation, a link
// to the place where it is done, a note when the site can already tell, and a tick that is saved at once.
import type { HandoffView } from "@oks-page/core";
import { Alert, Button, Checkbox, SwitchField } from "oks-ui";
import { useState } from "react";
import { request } from "./admin-request";
import { ListRow, MARKS, SettingsCard, SwitchRow } from "./settings-rows";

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
    const answer = await request("/api/admin/handoff", {
      method: "PUT",
      json: { done: next },
      fallback: "The checklist could not be saved.",
    });
    if (!answer.ok) {
      setDone(before);
      setNote("");
      setProblem(answer.message);
      return;
    }
    setNote(`Saved. ${next.length} of ${initial.total} done.`);
  }

  const all = done.length === initial.total;
  return (
    <div className="oks-set-form oks-handoff">
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <Alert
        color={all ? "success" : "primary"}
        variant="soft"
        title={`${done.length} of ${initial.total} done${all ? " — ready to hand over" : ""}`}
        description="Giving a site away never needs a licence."
      />
      <SettingsCard
        title="Before you hand over"
        line="Ticked items stay ticked until something changes."
      >
        <div className="oks-set-list oks-handoff-list">
          <ul aria-label="Before you hand over">
            {initial.items.map((item) => (
              <ListRow
                key={item.id}
                name={
                  <Checkbox
                    label={item.title}
                    checked={done.includes(item.id)}
                    onChange={(on) => void toggle(item.id, on)}
                  />
                }
                line={
                  <>
                    {item.why}
                    {item.hint ? <span className="oks-handoff-hint"> {item.hint}</span> : null}
                  </>
                }
                end={
                  item.href && !done.includes(item.id) ? (
                    <Button variant="bordered" size="sm" href={item.href}>
                      Open the place to do it
                    </Button>
                  ) : undefined
                }
              />
            ))}
          </ul>
        </div>
        <p role="status" className="oks-status-line">
          {note}
        </p>
      </SettingsCard>
      <ClientChangesSection edits={edits} noticeOn={noticeOn} />
      {bundle ? <BundleSection /> : null}
    </div>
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
    const answer = await request("/api/admin/client-notice", {
      method: "PUT",
      json: { enabled: next },
    });
    if (!answer.ok) {
      setOn(before);
      setProblem(answer.status === 0 ? answer.message : "The setting could not be saved.");
    }
  }

  return (
    <SettingsCard
      title="Changes by clients to live pages"
      line="A client's change to a live page goes live at once. You are told, and can put the earlier version back."
    >
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SwitchRow
        label="Email me about client changes"
        htmlFor="handoff-notice"
        help="When a client changes a live page. At most one email for a page in half an hour."
      >
        <SwitchField
          id="handoff-notice"
          checked={on}
          showStateText
          onChange={(next) => void change(next)}
        />
      </SwitchRow>
      {edits.length === 0 ? (
        <p className="oks-set-empty">No client has changed a live page yet.</p>
      ) : (
        <div className="oks-set-list">
          <ul aria-label="Changes by clients">
            {edits.map((e, i) => (
              <ListRow
                key={`${e.entryId}-${e.at}-${i}`}
                mark={MARKS.person}
                name={e.title}
                line={`by ${e.client || "a client"} on ${new Date(e.at).toISOString().replace("T", " ").slice(0, 16)} UTC`}
                end={
                  e.restored ? (
                    <span className="oks-set-empty">The earlier version was put back.</span>
                  ) : e.restoreHref ? (
                    <Button
                      variant="bordered"
                      size="sm"
                      href={e.restoreHref}
                      aria-label={`See what changed and put the earlier version back (${e.title})`}
                    >
                      Put back
                    </Button>
                  ) : (
                    <span className="oks-set-empty">No earlier version</span>
                  )
                }
              />
            ))}
          </ul>
        </div>
      )}
    </SettingsCard>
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
    // A Blob of this type is sent with it as the content type.
    const answer = await request<{
      ok?: boolean;
      counts?: { entries: number; media: number; menus: number; settings: number };
      skippedThemes?: string[];
    }>("/api/admin/bundle?confirm=replace", {
      body: new Blob([file], { type: "application/gzip" }),
      fallback: "The bundle could not be imported.",
    });
    setBusy(false);
    const body = answer.body;
    if (!answer.ok || !body?.ok || !body.counts) {
      setProblem(answer.message);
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
  }

  return (
    <SettingsCard title="Site bundle" line="Move this whole site to another server, in one file.">
      {problem ? <Alert color="danger" title="Not imported" description={problem} /> : null}
      <div className="oks-set-list">
        <ul aria-label="Site bundle">
          <ListRow
            mark={MARKS.box}
            name="Make a bundle"
            line="Pages, posts, media, menus, redirects and the look. People, passwords and every secret are left out on purpose."
            end={
              <Button variant="bordered" size="sm" href="/api/admin/bundle" download>
                Download the site bundle
              </Button>
            }
          />
          <ListRow
            mark={MARKS.upload}
            name="Import a bundle"
            line="This replaces the pages, posts, media, menus and look of this site. Download its own bundle first if you may want it back."
            end={
              <label className="oks-file-pick">
                <input
                  type="file"
                  className="oks-sr-only"
                  aria-label="Bundle file (.tgz)"
                  accept=".tgz,.gz,application/gzip"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                />
                <span aria-hidden="true">{file ? file.name : "Choose file"}</span>
              </label>
            }
          />
        </ul>
      </div>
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
      <p role="status" className="oks-status-line">
        {done}
      </p>
    </SettingsCard>
  );
}
