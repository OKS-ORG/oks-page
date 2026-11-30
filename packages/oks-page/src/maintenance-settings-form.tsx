"use client";
// Maintenance mode, on the settings screens' cards: on or off, and the message visitors see. The bar at the foot saves.
// Settings > Advanced shows the same card with its other cards under it.
import type { MaintenanceSettings } from "@oks-page/core";
import { Alert, RadioGroupField, TextAreaField } from "oks-ui";
import { useState, type FormEvent, type ReactNode } from "react";
import { ChangesBar, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";

const failure = (body: unknown, fallback: string): string =>
  (body as { error?: { message?: string } } | null)?.error?.message ?? fallback;

export function MaintenanceSettingsFormScreen({
  initial,
  children,
}: {
  initial: MaintenanceSettings;
  /** More cards, between this one and the bar. */
  children?: ReactNode;
}) {
  const fields = (s: MaintenanceSettings) => ({
    mode: s.enabled ? "on" : "off",
    message: s.message,
  });
  const [saved, setSaved] = useState(() => fields(initial));
  const [form, setForm] = useState(saved);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changes = (Object.keys(form) as (keyof typeof form)[]).filter(
    (key) => form[key] !== saved[key],
  ).length;
  const set = (next: Partial<typeof form>) => {
    setNote("");
    setForm((now) => ({ ...now, ...next }));
  };
  useLeaveWarning(changes > 0);

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    try {
      const response = await fetch("/api/admin/settings/maintenance", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: form.mode === "on", message: form.message }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(failure(body, "It could not be saved."));
      const settings = (body as { settings: MaintenanceSettings }).settings;
      setSaved(fields(settings));
      setForm(fields(settings));
      setNote(
        settings.enabled
          ? "Saved. Visitors now see the maintenance page. You still see the real site while you are signed in."
          : "Saved. The site is open to everyone.",
      );
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    }
    setSaving(false);
  }

  return (
    <form className="oks-set-form" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard title="Maintenance mode">
        <SettingRow
          label="Who sees the site"
          changed={form.mode !== saved.mode}
          help="While it is on, search engines are told to come back later (status 503), and the sign-in page and the admin stay open so you can turn it off. A site made as plain files (static export) has no server, so this does not apply to it."
        >
          <RadioGroupField
            label="Who sees the site"
            name="maintenance"
            value={form.mode}
            onChange={(mode) => set({ mode: String(mode) })}
            options={[
              { label: "Off: the site is open to everyone", value: "off" },
              {
                label:
                  "On: visitors see a maintenance page; administrators who are signed in see the site",
                value: "on",
              },
            ]}
          />
        </SettingRow>
        <SettingRow
          label="Message for visitors"
          htmlFor="maintenance-message"
          changed={form.message !== saved.message}
        >
          <TextAreaField
            id="maintenance-message"
            name="message"
            rows={4}
            maxLength={500}
            value={form.message}
            onChange={(message) => set({ message })}
          />
        </SettingRow>
      </SettingsCard>
      {children}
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
