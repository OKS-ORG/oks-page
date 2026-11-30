"use client";
// Settings > Security (its board): two-factor sign-in for administrators, with who has it, and the shortest password.
// The boards do not draw the stylesheet hosts; they follow in cards of their own. The bar at the foot saves.
import type { Administrator, BlockedStyle, SecuritySettings } from "@oks-page/core";
import { Alert, Avatar, Button, Chip, SelectField, SwitchField, TextAreaField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { askedLine, signInWays } from "./security-words";
import { ChangesBar, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";

const failure = (body: unknown, fallback: string): string =>
  (body as { error?: { message?: string } } | null)?.error?.message ?? fallback;

const LENGTHS = [10, 12, 14, 16];

const lines = (hosts: string): string[] =>
  hosts
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

export function SecuritySettingsFormScreen({
  initial,
  blocked: initialBlocked = [],
  administrators,
}: {
  initial: SecuritySettings;
  blocked?: BlockedStyle[];
  administrators: Administrator[];
}) {
  const [blocked, setBlocked] = useState(initialBlocked);
  const fields = (s: SecuritySettings) => ({
    required: s.requireTwoFactorForAdmins,
    shortest: s.passwordMinLength,
    hosts: s.styleHosts.join("\n"),
  });
  const [saved, setSaved] = useState(() => fields(initial));
  const [form, setForm] = useState(saved);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changes = (Object.keys(form) as (keyof typeof form)[]).filter(
    (key) => form[key] !== saved[key],
  ).length;
  const change = (next: Partial<typeof form>) => {
    setNote("");
    setForm((now) => ({ ...now, ...next }));
  };
  useLeaveWarning(changes > 0);

  async function put(body: unknown) {
    const response = await fetch("/api/admin/settings/security", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const reply = (await response.json().catch(() => null)) as {
      settings?: SecuritySettings;
      blocked?: BlockedStyle[];
    } | null;
    if (!response.ok) throw new Error(failure(reply, "It could not be saved."));
    return reply;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    try {
      const reply = await put({
        requireTwoFactorForAdmins: form.required,
        passwordMinLength: form.shortest,
        styleHosts: lines(form.hosts),
      });
      if (reply?.settings) {
        const next = fields(reply.settings);
        setSaved(next);
        setForm(next);
      }
      setNote(
        form.required
          ? "Saved. Administrators without two-factor are asked to set it up when they next open the admin."
          : "Saved.",
      );
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    }
    setSaving(false);
  }

  // "Allow" adds one blocked host to the saved list; "Not now" forgets it. Both happen at once and answer with the list
  // that is left.
  async function decide(host: string, allow: boolean) {
    setProblem(null);
    setNote("Saving…");
    try {
      const reply = await put(
        allow ? { styleHosts: [...lines(saved.hosts), host] } : { dismissBlocked: host },
      );
      if (reply?.settings) {
        const hosts = reply.settings.styleHosts.join("\n");
        setSaved((now) => ({ ...now, hosts }));
        setForm((now) => ({ ...now, hosts }));
      }
      setBlocked(reply?.blocked ?? []);
      setNote(allow ? `${host} is allowed now.` : `${host} stays blocked.`);
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    }
  }

  return (
    <form className="oks-security-settings oks-set-form" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <Alert color="info" title="Changes on this page are written to the audit log." />
      <SettingsCard title="Two-factor sign-in">
        <SettingRow
          label="Require two-factor for administrators"
          htmlFor="security-two-factor"
          changed={form.required !== saved.required}
          helpId="security-two-factor-help"
          help={
            <>
              Each administrator must use two-factor sign-in as well as a password. You need it on
              for your own account first (<a href="/admin/account">Your account</a>).
            </>
          }
        >
          <SwitchField
            id="security-two-factor"
            aria-describedby="security-two-factor-help"
            checked={form.required}
            onChange={(required) => change({ required })}
            showStateText
          />
        </SettingRow>
        <SettingRow label="Administrators" help={askedLine(administrators)}>
          <ul className="oks-set-people" aria-label="Administrators">
            {administrators.map((person) => (
              <li key={person.userId}>
                <Avatar name={person.name} size="sm" color="primary" aria-hidden="true" />
                <div className="oks-set-who">
                  <strong>{person.name}</strong>
                  <span>{signInWays(person)}</span>
                </div>
                <Chip size="sm" variant="soft" color={person.twoFactor ? "success" : "warning"}>
                  {person.twoFactor ? "On" : "Off"}
                </Chip>
              </li>
            ))}
          </ul>
        </SettingRow>
      </SettingsCard>
      <SettingsCard title="Passwords">
        <SettingRow
          label="Shortest password allowed"
          htmlFor="security-password"
          changed={form.shortest !== saved.shortest}
          helpId="security-password-help"
          help="Counts for every password chosen from now on."
        >
          <SelectField
            native
            placeholderOption={null}
            id="security-password"
            aria-describedby="security-password-help"
            value={String(form.shortest)}
            onChange={(value) => change({ shortest: Number(value) })}
            options={LENGTHS.map((n) => ({ value: String(n), label: `${n} characters` }))}
          />
        </SettingRow>
      </SettingsCard>
      {blocked.length > 0 ? (
        <SettingsCard
          title="Stylesheets that were blocked"
          line="A visitor's browser refused to load styles from these hosts, because they are not on the list below. If you know and trust a host, allow it. If you do not know it, leave it blocked: it may be something a visitor's own browser added."
        >
          {blocked.map((b) => (
            <div key={b.host} className="oks-set-blocked">
              <p>
                <strong>{b.host}</strong>
                {b.page ? ` on ${b.page}` : ""}, {b.count === 1 ? "once" : `${b.count} times`}
              </p>
              <Button variant="bordered" onPress={() => void decide(b.host, true)}>
                Allow {b.host}
              </Button>
              <Button variant="ghost" onPress={() => void decide(b.host, false)}>
                Not now
              </Button>
            </div>
          ))}
        </SettingsCard>
      ) : null}
      <SettingsCard title="Stylesheets from other hosts">
        <SettingRow
          label="Other hosts that may serve stylesheets"
          htmlFor="style-hosts"
          changed={form.hosts !== saved.hosts}
          helpId="style-hosts-hint"
          help={
            <>
              Public pages load stylesheets only from this site. If you keep files on a CDN or
              another host you trust, write its name here, one per line (for example{" "}
              <code>assets.example.com</code>). Only https and exact host names work: no{" "}
              <code>*</code>, no <code>http://</code>, no port. Themes and plug-ins cannot add a
              host.
            </>
          }
        >
          <TextAreaField
            id="style-hosts"
            name="styleHosts"
            rows={4}
            spellCheck={false}
            aria-describedby="style-hosts-hint"
            value={form.hosts}
            onChange={(hosts) => change({ hosts })}
          />
        </SettingRow>
      </SettingsCard>
      <ChangesBar
        changes={changes}
        note={note}
        saving={saving}
        onDiscard={() => {
          setForm(saved);
          setProblem(null);
        }}
      />
    </form>
  );
}
