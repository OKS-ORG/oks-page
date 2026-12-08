"use client";
// The screens of a password reset, drawn as the board shows them (Batch 9, step 297): ask for the link, "Check your
// email", choose the new password, "This link has expired" and "Password changed". They talk to Better Auth's own routes.
// The first answer is the same whether or not the address has an account, so nobody can find out who does.
import { Alert, Button, PasswordField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { BackToSignIn, EntryHero, EntryNote, ICONS } from "./entry-parts";
import { PasswordStrength } from "./password-strength";

const NO_EMAIL = "Ask another administrator, or run oks user reset on the server.";

export function ForgotPasswordForm({ works }: { works: boolean }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [again, setAgain] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setProblem(null);
    setBusy(true);
    const answer = await request("/api/auth/request-password-reset", {
      json: { email, redirectTo: "/admin/reset-password" },
    });
    setBusy(false);
    // The same words for any refusal, so nobody learns which addresses have an account.
    if (answer.status === 0) setProblem(answer.message);
    else if (answer.status === 429) setProblem("Too many tries. Wait a minute and try again.");
    else if (!answer.ok) setProblem("It did not work. Try again in a moment.");
    else return true;
    return false;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await send()) setSent(true);
  }

  if (!works)
    return (
      <>
        <h1>Reset your password</h1>
        <p>This site cannot send email yet, so a reset link cannot be sent.</p>
        <EntryNote title="How to get back in">{NO_EMAIL}</EntryNote>
        <BackToSignIn />
      </>
    );

  if (sent)
    return (
      <>
        <EntryHero d={ICONS.mail} tone="ok" />
        <h1>Check your email</h1>
        <p role="status">
          If {email} has an account, a link is on its way. It works for one hour, and only once.
        </p>
        {problem ? <Alert color="danger" title="Not sent" description={problem} /> : null}
        {again ? <Alert color="success" title="Sent again" /> : null}
        <a className="oks-link-button oks-entry-wide" href="/admin/login">
          Back to sign in
        </a>
        <Button
          variant="link"
          className="oks-entry-center"
          isDisabled={busy}
          onPress={() => void send().then((ok) => setAgain(ok))}
        >
          No email after a few minutes? Send it again
        </Button>
      </>
    );

  return (
    <>
      <h1>Reset your password</h1>
      <p>Type your email. We will send you a link.</p>
      <form onSubmit={submit} aria-label="Ask for a new password">
        {problem ? <Alert color="danger" title="Not sent" description={problem} /> : null}
        <TextField
          name="email"
          label="Email"
          type="email"
          required
          autoFocus
          placeholder="anna@example.com"
          value={email}
          onChange={setEmail}
        />
        <Button type="submit" color="primary" isDisabled={busy}>
          Send reset link
        </Button>
      </form>
      <EntryNote title="No email on your account?">{NO_EMAIL}</EntryNote>
      <BackToSignIn />
    </>
  );
}

/** "This link has expired": also for a link that is not complete. */
export function ExpiredLink() {
  return (
    <>
      <h1>This link has expired</h1>
      <p>Reset links work for one hour, and only once.</p>
      <Alert
        color="warning"
        title="This link can no longer be used."
        description="It may be older than one hour, or already used."
      />
      <a className="oks-link-button oks-link-main oks-entry-wide" href="/admin/forgot-password">
        Send me a new link
      </a>
      <BackToSignIn />
    </>
  );
}

export function ResetPasswordForm({
  token,
  shortest,
}: {
  token: string;
  /** The shortest password the site accepts (Settings > Security). */
  shortest: number;
}) {
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"form" | "done" | "expired">("form");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setBusy(true);
    const answer = await request<{ code?: string; message?: string }>("/api/auth/reset-password", {
      json: { newPassword: password, token },
    });
    const body = answer.body;
    setBusy(false);
    if (answer.ok) setState("done");
    else if (answer.status === 0) setProblem(answer.message);
    else if (body?.code === "PASSWORD_TOO_SHORT")
      setProblem(body.message ?? "The password is too short.");
    else if (body?.code === "INVALID_TOKEN" || answer.status === 400) setState("expired");
    else setProblem("It did not work. Try again in a moment.");
  }

  if (state === "expired") return <ExpiredLink />;
  if (state === "done")
    return (
      <>
        <EntryHero d={ICONS.check} tone="ok" />
        <h1>Password changed</h1>
        <p role="status">
          Use your new password to sign in. You were signed out on your other devices.
        </p>
        <a className="oks-link-button oks-link-main oks-entry-wide" href="/admin/login">
          Sign in
        </a>
        <EntryNote title="Was this not you?">
          Ask another administrator to check the audit log.
        </EntryNote>
      </>
    );
  return (
    <>
      <h1>Choose a new password</h1>
      <p>Use at least {shortest} characters. A few random words work well.</p>
      <form method="post" onSubmit={submit} aria-label="Choose a new password">
        {problem ? <Alert color="danger" title="Not changed" description={problem} /> : null}
        <div className="oks-entry-field">
          <PasswordField
            name="password"
            label="New password"
            required
            autoFocus
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
          />
          <PasswordStrength password={password} shortest={shortest} />
        </div>
        <Button type="submit" color="primary" isDisabled={busy}>
          Save new password
        </Button>
      </form>
    </>
  );
}
