"use client";
// The parts of the setup wizard that come once the site and the owner's account exist: the frame every step is drawn in,
// two-factor sign-in (which can be skipped) and its backup codes. The owner is signed in by then, so these use the same
// routes as "Your account".
import { Alert, Button, Checkbox } from "oks-ui";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { request } from "./admin-request";
import { CodeBoxes } from "./code-boxes";
import { qrOf } from "./qr";

/** The board's five steps: Your site, Your account, Admin look, Content, Done. */
export const WIZARD_STEPS = 5;

const STEPS: [string, string][] = [
  ["Your site", "Name and language"],
  ["Your account", "How you sign in"],
  ["Admin look", "How your dashboard looks"],
  ["Content", "Sample pages or empty"],
  ["Done", "Your next steps"],
];

const TICK = "M5 12.5l4.5 4.5L19 7.5";

/**
 * The frame every step is drawn in (setup-*.html): the steps on the left, with what was answered under each finished one,
 * the step's own words in the middle, and its preview or help on the right.
 */
export function WizardFrame({
  step,
  title,
  line,
  answered = [],
  aside,
  asideLabel = "Preview",
  top,
  children,
}: {
  /** Counted from 1. */
  step: number;
  title: string;
  line: ReactNode;
  /** What was answered on each finished step, shown under its name. */
  answered?: string[];
  /** The preview or the help beside the step. */
  aside?: ReactNode;
  /** The name of the right side for screen readers. */
  asideLabel?: string;
  /** Drawn above the kicker, as the tick of the last step. */
  top?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="oks-wz" data-aside={aside ? "true" : "false"}>
      <nav className="oks-wz-steps" aria-label="Setup steps">
        <ol>
          {STEPS.map(([name, note], i) => {
            const n = i + 1;
            const state = n < step ? "done" : n === step ? "now" : "later";
            return (
              <li key={name} data-state={state} aria-current={state === "now" ? "step" : undefined}>
                <span className="oks-wz-dot" aria-hidden="true">
                  {state === "done" ? (
                    <svg
                      viewBox="0 0 24 24"
                      width="14"
                      height="14"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d={TICK} />
                    </svg>
                  ) : (
                    n
                  )}
                </span>
                <span className="oks-wz-step-text">
                  <span className="oks-wz-step-name">{name}</span>
                  <span className="oks-wz-step-note">
                    {state === "done" ? (answered[i] ?? note) : note}
                  </span>
                  {state === "done" ? <span className="oks-sr-only"> (done)</span> : null}
                </span>
              </li>
            );
          })}
        </ol>
      </nav>
      <div className="oks-wz-main">
        {top}
        <p className="oks-wz-kicker">{"Step " + step + " of " + WIZARD_STEPS}</p>
        <h1>{title}</h1>
        <p className="oks-wz-line">{line}</p>
        {children}
      </div>
      {aside ? (
        <aside className="oks-wz-aside" aria-label={asideLabel}>
          {aside}
        </aside>
      ) : null}
    </div>
  );
}

/** The bar at the bottom: Back (or nothing), where the person is, and the way on. */
export function WizardFoot({
  step,
  back,
  children,
}: {
  step: number;
  back?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="oks-wz-foot">
      <div className="oks-wz-foot-in">
        <div className="oks-wz-foot-start">{back}</div>
        <p className="oks-wz-count" aria-hidden="true">
          <b>{step}</b> of {WIZARD_STEPS}
        </p>
        <div className="oks-wz-foot-end">{children}</div>
      </div>
    </div>
  );
}

/** An arrow after the words of the main button. */
export const Onward = () => (
  <svg
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5 12h14 M13 6l6 6-6 6" />
  </svg>
);

/** Back, with its arrow. */
export function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Button variant="bordered" onPress={onPress} className="oks-wz-back">
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M19 12H5 M11 6l-6 6 6 6" />
      </svg>
      Back
    </Button>
  );
}

