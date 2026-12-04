"use client";
// The form of /collect/<token>: a name, some text and files. It sends them as one form and tells the client, in words, what
// arrived or what was wrong.
import { Alert, Button, TextAreaField, TextField } from "oks-ui";
// A public page: the root layout does not bring the parts' styles (layout.tsx).
import "oks-ui/components.css";
import { useState } from "react";
import { request } from "./admin-request";

export function CollectForm({
  token,
  filesLeft,
  megabytesLeft,
  textLeft,
}: {
  token: string;
  filesLeft: number;
  megabytesLeft: number;
  textLeft: number;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState("");

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setProblem("");
    setDone("");
    const answer = await request<{ ok?: boolean; texts?: number; files?: number }>(
      `/api/collect/${encodeURIComponent(token)}`,
      { body: new FormData(form), fallback: "It could not be sent. Please try again." },
    );
    setBusy(false);
    const body = answer.body;
    if (!answer.ok || !body?.ok) {
      setProblem(answer.message || "It could not be sent. Please try again.");
      return;
    }
    const parts = [
      body.texts ? "your text" : "",
      body.files ? `${body.files} file${body.files === 1 ? "" : "s"}` : "",
    ].filter(Boolean);
    setDone(`Thank you. ${parts.join(" and ")} arrived. You can send more with this link.`);
    form.reset();
  }

  return (
    <form onSubmit={(event) => void send(event)}>
      {problem ? <Alert color="danger" title="Not sent" description={problem} /> : null}
      {done ? <Alert color="success" title="Sent" description={done} /> : null}
      <TextField
        name="sender"
        label="Your name (so we know who sent it)"
        maxLength={80}
        autoComplete="name"
      />
      {textLeft > 0 ? (
        <TextAreaField name="text" label="Text for the page" rows={8} maxLength={textLeft} />
      ) : null}
      {filesLeft > 0 && megabytesLeft > 0 ? (
        <label className="oks-visitor-file">
          Pictures and files (up to {filesLeft}, {megabytesLeft} MB together)
          <input name="files" type="file" multiple />
        </label>
      ) : null}
      <input
        name="_hp"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        style={{ position: "absolute", insetInlineStart: "-9999px" }}
      />
      <div>
        <Button type="submit" color="primary" isDisabled={busy}>
          {busy ? "Sending…" : "Send"}
        </Button>
      </div>
    </form>
  );
}
