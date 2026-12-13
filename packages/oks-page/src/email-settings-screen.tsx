"use client";
// Settings › Emails and email texts, as the approved board (settings-emails.html): whether email works, with a test
// email at hand; how the site sends it (saved only when a test email is accepted, so email never seems to work when it
// does not; the password is never shown again and an empty box keeps the saved one); whether the emails reach the
// inbox; the words of each email; and the emails of the last 30 days.
import type {
  DomainCheck,
  EmailHealth,
  EmailLogRow,
  EmailSettingsView,
  EmailTextView,
} from "@oks-page/core";
import { Accordion, AccordionItem, Alert, Button, Chip, SelectField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { useAdminMove } from "./admin-navigation";
import {
  ChangesBar,
  ListRow,
  MARKS,
  PagedList,
  SettingRow,
  SettingsCard,
  useLeaveWarning,
} from "./settings-rows";
import { useWhen } from "./time-format";

interface Preset {
  key: string;
  label: string;
  host: string;
  port: number;
  security: "starttls" | "tls";
}

const CHECK_NAMES: Record<DomainCheck["items"][number]["check"], [string, string]> = {
  spf: ["SPF", "Who may send for your domain"],
  dkim: ["DKIM", "The signature on your emails"],
  dmarc: ["DMARC", "What happens to failed emails"],
  "free-mail": ["Sender address", "A free mail address is often marked as spam"],
};
const CHECK_WORDS = { ok: "Found", warn: "Missing", unknown: "Could not check" } as const;
const NOT_SENT: Record<EmailLogRow["status"], string> = {
  queued: "Waiting",
  sent: "Sent",
  retrying: "Trying again",
  failed: "Not sent",
  dropped: "Not sent",
};

interface Form {
  provider: string;
  host: string;
  port: string;
  security: "starttls" | "tls";
  username: string;
  password: string;
  fromName: string;
  fromAddress: string;
}

const formOf = (settings: EmailSettingsView | null, first: Preset): Form => ({
  provider: settings?.provider ?? first.key,
  host: settings?.host ?? first.host,
  port: String(settings?.port ?? first.port),
  security: settings?.security ?? first.security,
  username: settings?.username ?? "",
  password: "",
  fromName: settings?.fromName ?? "",
  fromAddress: settings?.fromAddress ?? "",
});

export function EmailSettingsScreen({
  initial,
  presets,
  initialLog,
  texts,
  adminEmail,
  initialCheck = null,
  initialHealth = { problem: null, message: "" },
}: {
  initial: EmailSettingsView | null;
  presets: Preset[];
  initialLog: EmailLogRow[];
  texts: EmailTextView[];
  adminEmail: string;
  initialCheck?: DomainCheck | null;
  initialHealth?: EmailHealth;
}) {
  const move = useAdminMove();
  const when = useWhen(null);
  const [settings, setSettings] = useState(initial);
  const [log, setLog] = useState(initialLog);
  const [check, setCheck] = useState(initialCheck);
  const [health, setHealth] = useState(initialHealth);
  const [checking, setChecking] = useState(false);
  const [saved, setSaved] = useState(() => formOf(initial, presets[0]!));
  const [form, setForm] = useState(saved);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const keys = Object.keys(form) as (keyof Form)[];
  const changes = keys.filter((k) => form[k] !== saved[k]).length;
  useLeaveWarning(changes > 0);
  const change = (patch: Partial<Form>) => {
    setNote("");
    setForm((now) => ({ ...now, ...patch }));
  };
  const choose = (key: string) => {
    const preset = presets.find((p) => p.key === key);
    change(
      preset
        ? { provider: key, host: preset.host, port: String(preset.port), security: preset.security }
        : { provider: key },
    );
  };
  const titles = new Map(texts.map((t) => [t.key, t.title]));
  const nameOf = (key: string) => (key === "test" ? "Test email" : (titles.get(key) ?? key));

  const reload = async () => {
    const answer = await request<{
      settings?: EmailSettingsView | null;
      log?: EmailLogRow[];
      domainCheck?: DomainCheck | null;
      health?: EmailHealth;
    }>("/api/admin/settings/email");
    const body = answer.body;
    if (answer.ok && body) {
      setSettings(body.settings ?? null);
      setLog(body.log ?? []);
      setCheck(body.domainCheck ?? null);
      if (body.health) setHealth(body.health);
    }
  };

  // Saving sends a test email to you; only an accepted one saves.
  async function save(event?: FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setProblem(null);
    setNote("Sending the test email…");
    const answer = await request("/api/admin/settings/email", {
      method: "PUT",
      json: { ...form, port: Number(form.port), testTo: adminEmail },
      fallback: "The settings could not be saved.",
    });
    if (answer.ok) {
      const next = { ...form, password: "" };
      setSaved(next);
      setForm(next);
      setNote(`The test email was accepted. Email works now. Look for it at ${adminEmail}.`);
    } else {
      setNote("");
      setProblem(answer.message);
    }
    setBusy(false);
    await reload();
  }

  async function checkAgain() {
    setChecking(true);
    setProblem(null);
    const answer = await request<{ domainCheck?: DomainCheck }>("/api/admin/settings/email", {
      json: { action: "check" },
    });
    setChecking(false);
    const found = answer.body?.domainCheck;
    if (!answer.ok || !found)
      setProblem(
        answer.status === 0 ? answer.message : "The domain could not be checked just now.",
      );
    else setCheck(found);
  }

  async function turnOff() {
    setProblem(null);
    const answer = await request("/api/admin/settings/email", { method: "DELETE" });
    if (!answer.ok) {
      setProblem(answer.status === 0 ? answer.message : "Email could not be turned off.");
      return;
    }
    setNote("Email is off. Password reset and invitations by email are off too.");
    await reload();
  }

  const other = !presets.some((p) => p.key === form.provider);
  const field = (
    key: "host" | "port" | "username" | "fromName" | "fromAddress",
    id: string,
    label: string,
    more: { type?: string; inputMode?: "numeric"; autoComplete?: string; maxLength?: number } = {},
  ) => (
    <SettingRow label={label} htmlFor={id} changed={form[key] !== saved[key]}>
      <TextField
        id={id}
        value={form[key]}
        onChange={(value) => change({ [key]: value })}
        {...more}
      />
    </SettingRow>
  );
  const steps = check?.items.filter((item) => item.steps) ?? [];

  return (
    <form className="oks-set-form oks-email-settings" onSubmit={(event) => void save(event)}>
      {health.problem ? (
        <Alert color="danger" title="Emails are not going out" description={health.message} />
      ) : null}
      {settings?.working ? (
        <Alert
          color="success"
          variant="soft"
          title="Email works"
          description={`The last test email was accepted ${when(new Date(settings.testedAt ?? 0).toISOString())}.`}
          actions={
            <Button variant="bordered" isDisabled={busy || changes > 0} onPress={() => void save()}>
              Send a test email
            </Button>
          }
        />
      ) : (
        <Alert
          color="warning"
          variant="soft"
          title="Email is not set up"
          description="Password reset and invitations by email are off. Fill in the settings below and save: a test email is sent to you, and email is on once it is accepted."
        />
      )}
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}

      <SettingsCard
        title="How the site sends email"
        line="Saved only when a test email is accepted, so email never seems to work when it does not."
      >
        <SettingRow
          label="Email provider"
          htmlFor="email-provider"
          changed={form.provider !== saved.provider}
        >
          <div className="oks-set-short">
            <SelectField
              native
              placeholderOption={null}
              id="email-provider"
              value={form.provider}
              onChange={(value) => choose(String(value))}
              options={[
                ...presets.map((p) => ({ value: p.key, label: p.label })),
                { value: "other", label: "Other (type every value)" },
              ]}
            />
          </div>
        </SettingRow>
        {other ? (
          <div className="oks-set-pair">
            {field("host", "email-host", "Mail server")}
            {field("port", "email-port", "Port", { inputMode: "numeric" })}
          </div>
        ) : null}
        <div className="oks-set-pair">
          {field("fromName", "email-from-name", "Sender name", { maxLength: 80 })}
          {field("fromAddress", "email-from-address", "Sender address", { type: "email" })}
          {field("username", "email-username", "Username", { autoComplete: "off" })}
          <SettingRow
            label="Password or API key"
            htmlFor="email-password"
            helpId="email-password-hint"
            changed={form.password !== ""}
            help={
              settings?.passwordSet
                ? "A password is saved. Leave this empty to keep it. Kept scrambled."
                : "Kept scrambled, and never shown again."
            }
          >
            <TextField
              id="email-password"
              type="password"
              autoComplete="new-password"
              aria-describedby="email-password-hint"
              value={form.password}
              onChange={(password) => change({ password })}
            />
          </SettingRow>
        </div>
        <SettingRow
          label="Encryption"
          htmlFor="email-security"
          changed={form.security !== saved.security}
          help="A connection without encryption is never used."
        >
          <div className="oks-set-short">
            <SelectField
              native
              placeholderOption={null}
              id="email-security"
              value={form.security}
              onChange={(value) => change({ security: value === "tls" ? "tls" : "starttls" })}
              options={[
                { value: "starttls", label: "Secured after connecting (port 587)" },
                { value: "tls", label: "Secured from the start (port 465)" },
              ]}
            />
          </div>
        </SettingRow>
        {settings ? (
          <div className="oks-email-off">
            <Button variant="link" onPress={() => void turnOff()}>
              Turn email off
            </Button>
          </div>
        ) : null}
      </SettingsCard>

      {settings?.working ? (
        <section aria-label="Will your emails reach the inbox?">
          <SettingsCard
            title="Will your emails reach the inbox?"
            line={
              check
                ? `Checks on ${check.domain} that stop your emails landing in spam. Looked up ${when(new Date(check.checkedAt).toISOString())}, and again every day.`
                : "The sender domain has not been checked yet."
            }
          >
            {check ? (
              <div className="oks-set-list">
                <ul aria-label="Domain checks">
                  {check.items.map((item) => (
                    <ListRow
                      key={item.check}
                      mark={item.status === "ok" ? MARKS.ok : MARKS.warn}
                      tone={item.status === "ok" ? "success" : "warning"}
                      name={CHECK_NAMES[item.check][0]}
                      line={CHECK_NAMES[item.check][1]}
                      end={
                        <Chip
                          size="sm"
                          variant="soft"
                          color={item.status === "ok" ? "success" : "warning"}
                        >
                          {CHECK_WORDS[item.status]}
                        </Chip>
                      }
                    />
                  ))}
                </ul>
              </div>
            ) : null}
            <div className="oks-email-checks-foot">
              {steps.length > 0 ? (
                <Accordion className="oks-set-tech">
                  <AccordionItem itemKey="add" title="Show the record to add">
                    {steps.map((item) => (
                      <p key={item.check}>
                        <b>{CHECK_NAMES[item.check][0]}: </b>
                        {`${item.message} What to do: ${item.steps}`}
                      </p>
                    ))}
                  </AccordionItem>
                </Accordion>
              ) : null}
              <Button variant="link" isDisabled={checking} onPress={() => void checkAgain()}>
                {checking ? "Checking…" : "Check again"}
              </Button>
            </div>
          </SettingsCard>
        </section>
      ) : null}

      <section aria-label="What each email says">
        <SettingsCard
          title="What each email says"
          line="Change the subject and the text of the emails your site sends."
        >
          <PagedList items={texts} label="Emails">
            {(shown) =>
              shown.map((text) => (
                <ListRow
                  key={text.key}
                  name={text.title}
                  line={
                    text.edited
                      ? "Changed by you"
                      : text.security
                        ? "A security email"
                        : "The original words"
                  }
                  end={
                    <>
                      {text.edited ? (
                        <Chip size="sm" variant="soft" color="primary">
                          Changed
                        </Chip>
                      ) : null}
                      <Button
                        variant="bordered"
                        size="sm"
                        aria-label={`Edit ${text.title}`}
                        onPress={() =>
                          move(`/admin/settings/email/texts?email=${encodeURIComponent(text.key)}`)
                        }
                      >
                        Edit
                      </Button>
                    </>
                  }
                />
              ))
            }
          </PagedList>
        </SettingsCard>
      </section>

      <section aria-label="Emails of the last 30 days">
        <SettingsCard
          title="Emails of the last 30 days"
          line="Only who it went to, what it was and how it went. The text is never kept."
        >
          {log.length === 0 ? (
            <p className="oks-set-empty">No emails yet.</p>
          ) : (
            <PagedList items={log} label="Emails sent">
              {(shown) =>
                shown.map((row) => {
                  const sent = row.status === "sent";
                  const failed = row.status === "failed" || row.status === "dropped";
                  return (
                    <ListRow
                      key={row.id}
                      mark={sent ? MARKS.ok : failed ? MARKS.no : MARKS.wait}
                      tone={sent ? "success" : failed ? "danger" : "warning"}
                      name={nameOf(row.emailKey)}
                      line={
                        <>
                          {`${NOT_SENT[row.status]} · ${when(new Date(row.createdAt).toISOString())} · ${row.to}`}
                          {row.error ? <em className="oks-set-item-error">{row.error}</em> : null}
                        </>
                      }
                    />
                  );
                })
              }
            </PagedList>
          )}
        </SettingsCard>
      </section>

      <ChangesBar
        changes={changes}
        note={note}
        saving={busy}
        onDiscard={() => {
          setForm(saved);
          setNote("");
          setProblem(null);
        }}
      />
    </form>
  );
}
