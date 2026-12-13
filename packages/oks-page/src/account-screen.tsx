"use client";
// Your account: two-factor sign-in with an authenticator app. Turning it on shows a QR code, the key as text and 10
// backup codes, and is only finished when the person types a right code. Turning it off or making new backup codes asks
// for the password again.
import { Alert, Button, Chip, PasswordField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { OFFLINE, request } from "./admin-request";
import { qrOf } from "./qr";
import { ListRow, MARKS, SettingsCard } from "./settings-rows";

/** Sign-in answers a refusal with `{ message }`; the helper reads that too. */
const call = (path: string, json: Record<string, unknown>) =>
  request(`/api/auth/two-factor/${path}`, { json, fallback: "It did not work." });

const WRONG_PASSWORD = "The password is not right.";

function BackupCodes({ codes }: { codes: string[] }) {
  return (
    <>
      <p className="oks-you-codes-note">
        <strong>Save these 10 backup codes now.</strong> Each one works once, if you lose your
        phone. They are not shown again.
      </p>
      <ul aria-label="Backup codes" className="oks-you-codes">
        {codes.map((c) => (
          <li key={c}>
            <code>{c}</code>
          </li>
        ))}
      </ul>
    </>
  );
}

export function AccountScreen({
  initialEnabled,
  required = false,
}: {
  initialEnabled: boolean;
  /** The site requires two-factor for administrators and this administrator has not set it up yet. */
  required?: boolean;
}) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ uri: string; backupCodes: string[] } | null>(null);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const secretOf = (uri: string) => new URL(uri).searchParams.get("secret") ?? "";

  async function run(work: () => Promise<void>) {
    setProblem(null);
    setNote("");
    setBusy(true);
    try {
      await work();
    } catch {
      setProblem("The site could not be reached. Check your connection and try again.");
    }
    setBusy(false);
  }

  const start = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const r = await call("enable", { password });
      if (!r.ok) {
        setProblem(r.status === 400 || r.status === 401 ? WRONG_PASSWORD : r.message);
        return;
      }
      const data = r.body as { totpURI: string; backupCodes: string[] };
      setSetup({ uri: data.totpURI, backupCodes: data.backupCodes });
      setPassword("");
    });
  };

  const finish = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const r = await call("verify-totp", { code: code.replace(/\s+/g, "") });
      if (!r.ok) {
        setProblem(
          r.status === 0 ? OFFLINE : "That code is not right. Type the newest code from the app.",
        );
        return;
      }
      setEnabled(true);
      setSetup(null);
      setCode("");
      setNote("Two-factor sign-in is on.");
    });
  };

  const turnOff = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const r = await call("disable", { password });
      if (!r.ok) {
        setProblem(r.status === 400 || r.status === 401 ? WRONG_PASSWORD : r.message);
        return;
      }
      setEnabled(false);
      setNewCodes(null);
      setPassword("");
      setNote("Two-factor sign-in is off.");
    });
  };

  const makeCodes = () =>
    void run(async () => {
      const r = await call("generate-backup-codes", { password });
      if (!r.ok) {
        setProblem(r.status === 400 || r.status === 401 ? WRONG_PASSWORD : r.message);
        return;
      }
      setNewCodes((r.body as { backupCodes: string[] }).backupCodes);
      setPassword("");
    });

  const passwordField = (description: string) => (
    <PasswordField
      name="password"
      label="Your password"
      description={description}
      required
      autoComplete="current-password"
      value={password}
      onChange={setPassword}
    />
  );
  return (
    <SettingsCard
      title="Two-factor sign-in"
      titleId="account-two-factor"
      line="A code from your phone as well as the password."
    >
      {required && !enabled ? (
        <Alert
          color="warning"
          title="Set up two-factor sign-in to continue"
          description="This site requires two-factor sign-in for administrators. Turn it on below. The rest of the admin opens when it is on."
        />
      ) : null}
      {required && enabled ? (
        <p>
          <a href="/admin">Continue to the dashboard</a>
        </p>
      ) : null}
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      {setup ? (
        <form
          method="post"
          onSubmit={finish}
          aria-label="Finish two-factor set-up"
          className="oks-you-form oks-you-setup"
        >
          <p>1. Open an authenticator app on your phone and scan this picture.</p>
          <img
            src={qrOf(setup.uri)}
            width={200}
            height={200}
            alt="QR code for your authenticator app"
          />
          <p>
            Cannot scan it? Type this key into the app: <code>{secretOf(setup.uri)}</code>
          </p>
          <p>2. Save your backup codes.</p>
          <BackupCodes codes={setup.backupCodes} />
          <p>3. Type the 6 numbers the app shows now, to finish.</p>
          <TextField
            name="code"
            label="Code from the app"
            required
            value={code}
            onChange={setCode}
            autoComplete="one-time-code"
            inputMode="numeric"
          />
          <div>
            <Button type="submit" color="primary" isDisabled={busy}>
              Finish
            </Button>
          </div>
        </form>
      ) : enabled ? (
        <form
          method="post"
          onSubmit={turnOff}
          aria-label="Two-factor is on"
          className="oks-you-form"
        >
          <div className="oks-set-list">
            <ul aria-label="Two-factor sign-in">
              <ListRow
                mark={MARKS.ok}
                tone="success"
                name="Two-factor is on"
                line="You type a code from your authenticator app when you sign in."
                end={
                  <Chip size="sm" variant="soft" color="success">
                    On
                  </Chip>
                }
              />
              <ListRow
                mark={MARKS.list}
                name="Backup codes"
                line="For when you do not have your phone. Your password is needed."
                end={
                  <Button
                    variant="bordered"
                    size="sm"
                    onPress={makeCodes}
                    isDisabled={busy || password === ""}
                  >
                    Make new backup codes
                  </Button>
                }
              />
            </ul>
          </div>
          {passwordField("Needed to turn it off or to make new backup codes.")}
          <div>
            <Button type="submit" variant="bordered" color="danger" isDisabled={busy}>
              Turn off
            </Button>
          </div>
          {newCodes ? <BackupCodes codes={newCodes} /> : null}
        </form>
      ) : (
        <form
          method="post"
          onSubmit={start}
          aria-label="Turn on two-factor"
          className="oks-you-form"
        >
          <div className="oks-set-list">
            <ul aria-label="Two-factor sign-in">
              <ListRow
                mark={MARKS.warn}
                tone="warning"
                name="Two-factor is off"
                line="Signing in asks for your password only. Strongly advised for administrators."
                end={
                  <Chip size="sm" variant="soft">
                    Off
                  </Chip>
                }
              />
            </ul>
          </div>
          {passwordField("Needed to turn it on.")}
          <div>
            <Button type="submit" color="primary" isDisabled={busy}>
              Turn on
            </Button>
          </div>
        </form>
      )}
      <p role="status" className="oks-status-line">
        {note}
      </p>
    </SettingsCard>
  );
}
