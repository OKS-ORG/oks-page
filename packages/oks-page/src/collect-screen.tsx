"use client";
// Settings › Connected services › Client content (settings-client-content.html, spec 11 section 8): make a guided link for a client, turn links off, and go through what clients sent
// (accept a file into the library or text into a new draft page, or throw it away). Nothing is published by anything here.
import type { CollectLinkView, InboxItem } from "@oks-page/core";
import { Alert, Button, Chip, TextAreaField, TextField } from "oks-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { request } from "./admin-request";
import { SettingsFrame } from "./settings-links";
import { ListRow, MARKS, PagedList, SettingsCard } from "./settings-rows";

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const size = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const STATE = { working: "Working", off: "Turned off", expired: "Expired" } as const;

async function post(body: Record<string, unknown>) {
  const answer = await request<{
    ok?: boolean;
    error?: { message?: string };
    link?: string;
    kind?: string;
    entryId?: string;
  }>("/api/admin/collect", { json: body, fallback: "That did not work." });
  const data = answer.body;
  return { ok: answer.ok && data?.ok === true, data, message: answer.message };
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
  const [making, setMaking] = useState(false);
  // The time the screen was drawn, for "Works 5 more days".
  const [now] = useState(() => Date.now());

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

  const daysLeft = (at: number) => Math.max(0, Math.ceil((at - now) / 86_400_000));
  const sent = (l: CollectLinkView) =>
    l.usedFiles === 0 && l.usedText === 0
      ? "nothing sent yet"
      : `${l.usedFiles} file${l.usedFiles === 1 ? "" : "s"}, ${size(l.usedBytes)} sent`;
  return (
    <SettingsFrame
      current="collect"
      actions={
        <Button color="primary" onPress={() => setMaking(!making)} aria-expanded={making}>
          Make a link
        </Button>
      }
    >
      <div className="oks-set-form oks-collect">
        {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
        {making || made ? (
          <SettingsCard
            title="Make a link"
            line="The client sees what it is for and your note. The address is shown only once."
          >
            <form onSubmit={(e) => void make(e)} className="oks-collect-form">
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
              <div className="oks-collect-limits">
                <TextField
                  label="Days the link works"
                  inputMode="numeric"
                  value={days}
                  onChange={setDays}
                />
                <TextField
                  label="Most files"
                  inputMode="numeric"
                  value={files}
                  onChange={setFiles}
                />
                <TextField
                  label="Most megabytes for all files"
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
              </div>
              <div>
                <Button type="submit" color="primary">
                  Make the link
                </Button>
              </div>
            </form>
            {made ? (
              <div role="status" className="oks-collect-made">
                <Alert
                  color="warning"
                  variant="soft"
                  title="Copy this address now. It is shown only once"
                  description="The site keeps no copy of it."
                />
                <TextField label="The client's link" readOnly value={made} onChange={() => {}} />
              </div>
            ) : null}
          </SettingsCard>
        ) : null}
        <SettingsCard
          title={`Links ${links.length}`}
          line="Each link works for a few days. Turn one off at any time."
        >
          {links.length === 0 ? (
            <p className="oks-set-empty">
              No links yet. Make a link and send it to your client. What they send comes here.
            </p>
          ) : (
            <PagedList items={links} label="Links">
              {(shown) =>
                shown.map((l) => (
                  <ListRow
                    key={l.id}
                    mark={MARKS.link}
                    tone={l.state === "working" ? "success" : "neutral"}
                    name={l.label}
                    line={`${
                      l.state === "working"
                        ? `Works ${daysLeft(l.expiresAt)} more day${daysLeft(l.expiresAt) === 1 ? "" : "s"}`
                        : l.state === "off"
                          ? "Turned off"
                          : `Ended ${day(l.expiresAt)}`
                    } · ${sent(l)}${l.waiting > 0 ? ` · ${l.waiting} waiting` : ""}`}
                    end={
                      l.state === "off" ? (
                        <Button size="sm" variant="bordered" onPress={() => void act("on", l.id)}>
                          {`Turn on ${l.label}`}
                        </Button>
                      ) : l.state === "working" ? (
                        <Button size="sm" variant="bordered" onPress={() => void act("off", l.id)}>
                          {`Turn off ${l.label}`}
                        </Button>
                      ) : (
                        <Chip size="sm" variant="soft">
                          {STATE[l.state]}
                        </Chip>
                      )
                    }
                  />
                ))
              }
            </PagedList>
          )}
        </SettingsCard>
        <SettingsCard title="Inbox" line="What clients sent. It waits here until you accept it.">
          {note2 ? (
            <p role="status" className="oks-status-line">
              {note2}
            </p>
          ) : null}
          {inbox.length === 0 ? (
            <p className="oks-set-empty">Nothing has been sent yet.</p>
          ) : (
            <div className="oks-set-list">
              <ul aria-label="Inbox">
                {inbox.map((i) => (
                  <ListRow
                    key={i.id}
                    mark={i.kind === "file" ? MARKS.image : MARKS.file}
                    name={`${i.kind === "file" ? i.fileName : "Text"} for ${i.linkLabel}`}
                    line={
                      <>
                        {i.sender ? `From ${i.sender} · ` : ""}
                        {day(i.createdAt)}
                        {i.kind === "file" ? ` · ${i.mime}, ${size(i.sizeBytes)}` : ""}
                        {i.status === "accepted" ? " · accepted" : ""}
                        {i.kind === "text" && i.status === "pending" ? (
                          <span className="oks-inbox-text">{i.text}</span>
                        ) : null}
                      </>
                    }
                    end={
                      <span className="oks-collect-actions">
                        {i.status === "pending" ? (
                          <Button
                            size="sm"
                            color="primary"
                            onPress={() => void act("accept", i.id)}
                          >
                            {i.kind === "file"
                              ? `Accept ${i.fileName} into the library`
                              : "Accept the text as a draft page"}
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="ghost"
                          color="danger"
                          onPress={() => void act("discard", i.id)}
                        >
                          {i.kind === "file" ? `Throw away ${i.fileName}` : "Throw away this text"}
                        </Button>
                      </span>
                    }
                  />
                ))}
              </ul>
            </div>
          )}
        </SettingsCard>
      </div>
    </SettingsFrame>
  );
}
