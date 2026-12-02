"use client";
// Tools > Client content (spec 11, section 8): make a guided link for a client, turn links off, and go through what clients sent
// (accept a file into the library or text into a new draft page, or throw it away). Nothing is published by anything here.
import type { CollectLinkView, InboxItem } from "@oks-page/core";
import { ListTable, ScreenHead } from "@oks-page/admin";
import { Alert, Button, TextAreaField, TextField } from "oks-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const size = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const STATE = { working: "Working", off: "Turned off", expired: "Expired" } as const;

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/admin/collect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as {
    ok?: boolean;
    error?: { message?: string };
    link?: string;
    kind?: string;
    entryId?: string;
  } | null;
  return {
    ok: response.ok && data?.ok === true,
    data,
    message: data?.error?.message ?? "That did not work.",
  };
}

export function CollectScreen({ links, inbox }: { links: CollectLinkView[]; inbox: InboxItem[] }) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [days, setDays] = useState("14");
  const [files, setFiles] = useState("10");
  const [megabytes, setMegabytes] = useState("50");
  const [chars, setChars] = useState("20000");
  const [made, setMade] = useState("");
  const [problem, setProblem] = useState("");
  const [note2, setNote2] = useState("");

  async function make(event: React.FormEvent) {
    event.preventDefault();
    setProblem("");
    setMade("");
    const r = await post({
      action: "make",
      label,
      note,
      days,
      maxFiles: files,
      maxMegabytes: megabytes,
      maxText: chars,
    });
    if (!r.ok) return setProblem(r.message);
    setMade(r.data?.link ?? "");
    setLabel("");
    setNote("");
    router.refresh();
  }
  async function act(action: string, id: string) {
    setProblem("");
    setNote2("");
    const r = await post({ action, id });
    if (!r.ok) return setProblem(r.message);
    if (action === "accept")
      setNote2(
        r.data?.kind === "file"
          ? "The file is in the library."
          : "A draft page was made from the text. It is not published.",
      );
    router.refresh();
  }

  return (
    <>
      <ScreenHead
        title="Client content"
        subtitle="Give a client a link where they can send you text and pictures for a page, with no account. What they send waits here until you accept it. Nothing is published by itself."
      />
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <section aria-labelledby="collect-new">
        <h2 id="collect-new">Make a link</h2>
        <form onSubmit={(e) => void make(e)} className="oks-menu-add">
          <TextField
            label="What is it for (the client sees this)"
            value={label}
            onChange={setLabel}
            maxLength={80}
            required
          />
          <TextAreaField
            label="A note for the client (what to send)"
            value={note}
            onChange={setNote}
            maxLength={500}
            rows={3}
          />
          <TextField
            label="Days the link works"
            inputMode="numeric"
            value={days}
            onChange={setDays}
          />
          <TextField label="Most files" inputMode="numeric" value={files} onChange={setFiles} />
          <TextField
            label="Most megabytes for all files together"
            inputMode="numeric"
            value={megabytes}
            onChange={setMegabytes}
          />
          <TextField
            label="Most characters of text"
            inputMode="numeric"
            value={chars}
            onChange={setChars}
          />
          <div>
            <Button type="submit" color="primary">
              Make the link
            </Button>
          </div>
        </form>
        {made ? (
          <div role="status" className="oks-menu-add">
            <p>
              <strong>Copy this address now. It is shown only once</strong>; the site keeps no copy
              of it.
            </p>
            <TextField label="The client's link" readOnly value={made} onChange={() => {}} />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="collect-links" className="oks-bare">
        <h2 id="collect-links">Links</h2>
        {links.length === 0 ? (
          <section aria-label="No links">
            <p>No links yet.</p>
          </section>
        ) : (
          <ListTable
            label="Links"
            rows={links.map((l) => ({ ...l, id: l.id }))}
            getRowKey={(row) => row.id}
            selectable={false}
            columns={[
              { key: "label", header: "For" },
              { key: "state", header: "State", render: (l) => STATE[l.state] },
              { key: "expiresAt", header: "Works until", render: (l) => day(l.expiresAt) },
              {
                key: "used",
                header: "Used",
                render: (l) =>
                  `${l.usedFiles} of ${l.maxFiles} files, ${size(l.usedBytes)} of ${Math.round(l.maxBytes / (1024 * 1024))} MB, ${l.usedText.toLocaleString("en")} of ${l.maxText.toLocaleString("en")} characters`,
              },
              { key: "waiting", header: "Waiting" },
              {
                key: "action",
                header: "Action",
                render: (l) =>
                  l.state === "off" ? (
                    <Button size="sm" variant="bordered" onPress={() => void act("on", l.id)}>
                      {`Turn on ${l.label}`}
                    </Button>
                  ) : l.state === "working" ? (
                    <Button size="sm" variant="bordered" onPress={() => void act("off", l.id)}>
                      {`Turn off ${l.label}`}
                    </Button>
                  ) : null,
              },
            ]}
          />
        )}
      </section>

      <section aria-labelledby="collect-inbox">
        <h2 id="collect-inbox">Inbox</h2>
        {note2 ? <p role="status">{note2}</p> : null}
        {inbox.length === 0 ? (
          <p>Nothing has been sent yet.</p>
        ) : (
          <ul className="oks-link-rows">
            {inbox.map((i) => (
              <li key={i.id} className="oks-inbox-item">
                <p>
                  <strong>{i.kind === "file" ? i.fileName : "Text"}</strong> for {i.linkLabel}
                  {i.sender ? `, from ${i.sender}` : ""} on {day(i.createdAt)}
                  {i.status === "accepted" ? " (accepted)" : ""}
                </p>
                {i.kind === "text" && i.status === "pending" ? (
                  <p className="oks-inbox-text">{i.text}</p>
                ) : null}
                {i.kind === "file" ? (
                  <p>
                    {i.mime}, {size(i.sizeBytes)}
                  </p>
                ) : null}
                <span className="oks-row-actions">
                  {i.status === "pending" ? (
                    <Button size="sm" color="primary" onPress={() => void act("accept", i.id)}>
                      {i.kind === "file"
                        ? `Accept ${i.fileName} into the library`
                        : "Accept the text as a draft page"}
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="bordered"
                    color="danger"
                    onPress={() => void act("discard", i.id)}
                  >
                    {i.kind === "file" ? `Throw away ${i.fileName}` : "Throw away this text"}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
