"use client";
// The sign-in screen of the admin, drawn as the board shows it (Batch 9, step 297). It talks to Better Auth's own route;
// a wrong password gets a plain sentence, too many tries a countdown, and an ended session "Sign in again", which goes
// back to the page that was open. When the account uses two-factor, a second step asks for the code from the
// authenticator app, in six boxes (or a backup code).
import { Alert, Button, PasswordField, SwitchField, TextField } from "oks-ui";
import { useEffect, useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { CodeBoxes } from "./code-boxes";
import { adminMove } from "./admin-navigation";
import { Icon, ICONS } from "./entry-parts";
import { PasskeySignIn } from "./passkey-sign-in";
import { SignInLinkButton, SignInLinkForm } from "./sign-in-link-form";
import { clock, LAST_PAGE_KEY, nextPage } from "./last-admin-page";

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

type Problem = { kind: "wrong" | "other"; words?: string } | null;

/** The key in a soft square above "Enter your code", as the other steps show their picture. */
const EntryHeroIcon = () => (
  <span className="oks-entry-hero" data-tone="accent">
    <Icon d={ICONS.key} size={24} />
  </span>
);

export function LoginScreen({
  site,
  passkeys,
  again,
  forgot,
  signInLink = false,
  linkFailed = false,
  join = false,
}: {
  /** The site's name: "Sign in to manage Rosa's Bakery." */
  site: string;
  /** Whether this site can use passkeys (a real host name). */
  passkeys: boolean;
  /** The session ended on its own (a sign-in cookie is still there): "Sign in again". */
  again: boolean;
  /** Whether "Forgot password?" is offered. */
  forgot: boolean;
  /** "Email me a link" is offered (email works and the owner keeps it on). */
  signInLink?: boolean;
  /** A sign-in link that did not work brought the person here: the link form opens with a note. */
  linkFailed?: boolean;
  /** The site takes sign-ups: a link to the join page under the form. */
  join?: boolean;
}) {
  // The email is kept for "Back to sign in"; the password never is (the field starts empty again).
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"password" | "code">("password");
  const [backup, setBackup] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  const [codeProblem, setCodeProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(false);
  const [wait, setWait] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [linkOpen, setLinkOpen] = useState(linkFailed && signInLink);

  // The countdown of "Too many tries": one tick a second until the form opens again.
  useEffect(() => {
    if (wait <= 0) return;
    const tick = window.setTimeout(() => setWait((left) => left - 1), 1000);
    return () => window.clearTimeout(tick);
  }, [wait]);

  const goOn = () => {
    let stored: string | null = null;
    try {
      stored = window.sessionStorage.getItem(LAST_PAGE_KEY);
    } catch {
      // Storage switched off: the dashboard it is.
    }
    adminMove(nextPage(again, stored));
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (wait > 0) return;
    // The fields keep their own text and are read here: on a slow connection someone may type before this script runs,
    // and text held only in the browser's field would otherwise be lost or sent empty (step 292).
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    setEmail(email);
    setProblem(null);
    setBusy(true);
    const answer = await request<{ twoFactorRedirect?: boolean; retryAfterSeconds?: number }>(
      "/api/auth/sign-in/email",
      {
        json: { email, password, rememberMe: remember },
      },
    );
    setBusy(false);
    if (answer.ok) {
      if (answer.body?.twoFactorRedirect) {
        setStep("code");
        return;
      }
      goOn();
      return;
    }
    // The address limit says how long in a header, the account limit (which doubles) in the answer.
    if (answer.status === 429)
      setWait(Math.max(answer.retryAfter ?? 0, Number(answer.body?.retryAfterSeconds) || 0) || 60);
    else if (answer.status === 401 || answer.status === 403) setProblem({ kind: "wrong" });
    else setProblem({ kind: "other", words: said(answer, {}) });
  }

  async function submitCode(event: FormEvent) {
    event.preventDefault();
    setCodeProblem(null);
    setBusy(true);
    const answer = await request(
      backup ? "/api/auth/two-factor/verify-backup-code" : "/api/auth/two-factor/verify-totp",
      { json: { code: code.replace(/\s+/g, "") } },
    );
    if (answer.ok) {
      goOn();
      return;
    }
    setCodeProblem(said(answer, CODE_MESSAGES));
    setBusy(false);
  }

  if (step === "code") {
    const to = (next: () => void) => () => {
      next();
      setCode("");
      setCodeProblem(null);
    };
    return (
      <>
        <EntryHeroIcon />
        <h1>{backup ? "Use a backup code" : "Enter your code"}</h1>
        <p className="oks-gate-lead">
          {backup
            ? "Type one of your backup codes. Each one works once."
            : "Open your authenticator app and type the 6 digits it shows."}
        </p>
        <form
          method="post"
          onSubmit={submitCode}
          aria-label="Two-factor code"
          className="oks-gate-form"
        >
          {codeProblem ? (
            <Alert color="danger" title="Not signed in" description={codeProblem} />
          ) : null}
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
          <Button type="submit" color="primary" className="oks-gate-main" isDisabled={busy}>
            Verify
          </Button>
          <div className="oks-entry-links">
            <Button variant="link" onPress={to(() => setBackup(!backup))}>
              {backup ? "Use the app instead" : "Lost your phone? Use a backup code"}
            </Button>
            <Button
              variant="link"
              onPress={to(() => {
                setBackup(false);
                setStep("password");
              })}
            >
              Back to sign in
            </Button>
          </div>
        </form>
      </>
    );
  }

  const wrong = problem?.kind === "wrong";
  if (linkOpen) return <SignInLinkForm failed={linkFailed} onBack={() => setLinkOpen(false)} />;
  const ways = (passkeys && !again) || (signInLink && !again);
  // The passkey part keeps its place among the children, so it stays mounted while its waiting screen shows.
  return (
    <>
      {waiting ? null : <h1>{again ? "Sign in again" : "Welcome back"}</h1>}
      {waiting ? null : (
        <p className="oks-gate-lead">
          {again ? "Welcome back. Sign in to carry on." : `Sign in to manage ${site}.`}
        </p>
      )}
      {waiting ? null : (
        <form method="post" onSubmit={submit} aria-label="Sign in" className="oks-gate-form">
          {again && !problem && wait <= 0 ? (
            <Alert
              color="info"
              title="We signed you out to keep your site safe."
              description="After you sign in, you go back to the page you were on."
            />
          ) : null}
          {wait > 0 ? (
            <Alert
              color="warning"
              title={`Too many tries. Please wait ${clock(wait)}.`}
              description="This keeps your site safe. After more wrong tries, the wait gets longer."
            />
          ) : wrong ? (
            <Alert
              color="danger"
              title="That email or password is not right."
              description="Check them and try again."
            />
          ) : problem ? (
            <Alert color="danger" title="Not signed in" description={problem.words} />
          ) : null}
          <TextField
            name="email"
            label="Email"
            type="email"
            required
            defaultValue={email}
            autoComplete="username"
            placeholder="anna@example.com"
            startIcon={<Icon d={ICONS.mailLine} size={18} />}
            error={wrong}
          />
          <div className="oks-entry-password">
            <PasswordField
              name="password"
              label="Password"
              required
              autoComplete="current-password"
              placeholder="Your password"
              startIcon={<Icon d={ICONS.lockLine} size={18} />}
              error={wrong}
            />
            {forgot ? (
              <a className="oks-entry-forgot" href="/admin/forgot-password">
                Forgot password?
              </a>
            ) : null}
          </div>
          {wait > 0 ? null : (
            <SwitchField
              name="remember"
              label="Keep me signed in"
              labelPlacement="right"
              checked={remember}
              onChange={setRemember}
            />
          )}
          {wait > 0 ? (
            <Button type="submit" variant="bordered" className="oks-gate-main" isDisabled>
              {`Try again in ${clock(wait)}`}
            </Button>
          ) : (
            <Button type="submit" color="primary" className="oks-gate-main" isDisabled={busy}>
              Sign in
              <Icon d={ICONS.forward} size={18} />
            </Button>
          )}
        </form>
      )}
      {ways && !waiting ? (
        <div className="oks-gate-or" aria-hidden="true">
          <span />
          or
          <span />
        </div>
      ) : null}
      {ways ? (
        <div className="oks-gate-ways">
          {passkeys && !again ? <PasskeySignIn onWaiting={setWaiting} onSignedIn={goOn} /> : null}
          {signInLink && !again && !waiting ? (
            <SignInLinkButton onOpen={() => setLinkOpen(true)} />
          ) : null}
        </div>
      ) : null}
      {waiting || again ? null : (
        <p className="oks-gate-note">
          {join ? (
            <>
              New here? <a href="/admin/sign-up">Ask to join</a>
            </>
          ) : (
            "New to the team? Use the invitation link you were sent."
          )}
        </p>
      )}
    </>
  );
}
