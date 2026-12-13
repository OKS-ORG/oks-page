"use client";
// Settings › Security, as the approved board (settings-security.html): two-factor sign-in for administrators with who has
// it, Lock when away, the shortest password, and the hosts that may serve stylesheets (allowed and blocked). The bar at
// the foot saves; allowing or forgetting a blocked host happens at once.
import type { Administrator, BlockedStyle, SecuritySettings } from "@oks-page/core";
import { Alert, Button, Chip, SelectField, SwitchField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { requestOrThrow } from "./admin-request";
import { askedLine, signInWays } from "./security-words";
import {
  ChangesBar,
  ListRow,
  MARKS,
  SettingRow,
  SettingsCard,
  SwitchRow,
  useLeaveWarning,
} from "./settings-rows";

const LENGTHS = [10, 12, 14, 16];
const MINUTES = [5, 10, 15, 30, 60];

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
    away: s.lockWhenAway,
    minutes: s.lockMinutes,
    hosts: s.styleHosts.join("\n"),
  });
  const [saved, setSaved] = useState(() => fields(initial));
  const [form, setForm] = useState(saved);
  const [newHost, setNewHost] = useState("");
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
  const hosts = form.hosts === "" ? [] : form.hosts.split("\n");
  const savedHosts = saved.hosts === "" ? [] : saved.hosts.split("\n");

  const put = (json: unknown) =>
    requestOrThrow<{ settings?: SecuritySettings; blocked?: BlockedStyle[] } | null>(
      "/api/admin/settings/security",
      { method: "PUT", json, fallback: "It could not be saved." },
    );

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    try {
      const reply = await put({
        requireTwoFactorForAdmins: form.required,
        passwordMinLength: form.shortest,
        lockWhenAway: form.away,
        lockMinutes: form.minutes,
        styleHosts: hosts,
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

  function addHost() {
    const host = newHost.trim().toLowerCase();
    if (!host || hosts.includes(host)) {
      setNewHost("");
      return;
    }
    change({ hosts: [...hosts, host].join("\n") });
    setNewHost("");
  }

  // "Allow" on a blocked host adds it to the saved list at once; the cross forgets it (it stays blocked).
  async function decide(host: string, allow: boolean) {
    setProblem(null);
    setNote("Saving…");
    try {
      const reply = await put(
        allow ? { styleHosts: [...savedHosts, host] } : { dismissBlocked: host },
      );
      if (reply?.settings) {
        const list = reply.settings.styleHosts.join("\n");
        setSaved((now) => ({ ...now, hosts: list }));
        setForm((now) => ({ ...now, hosts: list }));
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
      <Alert
        color="primary"
        variant="soft"
        title="Changes here are written to the audit log"
        description="So you can always see who changed what."
      />
      <SettingsCard title="Two-factor sign-in" line="A code from a phone as well as the password.">
        <SwitchRow
          label="Require it for administrators"
          htmlFor="security-two-factor"
          changed={form.required !== saved.required}
          helpId="security-two-factor-help"
          help="Every administrator must use a code from their phone."
        >
          <SwitchField
            id="security-two-factor"
            aria-describedby="security-two-factor-help"
            checked={form.required}
            onChange={(required) => change({ required })}
            showStateText
          />
        </SwitchRow>
        <h3 className="oks-set-sub" id="security-admins">
          Administrators
        </h3>
        <div className="oks-set-list oks-security-admins">
          <ul aria-labelledby="security-admins">
            {administrators.map((person) => (
              <ListRow
                key={person.userId}
                name={person.name}
                line={signInWays(person)}
                end={
                  <Chip size="sm" variant="soft" color={person.twoFactor ? "success" : "warning"}>
                    {person.twoFactor ? "On" : "Off"}
                  </Chip>
                }
              />
            ))}
          </ul>
        </div>
        <p className="oks-set-empty">{askedLine(administrators)}</p>
      </SettingsCard>
      <SettingsCard
        title="Lock when away"
        line="Hides the admin after some minutes without use. People stay signed in."
      >
        <SwitchRow
          label="Lock the admin when no one uses it"
          htmlFor="security-away"
          changed={form.away !== saved.away}
          help="Unlock with the password or a passkey."
        >
          <SwitchField
            id="security-away"
            checked={form.away}
            onChange={(away) => change({ away })}
            showStateText
          />
        </SwitchRow>
        <SettingRow
          label="Lock after"
          htmlFor="security-minutes"
          changed={form.minutes !== saved.minutes}
          helpId="security-minutes-help"
          help="For everyone. Anyone can also lock at once with Lock now in their menu."
        >
          <SelectField
            native
            placeholderOption={null}
            id="security-minutes"
            aria-describedby="security-minutes-help"
            disabled={!form.away}
            value={String(form.minutes)}
            onChange={(value) => change({ minutes: Number(value) })}
            options={MINUTES.map((n) => ({ value: String(n), label: `${n} minutes` }))}
          />
        </SettingRow>
      </SettingsCard>
      <SettingsCard title="Passwords" line="Rules for every password chosen on your site.">
        <SettingRow
          label="Shortest password allowed"
          htmlFor="security-password"
          changed={form.shortest !== saved.shortest}
          helpId="security-password-help"
          help="Counts for every password chosen from now on."
        >
          <div className="oks-set-short">
            <SelectField
              native
              placeholderOption={null}
              id="security-password"
              aria-describedby="security-password-help"
              value={String(form.shortest)}
              onChange={(value) => change({ shortest: Number(value) })}
              options={LENGTHS.map((n) => ({ value: String(n), label: `${n} characters` }))}
            />
          </div>
        </SettingRow>
      </SettingsCard>
      <SettingsCard
        title="Stylesheets from other hosts"
        line="Public pages load styles only from your site and the hosts you allow."
      >
        <h3 className="oks-set-sub" id="security-allowed">
          Allowed hosts
        </h3>
        {hosts.length === 0 ? (
          <p className="oks-set-empty">None yet: styles come only from your site.</p>
        ) : (
          <div className="oks-set-list">
            <ul aria-labelledby="security-allowed">
              {hosts.map((host) => (
                <ListRow
                  key={host}
                  mark={MARKS.world}
                  name={host}
                  line={savedHosts.includes(host) ? "Allowed by you" : "Allowed when you save"}
                  end={
                    <Button
                      variant="ghost"
                      size="sm"
                      isIconOnly
                      aria-label={`Remove ${host}`}
                      onPress={() => change({ hosts: hosts.filter((h) => h !== host).join("\n") })}
                    >
                      ×
                    </Button>
                  }
                />
              ))}
            </ul>
          </div>
        )}
        <div className="oks-security-add">
          <TextField
            aria-label="Add a host"
            placeholder="Add a host, like cdn.example.com"
            spellCheck={false}
            value={newHost}
            onChange={setNewHost}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addHost();
              }
            }}
          />
          <Button variant="bordered" onPress={addHost}>
            Allow
          </Button>
        </div>
        {blocked.length > 0 ? (
          <>
            <h3 className="oks-set-sub" id="security-blocked">
              Blocked
            </h3>
            <div className="oks-set-list">
              <ul aria-labelledby="security-blocked">
                {blocked.map((b) => (
                  <ListRow
                    key={b.host}
                    mark={MARKS.no}
                    tone="warning"
                    name={b.host}
                    line={`Blocked ${b.count === 1 ? "once" : `${b.count} times`}${b.page ? ` on ${b.page}` : ""}`}
                    end={
                      <span className="oks-security-decide">
                        <Button
                          variant="bordered"
                          size="sm"
                          aria-label={`Allow ${b.host}`}
                          onPress={() => void decide(b.host, true)}
                        >
                          Allow
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          isIconOnly
                          aria-label={`Leave ${b.host} blocked and forget it`}
                          onPress={() => void decide(b.host, false)}
                        >
                          ×
                        </Button>
                      </span>
                    }
                  />
                ))}
              </ul>
            </div>
            <p className="oks-set-empty">
              If you do not know a host, leave it blocked: a visitor&apos;s own browser may have
              added it.
            </p>
          </>
        ) : null}
      </SettingsCard>
      <ChangesBar
        changes={changes}
        note={note}
        saving={saving}
        onDiscard={() => {
          setForm(saved);
          setNewHost("");
          setProblem(null);
        }}
      />
    </form>
  );
}
