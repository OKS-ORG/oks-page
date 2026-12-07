"use client";
// The sign-in screen of the admin. It talks to Better Auth's own route; a wrong password gets a plain sentence. When the
// account uses two-factor, a second step asks for the code from the authenticator app, in six boxes (or a backup code).
import { Alert, Button, PasswordField, TextField } from "oks-ui";
import { useState, type FormEvent, type ReactNode } from "react";
import { request } from "./admin-request";
import { CodeBoxes } from "./code-boxes";
import { adminMove } from "./admin-navigation";

const MESSAGES: Record<number, string> = {
  401: "The email or the password is wrong.",
  403: "The email or the password is wrong.",
  429: "Too many tries. Wait a minute and try again.",
};

const CODE_MESSAGES: Record<number, string> = {
  401: "That code is not right. Try the newest code, or use a backup code.",
  403: "Your sign-in took too long. Start again with your password.",
  429: "Too many tries. Wait a minute and try again.",
};

/** Sign-in keeps its own words for each refusal, so the server's words are never shown here. */
const said = (answer: { status: number; message: string }, words: Record<number, string>) =>
  answer.status === 0
    ? answer.message
    : (words[answer.status] ?? "Sign-in did not work. Try again.");

export function LoginScreen({
  before,
  after,
}: {
  /** What stands above and below the password form (a passkey, the email links); the code step shows neither. */
  before?: ReactNode;
  after?: ReactNode;
}) {
  // The email is kept for "Back to sign in"; the password never is (the field starts empty again).
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"password" | "code">("password");
  const [backup, setBackup] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The fields keep their own text and are read here: on a slow connection someone may type before this script runs,
    // and text held only in the browser's field would otherwise be lost or sent empty (step 292).
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    setEmail(email);
    setProblem(null);
    setBusy(true);
    const answer = await request<{ twoFactorRedirect?: boolean }>("/api/auth/sign-in/email", {
      json: { email, password },
    });
    if (answer.ok) {
      if (answer.body?.twoFactorRedirect) {
        setStep("code");
        setBusy(false);
        return;
      }
      adminMove("/admin");
      return;
    }
    setProblem(said(answer, MESSAGES));
    setBusy(false);
  }

  async function submitCode(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setBusy(true);
    const answer = await request(
      backup ? "/api/auth/two-factor/verify-backup-code" : "/api/auth/two-factor/verify-totp",
      { json: { code: code.replace(/\s+/g, "") } },
    );
    if (answer.ok) {
      adminMove("/admin");
      return;
    }
    setProblem(said(answer, CODE_MESSAGES));
    setBusy(false);
  }

  if (step === "code") {
    const to = (next: () => void) => () => {
      next();
      setCode("");
      setProblem(null);
    };
    return (
      <>
        <h1>{backup ? "Use a backup code" : "Enter your code"}</h1>
        <p>
          {backup
            ? "Type one of your backup codes. Each one works once."
            : "Open your authenticator app and type the 6 digits it shows."}
        </p>
        <form method="post" onSubmit={submitCode} aria-label="Two-factor code">
          {problem ? <Alert color="danger" title="Not signed in" description={problem} /> : null}
          {backup ? (
            <TextField
              name="code"
              label="Backup code"
              required
              value={code}
              onChange={setCode}
              autoComplete="one-time-code"
            />
          ) : (
            <CodeBoxes label="Code from your authenticator app" value={code} onChange={setCode} />
          )}
          <Button type="submit" color="primary" isDisabled={busy}>
            Verify
          </Button>
          <div className="oks-entry-links">
            <button type="button" onClick={to(() => setBackup(!backup))}>
              {backup ? "Use the app instead" : "Lost your phone? Use a backup code"}
            </button>
            <button
              type="button"
              onClick={to(() => {
                setBackup(false);
                setStep("password");
              })}
            >
              Back to sign in
            </button>
          </div>
        </form>
      </>
    );
  }

  return (
    <>
      <h1>Sign in</h1>
      <p>Welcome back. Sign in to look after your site.</p>
      {before}
      <form method="post" onSubmit={submit} aria-label="Sign in">
        {problem ? <Alert color="danger" title="Not signed in" description={problem} /> : null}
        <TextField
          name="email"
          label="Email"
          type="email"
          required
          defaultValue={email}
          autoComplete="username"
        />
        <PasswordField name="password" label="Password" required autoComplete="current-password" />
        <Button type="submit" color="primary" isDisabled={busy}>
          Sign in
        </Button>
      </form>
      {after}
    </>
  );
}
