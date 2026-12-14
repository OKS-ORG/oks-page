"use client";
// The sign-up form: a name and an email address. A field people never see catches programs that fill in every box. The
// answer is the same whatever happened, so the page never tells whether an address already has an account.
import { Alert, Button, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { EntryHero, Icon, ICONS } from "./entry-parts";

export function SignUpForm({ approve }: { approve: boolean }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [trap, setTrap] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    const answer = await request("/api/sign-up", {
      json: { name, email, _hp: trap },
      fallback: "Your request could not be sent. Try again.",
    });
    setBusy(false);
    if (answer.ok) setDone(true);
    else setProblem(answer.message);
  }

  if (done)
    return (
      <>
        <EntryHero d={ICONS.sent} tone="accent" />
        <h1>{approve ? "Your request was sent" : "Check your email"}</h1>
        <p role="status" className="oks-gate-lead">
          {approve
            ? `When someone who runs the site says yes, an email with a link comes to ${email}. Open it to choose your password.`
            : `If this address can join, an email with a link is on its way to ${email}. Open it to choose your password.`}
        </p>
      </>
    );
  return (
    <>
      <EntryHero d={ICONS.userAdd} tone="accent" />
      <h1>Join this site</h1>
      <p className="oks-gate-lead">
        {approve
          ? "Ask to join. Someone who runs the site says yes first, then you get an email to choose your password."
          : "You get an email with a link. Open it to choose your password."}
      </p>
      <form
        method="post"
        onSubmit={(event) => void send(event)}
        aria-label="Join this site"
        className="oks-gate-form"
      >
        {problem ? <Alert color="danger" title="Not sent" description={problem} /> : null}
        <TextField
          label="Your name"
          required
          maxLength={100}
          autoComplete="name"
          startIcon={<Icon d={ICONS.user} size={18} />}
          value={name}
          onChange={setName}
        />
        <TextField
          label="Email"
          type="email"
          required
          maxLength={200}
          autoComplete="email"
          startIcon={<Icon d={ICONS.mailLine} size={18} />}
          value={email}
          onChange={setEmail}
        />
        <div className="oks-trap" aria-hidden="true">
          <TextField
            label="Leave this empty"
            tabIndex={-1}
            autoComplete="off"
            value={trap}
            onChange={setTrap}
          />
        </div>
        <Button type="submit" color="primary" className="oks-gate-main" isDisabled={busy}>
          {approve ? "Ask to join" : "Send me the link"}
          <Icon d={ICONS.forward} size={18} />
        </Button>
      </form>
    </>
  );
}
