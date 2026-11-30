"use client";
// Settings > Media, on the settings screens' cards: the biggest file, the biggest picture, and whether photo details are
// kept. The bar at the foot saves.
import type { MediaSettingsForm } from "@oks-page/core";
import { Alert, RadioGroupField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { ChangesBar, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";

const failure = (body: unknown, fallback: string): string =>
  (body as { error?: { message?: string } } | null)?.error?.message ?? fallback;

export function MediaSettingsFormScreen({ initial }: { initial: MediaSettingsForm }) {
  const fields = (s: MediaSettingsForm) => ({
    megabytes: String(s.maxMegabytes),
    megapixels: String(s.maxMegapixels),
    keep: s.keepMetadata ? "keep" : "remove",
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
      const response = await fetch("/api/admin/settings/media", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          maxMegabytes: Number(form.megabytes),
          maxMegapixels: Number(form.megapixels),
          keepMetadata: form.keep === "keep",
        }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(failure(body, "It could not be saved."));
      const next = fields((body as { settings: MediaSettingsForm }).settings);
      setSaved(next);
      setForm(next);
      setNote("Saved. The new limits count from the next upload.");
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    }
    setSaving(false);
  }

  return (
    <form className="oks-set-form" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard title="Uploads">
        <SettingRow
          label="Biggest file (MB)"
          htmlFor="media-megabytes"
          changed={form.megabytes !== saved.megabytes}
          helpId="media-megabytes-help"
          help="Bigger files are refused. Your host may have its own, lower limit."
        >
          <TextField
            id="media-megabytes"
            name="maxMegabytes"
            inputMode="decimal"
            aria-describedby="media-megabytes-help"
            value={form.megabytes}
            onChange={(megabytes) => set({ megabytes })}
          />
        </SettingRow>
        <SettingRow
          label="Biggest picture (megapixels)"
          htmlFor="media-megapixels"
          changed={form.megapixels !== saved.megapixels}
          helpId="media-megapixels-help"
          help="A picture with more pixels than this is refused. A 12 megapixel photo is 4000 × 3000."
        >
          <TextField
            id="media-megapixels"
            name="maxMegapixels"
            inputMode="decimal"
            aria-describedby="media-megapixels-help"
            value={form.megapixels}
            onChange={(megapixels) => set({ megapixels })}
          />
        </SettingRow>
      </SettingsCard>
      <SettingsCard title="Photos">
        <SettingRow
          label="Photo details"
          changed={form.keep !== saved.keep}
          help="Where and with which camera a photo was taken."
        >
          <RadioGroupField
            label="Photo details"
            name="keepMetadata"
            options={[
              { label: "Remove them (better for privacy)", value: "remove" },
              { label: "Keep them", value: "keep" },
            ]}
            value={form.keep}
            onChange={(keep) => set({ keep: String(keep) })}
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
