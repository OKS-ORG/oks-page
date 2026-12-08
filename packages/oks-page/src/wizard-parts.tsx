"use client";
// The parts of the setup wizard that come once the site and the owner's account exist: the frame every step is drawn in,
// two-factor sign-in (which can be skipped) and its backup codes. The owner is signed in by then, so these use the same
// routes as "Your account".
import { Alert, Button, Checkbox } from "oks-ui";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { request } from "./admin-request";
import { CodeBoxes } from "./code-boxes";
import { qrOf } from "./qr";

/** The board's five steps: Your site, Account, Look, Content, Done. */
export const WIZARD_STEPS = 5;

export function WizardFrame({
  step,
  title,
  line,
  wide = false,
  children,
}: {
  /** Counted from 1. */
  step: number;
  title: string;
  line: string;
  /** The scan and the look need more room than a form of fields. */
  wide?: boolean;
  children: ReactNode;
}) {
  const place = "Step " + step + " of " + WIZARD_STEPS;
  return (
    <div className="oks-wizard" data-wide={wide}>
      <div className="oks-wizard-bar" role="img" aria-label={place}>
        {Array.from({ length: WIZARD_STEPS }, (_, i) => (
          <span key={i} data-on={i < step} />
        ))}
      </div>
      <div className="oks-wizard-card">
        <p className="oks-wizard-kicker">{place}</p>
        <h1>{title}</h1>
        <p className="oks-wizard-line">{line}</p>
        {children}
      </div>
    </div>
  );
}

/** Back (or nothing) at the start, the main button at the end, under a line. */
export function WizardFoot({ children }: { children: ReactNode }) {
  return <div className="oks-wizard-foot">{children}</div>;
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
        <WizardFoot>
          <Button variant="ghost" onPress={onSkip}>
            Skip for now
          </Button>
          {setup ? (
            <Button type="submit" color="primary" isDisabled={busy}>
              Verify and continue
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
      <WizardFoot>
        <span />
        <Button color="primary" isDisabled={!saved} onPress={onDone}>
          I saved them
        </Button>
      </WizardFoot>
    </>
  );
}