const twoFactor = <T,>(path: string, data: Record<string, unknown>) =>
  request<T>(`/api/auth/two-factor/${path}`, { json: data });

export function TwoFactorStep({
  password,
  onDone,
  onSkip,
}: {
  /** The password just chosen: turning two-factor on asks for it. */
  password: string;
  onDone: (backupCodes: string[]) => void;
  onSkip: () => void;
}) {
  const [setup, setSetup] = useState<{ uri: string; backupCodes: string[] } | null>(null);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef(false);

  const prepare = useCallback(async () => {
    const r = await twoFactor<{ totpURI: string; backupCodes: string[] }>("enable", { password });
    if (!r.ok || !r.body) {
      setProblem(
        r.status === 0
          ? r.message
          : "Two-factor sign-in could not be started. Try again, or skip it for now.",
      );
      return;
    }
    setProblem(null);
    setSetup({ uri: r.body.totpURI, backupCodes: r.body.backupCodes });
  }, [password]);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void prepare();
  }, [prepare]);

  async function finish(event: FormEvent) {
    event.preventDefault();
    if (!setup) return;
    setProblem(null);
    setBusy(true);
    const r = await twoFactor("verify-totp", { code });
    if (r.ok) {
      onDone(setup.backupCodes);
      return;
    }
    setProblem(
      r.status === 0 ? r.message : "That code is not right. Type the newest code from the app.",
    );
    setBusy(false);
  }

  return (
    <>
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <form method="post" aria-label="Set up two-factor sign-in" onSubmit={finish}>
        {setup ? (
          <div className="oks-tfa">
            <div className="oks-tfa-scan">
              <img
                src={qrOf(setup.uri)}
                width={160}
                height={160}
                alt="QR code for your authenticator app"
              />
              <span>Cannot scan? Type this key:</span>
              <code>{new URL(setup.uri).searchParams.get("secret") ?? ""}</code>
            </div>
            <div className="oks-tfa-do">
              <ol>
                <li>
                  <strong>Install an authenticator app</strong>
                  <span>Any app that makes one-time codes works.</span>
                </li>
                <li>
                  <strong>Scan the picture</strong>
                  <span>Or type the key by hand.</span>
                </li>
                <li>
                  <strong>Type the 6-digit code</strong>
                  <span>A new code appears every 30 seconds.</span>
                </li>
              </ol>
              <CodeBoxes label="Code from your app" value={code} onChange={setCode} />
            </div>
          </div>
        ) : (
          <p role="status">{problem ? "" : "Getting your picture ready…"}</p>
        )}
        <WizardFoot step={2}>
          <Button variant="ghost" onPress={onSkip}>
            Skip for now
          </Button>
          {setup ? (
            <Button type="submit" color="primary" isDisabled={busy}>
              Verify and continue
              <Onward />
            </Button>
          ) : (
            <Button
              color="primary"
              isDisabled={!problem}
              onPress={() => {
                setProblem(null);
                void prepare();
              }}
            >
              Try again
            </Button>
          )}
        </WizardFoot>
      </form>
    </>
  );
}

export function BackupStep({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [note, setNote] = useState("");
  const text = `${codes.join("\n")}\n`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setNote("Copied.");
    } catch {
      setNote("They could not be copied. Download them, or write them down.");
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "backup-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <ul aria-label="Backup codes" className="oks-codes">
        {codes.map((c) => (
          <li key={c}>
            <code>{c}</code>
          </li>
        ))}
      </ul>
      <div className="oks-codes-actions">
        <Button variant="bordered" onPress={() => void copy()}>
          Copy all
        </Button>
        <Button variant="bordered" onPress={download}>
          Download
        </Button>
        <p role="status">{note}</p>
      </div>
      <Checkbox
        label="I have saved these codes in a safe place"
        checked={saved}
        onChange={setSaved}
      />
      <WizardFoot step={2}>
        <Button color="primary" isDisabled={!saved} onPress={onDone}>
          I saved them
          <Onward />
        </Button>
      </WizardFoot>
    </>
  );
}
