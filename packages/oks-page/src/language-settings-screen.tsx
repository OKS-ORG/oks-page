"use client";
// Settings > Languages (spec 12), on the settings screens' cards: the language of the site's content and its writing
// direction. Public pages declare them, so browsers, screen readers and search engines read the text right. Several
// languages on one site come in a later release.
import type { SiteLanguage, SiteLanguageChoice } from "@oks-page/core";
import { Alert, RadioGroupField, SelectField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { ChangesBar, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";

export function LanguageSettingsScreen({
  initial,
  languages,
}: {
  initial: SiteLanguage;
  languages: SiteLanguageChoice[];
}) {
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(initial);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changes = (Object.keys(form) as (keyof SiteLanguage)[]).filter(
    (key) => form[key] !== saved[key],
  ).length;
  const set = (next: Partial<SiteLanguage>) => {
    setNote("");
    setForm((now) => ({ ...now, ...next }));
  };
  useLeaveWarning(changes > 0);
  const chosen = languages.find((l) => l.tag === form.tag);

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    const response = await fetch("/api/admin/settings/language", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const body = (await response.json().catch(() => null)) as {
      language?: SiteLanguage;
      error?: { message?: string };
    } | null;
    setSaving(false);
    if (!response.ok || !body?.language) {
      setNote("");
      setProblem(body?.error?.message ?? "The language could not be saved.");
      return;
    }
    setSaved(body.language);
    setForm(body.language);
    setNote("Language saved. Your site shows the change now.");
  }

  return (
    <form className="oks-set-form" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard
        title="Language of your site"
        line="One language per site for now. Pages and posts in several languages, with a language menu for visitors, come in a later release. The admin stays in English."
      >
        <SettingRow
          label="Language"
          htmlFor="site-language"
          changed={form.tag !== saved.tag}
          helpId="site-language-help"
          help="Used by browsers, screen readers and search engines to read your pages."
        >
          <SelectField
            native
            placeholderOption={null}
            id="site-language"
            aria-describedby="site-language-help"
            value={form.tag}
            onChange={(value) => set({ tag: String(value) })}
            options={[
              ...(chosen ? [] : [{ value: form.tag, label: form.tag }]),
              ...languages.map((l) => ({
                value: l.tag,
                label:
                  l.native === l.name
                    ? `${l.name} · ${l.tag}`
                    : `${l.name} (${l.native}) · ${l.tag}`,
              })),
            ]}
          />
        </SettingRow>
        <SettingRow label="Writing direction" changed={form.direction !== saved.direction}>
          <RadioGroupField
            label="Writing direction"
            name="direction"
            value={form.direction}
            onChange={(value) => set({ direction: value as SiteLanguage["direction"] })}
            options={[
              {
                value: "auto",
                label: `From the language (${chosen?.rtl ? "right to left" : "left to right"})`,
              },
              { value: "ltr", label: "Always left to right" },
              { value: "rtl", label: "Always right to left" },
            ]}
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
