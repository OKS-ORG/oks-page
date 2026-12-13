"use client";
// Your account > Passkeys (spec 02, rule 4): add a passkey (a fingerprint, face or device PIN to sign in with), see the
// ones you have, and remove one. Adding and removing ask for your current password again (AU-41).
import { browserSupportsWebAuthn, startRegistration } from "@oks-page/auth/passkey-client";
import { Alert, Button, PasswordField, TextField } from "oks-ui";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { ListRow, MARKS, SettingsCard } from "./settings-rows";

interface Passkey {
  id: string;
  name?: string | null;
  deviceType?: string | null;
  backedUp?: boolean | null;
  createdAt?: string | null;
}

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const day = (value?: string | null) => (value ? DAY.format(new Date(value)) : "");

export function AccountPasskeys() {
  const [supported, setSupported] = useState(true);
  const [keys, setKeys] = useState<Passkey[] | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const answer = await request<Passkey[]>("/api/auth/passkey/list-user-passkeys");
    setKeys(answer.ok ? (answer.body ?? []) : []);
  }, []);
  useEffect(() => {
    setSupported(browserSupportsWebAuthn());
    void load();
  }, [load]);

  const post = (path: string, body: unknown, fallback?: string) =>
    request(`/api/auth/${path}`, { json: body, ...(fallback ? { fallback } : {}) });

  /** The password is checked first, so a wrong one is found before the device asks for a fingerprint. */
  async function passwordIsRight(): Promise<boolean> {
    const checked = await post("verify-password", { password });
    if (checked.ok) return true;
    setProblem(checked.status === 0 ? checked.message : "Your current password is not right.");
    return false;
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("");
    setBusy(true);
    try {
      if (!(await passwordIsRight())) return;
      const asked = await request<Parameters<typeof startRegistration>[0]["optionsJSON"]>(
        "/api/auth/passkey/generate-register-options",
        { fallback: "A passkey could not be started." },
      );
      if (!asked.ok || !asked.body) {
        setProblem(
          asked.status === 403
            ? "For safety, sign out and sign in again first. Then you can add a passkey."
            : asked.message,
        );
        return;
      }
      const response = await startRegistration({ optionsJSON: asked.body });
      const verified = await post(
        "passkey/verify-registration",
        { response, name: name.trim() || "Passkey", password },
        "The passkey could not be saved.",
      );
      if (!verified.ok) {
        setProblem(verified.message);
        return;
      }
      setNote(`Passkey added: ${name.trim() || "Passkey"}. You can use it to sign in.`);
      setName("");
      setPassword("");
      await load();
    } catch (error) {
      const name = (error as { name?: string })?.name;
      setProblem(
        name === "NotAllowedError"
          ? "The passkey was not added. The window was closed or timed out."
          : name === "InvalidStateError"
            ? "This device already has a passkey for your account."
            : "A passkey could not be added on this device.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove(key: Passkey) {
    setProblem(null);
    setNote("");
    if (!password) {
      setProblem("Type your current password above, then remove the passkey.");
      return;
    }
    setBusy(true);
    try {
      const done = await post(
        "passkey/delete-passkey",
        { id: key.id, password },
        "The passkey could not be removed.",
      );
      if (!done.ok) setProblem(done.message);
      else {
        setNote(`Passkey removed: ${key.name || "Passkey"}.`);
        setPassword("");
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsCard
      title="Passkeys"
      titleId="account-passkeys"
      line="Sign in with your fingerprint, face or phone instead of a password."
    >
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      {keys === null ? (
        <p role="status" className="oks-set-empty">
          Loading your passkeys…
        </p>
      ) : keys.length === 0 ? (
        <p className="oks-set-empty">You have no passkeys yet.</p>
      ) : (
        <div className="oks-set-list">
          <ul aria-label="Your passkeys">
            {keys.map((key) => (
              <ListRow
                key={key.id}
                mark={MARKS.key}
                name={key.name || "Passkey"}
                line={`Added ${day(key.createdAt)} · ${key.backedUp ? "kept in your account on your devices" : "stays on this device"}`}
                end={
                  <Button
                    isIconOnly
                    size="sm"
                    variant="bordered"
                    aria-label={`Remove ${key.name || "passkey"}`}
                    isDisabled={busy}
                    onPress={() => void remove(key)}
                  >
                    <span className="oks-you-icon">{MARKS.trash}</span>
                  </Button>
                }
              />
            ))}
          </ul>
        </div>
      )}
      {!supported ? (
        <p className="oks-set-empty">This browser cannot use passkeys.</p>
      ) : (
        <form
          method="post"
          onSubmit={(event) => void add(event)}
          aria-label="Add a passkey"
          className="oks-you-form"
        >
          <div className="oks-you-pair">
            <TextField
              name="passkey-name"
              label="Name for the new passkey (for example “Laptop”)"
              maxLength={60}
              autoComplete="off"
              value={name}
              onChange={setName}
            />
            <PasswordField
              name="passkey-password"
              label="Your current password"
              description="The password is asked again to add or remove a passkey."
              autoComplete="current-password"
              value={password}
              onChange={setPassword}
            />
          </div>
          <div>
            <Button type="submit" variant="bordered" isDisabled={busy || !password}>
              Add a passkey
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
