"use client";
// "Email me a link" on the sign-in page (spec 13, section 5; sign-in.html), shown only when email works and the owner
// keeps it on (Settings › Users and sign-up). The button sits beside "Use a passkey"; pressed, the sign-in form steps
// aside for the link form. The answer is the same for any address, so nobody can learn which addresses have an account.
import { Alert, Button, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { Icon, ICONS } from "./entry-parts";

export function SignInLinkButton({ onOpen }: { onOpen: () => void }) {
  return (
    <Button variant="bordered" className="oks-gate-way" onPress={onOpen}>
      <Icon d={ICONS.linkMail} size={18} />
      Email me a link
    </Button>
  );
}

export function SignInLinkForm({ failed, onBack }: { failed: boolean; onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("");
    setBusy(true);
    const answer = await request("/api/auth/sign-in/magic-link", {
      json: { email: email.trim() },
      fallback: "No link could be sent. Try again later.",
    });
    if (!answer.ok) setProblem(answer.message);
    else
      setNote(
        `If ${email.trim()} has an account here, an email is on its way. The link works for 15 minutes.`,
      );
    setBusy(false);
  }

  return (
    <section aria-labelledby="sign-in-link">
      <h1 id="sign-in-link">Sign in with a link</h1>
      <p className="oks-gate-lead">
        We email you a link that signs you in. It works for 15 minutes.
      </p>
      <form
        method="post"
        className="oks-gate-form"
        onSubmit={(event) => void send(event)}
        aria-labelledby="sign-in-link"
      >
        {failed ? (
          <Alert
            color="warning"
            title="That sign-in link did not work"
            description="It was more than 15 minutes old or already used. Ask for a new one, or sign in with your password."
          />
        ) : null}
        {problem ? <Alert color="danger" title="Not sent" description={problem} /> : null}
        <TextField
          name="email"
          label="Email for the link"
          type="email"
          required
          autoComplete="email"
          placeholder="anna@example.com"
          startIcon={<Icon d={ICONS.mailLine} size={18} />}
          value={email}
          onChange={setEmail}
          description="Links work for a confirmed address of an account without two-factor sign-in. Otherwise the email says how to sign in."
        />
        <Button
          type="submit"
          color="primary"
          className="oks-gate-main"
          isDisabled={busy || !email.trim()}
        >
          Send the link
        </Button>
        <p role="status" className="oks-status-line">
          {note}
        </p>
      </form>
      <p className="oks-entry-back">
        <Button variant="link" onPress={onBack}>
          <Icon d={ICONS.back} size={16} />
          Back to sign in
        </Button>
      </p>
    </section>
  );
}
