"use client";
// The screens of a password reset, drawn as the board shows them (Batch 9, step 297): ask for the link, "Check your
// email", choose the new password, "This link has expired" and "Password changed". They talk to Better Auth's own routes.
// The first answer is the same whether or not the address has an account, so nobody can find out who does.
import { Alert, Button, PasswordField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { BackToSignIn, EntryHero, EntryNote, Icon, ICONS } from "./entry-parts";
import { PasswordStrength } from "./password-strength";

const NO_EMAIL = (
  <>
    Ask another administrator, or run <code>oks user reset</code> on the server.
  </>
);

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
        <p className="oks-gate-lead">
          This site cannot send email yet, so a reset link cannot be sent.
        </p>
        <EntryNote title="How to get back in" tone="blue" d={ICONS.key}>
          {NO_EMAIL}
        </EntryNote>
        <BackToSignIn />
      </>
    );

  if (sent)
    return (
      <>
        <EntryHero d={ICONS.sent} tone="accent" />
        <h1>Check your email</h1>
        <p role="status" className="oks-gate-lead">
          If <b>{email}</b> has an account, a link is on its way. It works for one hour, and only
          once.
        </p>
        {problem ? <Alert color="danger" title="Not sent" description={problem} /> : null}
        {again ? <Alert color="success" title="Sent again" /> : null}
        <a className="oks-gate-button" href="/admin/login">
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
      <p className="oks-gate-lead">Type your email. We will send you a link.</p>
      <form
        method="post"
        onSubmit={submit}
        aria-label="Ask for a new password"
        className="oks-gate-form"
      >
        {problem ? <Alert color="danger" title="Not sent" description={problem} /> : null}
        <TextField
          name="email"
          label="Email"
          type="email"
          required
          autoFocus
          placeholder="anna@example.com"
          startIcon={<Icon d={ICONS.mailLine} size={18} />}
          value={email}
          onChange={setEmail}
        />
        <Button type="submit" color="primary" className="oks-gate-main" isDisabled={busy}>
          Send reset link
          <Icon d={ICONS.forward} size={18} />
        </Button>
      </form>
      <EntryNote title="No email on your account?" d={ICONS.question}>
        {NO_EMAIL}
      </EntryNote>
      <BackToSignIn />
    </>
  );
}

/** "This link has expired": also for a link that is not complete. */
export function ExpiredLink() {
  return (
    <>
      <EntryHero d={ICONS.linkOff} tone="warn" />
      <h1>This link has expired</h1>
      <p className="oks-gate-lead">
        Reset links work for one hour, and only once. It may be older than one hour, or already
        used.
      </p>
      <a className="oks-gate-button" data-main="true" href="/admin/forgot-password">
        Send me a new link
        <Icon d={ICONS.forward} size={18} />
      </a>
      <BackToSignIn />
    </>
  );
}

/** The second box of every new password (password-new.html): "Passwords match" once they do. */
export function ConfirmPassword({
  password,
  value,
  onChange,
}: {
  password: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const same = value !== "" && value === password;
  const differs = value !== "" && !password.startsWith(value) && value !== password;
  return (
    <div className="oks-entry-field">
      <PasswordField
        name="confirm"
        label="Confirm password"
        required
        autoComplete="new-password"
        startIcon={<Icon d={ICONS.lockLine} size={18} />}
        error={differs}
        value={value}
        onChange={onChange}
      />
      <p
        className="oks-entry-match"
        data-state={same ? "same" : differs ? "differs" : "empty"}
        aria-live="polite"
      >
        {same ? (
          <>
            <Icon d={ICONS.ok} size={16} />
            Passwords match
          </>
        ) : differs ? (
          "The passwords are not the same yet."
        ) : null}
      </p>
    </div>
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
  const [confirm, setConfirm] = useState("");
  const [state, setState] = useState<"form" | "done" | "expired">("form");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    if (confirm !== password) {
      setProblem("The two passwords are not the same. Type the new one again in both boxes.");
      return;
    }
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
        <EntryHero d={ICONS.ok} tone="ok" />
        <h1>Password changed</h1>
        <p role="status" className="oks-gate-lead">
          Use your new password to sign in. You were signed out on your other devices.
        </p>
        <a className="oks-gate-button" data-main="true" href="/admin/login">
          Sign in
          <Icon d={ICONS.forward} size={18} />
        </a>
        <EntryNote title="Was this not you?" tone="amber" d={ICONS.shieldAlert}>
          Ask another administrator to check the audit log.
        </EntryNote>
      </>
    );
  return (
    <>
      <h1>Choose a new password</h1>
      <p className="oks-gate-lead">Pick one you do not use on any other site.</p>
      <form
        method="post"
        onSubmit={submit}
        aria-label="Choose a new password"
        className="oks-gate-form"
      >
        {problem ? <Alert color="danger" title="Not changed" description={problem} /> : null}
        <div className="oks-entry-field">
          <PasswordField
            name="password"
            label="New password"
            required
            autoFocus
            autoComplete="new-password"
            description={`At least ${shortest} characters. A few random words work well.`}
            startIcon={<Icon d={ICONS.lockLine} size={18} />}
            value={password}
            onChange={setPassword}
          />
          <PasswordStrength password={password} shortest={shortest} />
        </div>
        <ConfirmPassword password={password} value={confirm} onChange={setConfirm} />
        <Button type="submit" color="primary" className="oks-gate-main" isDisabled={busy}>
          Save new password
          <Icon d={ICONS.forward} size={18} />
        </Button>
      </form>
      <BackToSignIn />
    </>
  );
}
