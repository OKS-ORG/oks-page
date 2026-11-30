"use client";
// The email settings (spec 13, section 3): choose a provider (or type every value), the sender, and send a test. The
// settings are saved only when the test email was accepted, so email never seems to work when it does not. The
// password is never shown again; leaving it empty keeps the saved one. Below: the email record of the last 30 days.
import type { DomainCheck, EmailHealth, EmailLogRow, EmailSettingsView } from "@oks-page/core";
import { Alert, Button, RadioGroupField, SelectField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { SettingRow, SettingsCard } from "./settings-rows";
import { useWhen } from "./time-format";

interface Preset {
  key: string;
  label: string;
  host: string;
  port: number;
  security: "starttls" | "tls";
}

const CHECK_NAMES: Record<DomainCheck["items"][number]["check"], string> = {
  spf: "SPF (who may send for your domain)",
  dkim: "DKIM (the signature on your emails)",
  dmarc: "DMARC (what to do with emails that fail)",
  "free-mail": "Sender address",
};
const STATUS_WORDS: Record<EmailLogRow["status"], string> = {
  queued: "Waiting to be sent",
  sent: "Sent",
  retrying: "Trying again",
  failed: "Not sent",
  dropped: "Dropped (its link had expired)",
};
const KIND_WORDS: Record<string, string> = {
  test: "Test email",
  invitation: "Invitation",
  "password-reset": "Password reset",
};

export function EmailSettingsScreen({
  initial,
  presets,
  initialLog,
  adminEmail,
  initialCheck = null,
  initialHealth = { problem: null, message: "" },
}: {
  initial: EmailSettingsView | null;
  presets: Preset[];
  initialLog: EmailLogRow[];
  adminEmail: string;
  initialCheck?: DomainCheck | null;
  initialHealth?: EmailHealth;
}) {
  const [settings, setSettings] = useState(initial);
  const [log, setLog] = useState(initialLog);
  const [check, setCheck] = useState(initialCheck);
  const when = useWhen(null);
  const [health, setHealth] = useState(initialHealth);
  const [checking, setChecking] = useState(false);
  const [provider, setProvider] = useState(initial?.provider ?? presets[0]!.key);
  const [host, setHost] = useState(initial?.host ?? presets[0]!.host);
  const [port, setPort] = useState(String(initial?.port ?? presets[0]!.port));
  const [security, setSecurity] = useState<"starttls" | "tls">(
    initial?.security ?? presets[0]!.security,
  );
  const [username, setUsername] = useState(initial?.username ?? "");
  const [password, setPassword] = useState("");
  const [fromName, setFromName] = useState(initial?.fromName ?? "");
  const [fromAddress, setFromAddress] = useState(initial?.fromAddress ?? "");
  const [testTo, setTestTo] = useState(adminEmail);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = (key: string) => {
    setProvider(key);
    const preset = presets.find((p) => p.key === key);
    if (preset) {
      setHost(preset.host);
      setPort(String(preset.port));
      setSecurity(preset.security);
    }
  };

  const reload = async () => {
    const response = await fetch("/api/admin/settings/email");
    const body = (await response.json().catch(() => null)) as {
      settings?: EmailSettingsView | null;
      log?: EmailLogRow[];
      domainCheck?: DomainCheck | null;
      health?: EmailHealth;
    } | null;
    if (response.ok && body) {
      setSettings(body.settings ?? null);
      setLog(body.log ?? []);
      setCheck(body.domainCheck ?? null);
      if (body.health) setHealth(body.health);
    }
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    setNote("Sending the test email…");
    try {
      const response = await fetch("/api/admin/settings/email", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider,
          host,
          port: Number(port),
          security,
          username,
          password,
          fromName,
          fromAddress,
          testTo,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!response.ok) throw new Error(body?.error?.message ?? "The settings could not be saved.");
      setPassword("");
      setNote(`The test email was accepted. Email works now. Look for it at ${testTo}.`);
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
      await reload();
    }
  }

  async function checkAgain() {
    setChecking(true);
    setProblem(null);
    const response = await fetch("/api/admin/settings/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "check" }),
    });
    const body = (await response.json().catch(() => null)) as { domainCheck?: DomainCheck } | null;
    setChecking(false);
    if (!response.ok || !body?.domainCheck) setProblem("The domain could not be checked just now.");
    else setCheck(body.domainCheck);
  }

  async function turnOff() {
    setProblem(null);
    const response = await fetch("/api/admin/settings/email", { method: "DELETE" });
    if (!response.ok) {
      setProblem("Email could not be turned off.");
      return;
    }
    setNote("Email is off. Password reset and invitations by email are off too.");
    await reload();
  }

  const field = (
    id: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    more: { type?: string; inputMode?: "numeric"; autoComplete?: string; maxLength?: number } = {},
  ) => (
    <SettingRow label={label} htmlFor={id}>
      <TextField id={id} value={value} onChange={onChange} {...more} />
    </SettingRow>
  );
  return (
    <div className="oks-set-form">
      {health.problem ? (
        <Alert color="danger" title="Emails are not going out" description={health.message} />
      ) : null}
      {settings?.working ? (
        <Alert
          color="success"
          title="Email works."
          description={`It was last tested ${when(new Date(settings.testedAt ?? 0).toISOString())}, sending as ${settings.fromName ? `${settings.fromName} <${settings.fromAddress}>` : settings.fromAddress}.`}
        />
      ) : (
        <Alert
          color="warning"
          title="Email is not set up"
          description="Password reset and invitations by email are off. Fill in the settings below and send a test email to turn it on."
        />
      )}
      <form
        className="oks-set-draft"
        aria-label="How the site sends email"
        onSubmit={(event) => void save(event)}
      >
        <SettingsCard title="How the site sends email">
          <SettingRow label="Email provider" htmlFor="email-provider">
            <SelectField
              native
              placeholderOption={null}
              id="email-provider"
              value={provider}
              onChange={(value) => choose(String(value))}
              options={[
                ...presets.map((p) => ({ value: p.key, label: p.label })),
                { value: "other", label: "Other (type every value)" },
              ]}
            />
          </SettingRow>
          {field("email-host", "Mail server (SMTP)", host, setHost)}
          {field("email-port", "Port", port, setPort, { inputMode: "numeric" })}
          <SettingRow label="Encryption" help="A connection without encryption is never used.">
            <RadioGroupField
              label="Encryption"
              name="email-security"
              value={security}
              onChange={(value) => setSecurity(value as "starttls" | "tls")}
              options={[
                { value: "starttls", label: "STARTTLS (usually port 587)" },
                { value: "tls", label: "TLS from the start (usually port 465)" },
              ]}
            />
          </SettingRow>
          {field("email-username", "User name", username, setUsername, { autoComplete: "off" })}
          <SettingRow
            label="Password or API key"
            htmlFor="email-password"
            helpId="email-password-hint"
            help={
              settings?.passwordSet
                ? "A password is saved. Leave this empty to keep it. It is kept encrypted and never shown again."
                : "It is kept encrypted and never shown again."
            }
          >
            <TextField
              id="email-password"
              type="password"
              autoComplete="new-password"
              aria-describedby="email-password-hint"
              value={password}
              onChange={setPassword}
            />
          </SettingRow>
          {field("email-from-name", "Sender name", fromName, setFromName, { maxLength: 80 })}
          {field("email-from-address", "Sender address", fromAddress, setFromAddress, {
            type: "email",
          })}
          {field("email-test-to", "Send the test email to", testTo, setTestTo, { type: "email" })}
          <div className="oks-set-actions">
            {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
            <div className="oks-save-actions">
              <Button type="submit" color="primary" isDisabled={busy}>
                Send a test email and save
              </Button>
              {settings ? (
                <Button type="button" variant="bordered" onPress={() => void turnOff()}>
                  Turn email off
                </Button>
              ) : null}
            </div>
            <p role="status">{note}</p>
          </div>
        </SettingsCard>
      </form>

      {settings?.working ? (
        <section aria-label="Will your emails reach the inbox?">
          <SettingsCard
            title="Will your emails reach the inbox?"
            line={
              check
                ? `The public records of ${check.domain}, looked up ${when(new Date(check.checkedAt).toISOString())}. They are checked again every day. A warning never stops sending.`
                : "The sender domain has not been checked yet."
            }
          >
            {check ? (
              <ul className="oks-set-checks" aria-label="Domain checks">
                {check.items.map((item) => (
                  <li key={item.check}>
                    <strong>
                      {`${CHECK_NAMES[item.check]}: ${item.status === "ok" ? "OK" : item.status === "warn" ? "Check this" : "Could not check"}`}
                    </strong>{" "}
                    {item.message}
                    {item.steps ? <p>{`What to do: ${item.steps}`}</p> : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="oks-set-actions">
              <Button variant="bordered" isDisabled={checking} onPress={() => void checkAgain()}>
                {checking ? "Checking…" : "Check again"}
              </Button>
            </div>
          </SettingsCard>
        </section>
      ) : null}

      <SettingsCard title="Words of the emails">
        <SettingRow
          read
          label="What each email says"
          help="Change the subject and the text of the emails your site sends."
        >
          <div>
            <Button variant="bordered" href="/admin/settings/email/texts">
              Change the words of the emails
            </Button>
          </div>
        </SettingRow>
      </SettingsCard>

      <section aria-label="Emails of the last 30 days">
        <SettingsCard
          title="Emails of the last 30 days"
          line="The text of an email is never kept, only who it went to, what it was and how it went."
        >
          {log.length === 0 ? (
            <div className="oks-set-actions">
              <p>No emails yet.</p>
            </div>
          ) : (
            log.map((row) => (
              // A row each, not a table: it never has to be scrolled sideways.
              <SettingRow
                key={row.id}
                read
                label={KIND_WORDS[row.emailKey] ?? row.emailKey}
                help={`${when(new Date(row.createdAt).toISOString())} · to ${row.to} · ${row.subject}`}
              >
                <p>{`${STATUS_WORDS[row.status]}${row.error ? `: ${row.error}` : ""}`}</p>
              </SettingRow>
            ))
          )}
        </SettingsCard>
      </section>
    </div>
  );
}
