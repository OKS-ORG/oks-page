"use client";
// Settings > Languages (spec 12), on the settings screens' cards: the language of the site's content and its writing
// direction. Public pages declare them, so browsers, screen readers and search engines read the text right. Several
// languages on one site come in a later release.
import type { SiteLanguage, SiteLanguageChoice } from "@oks-page/core";
import { Alert, Chip, RadioGroupField, SelectField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { ChangesBar, choice, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";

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
    const answer = await request<{ language?: SiteLanguage }>("/api/admin/settings/language", {
      method: "PUT",
      json: form,
      fallback: "The language could not be saved.",
    });
    const body = answer.body;
    setSaving(false);
    if (!answer.ok || !body?.language) {
      setNote("");
      setProblem(answer.message || "The language could not be saved.");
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
        line="The language your pages are written in. The admin stays in English."
      >
        <SettingRow
          label="Language"
          htmlFor="site-language"
          changed={form.tag !== saved.tag}
          helpId="site-language-help"
          help="Used by browsers, screen readers and search engines to read your pages."
        >
          <div className="oks-set-mid">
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
          </div>
        </SettingRow>
        <SettingRow label="Writing direction" changed={form.direction !== saved.direction}>
          <div className="oks-set-stack">
            <RadioGroupField
              label="Writing direction"
              name="direction"
              value={form.direction}
              onChange={(value) => set({ direction: value as SiteLanguage["direction"] })}
              options={[
                {
                  value: "auto",
                  label: choice(
                    `From the language (${chosen?.rtl ? "right to left" : "left to right"})`,
                    "Turns right to left for Arabic, Hebrew and others",
                  ),
                },
                { value: "ltr", label: choice("Always left to right", "Whatever the language") },
                { value: "rtl", label: choice("Always right to left", "Whatever the language") },
              ]}
            />
          </div>
        </SettingRow>
      </SettingsCard>
      <SettingsCard
        title="More than one language"
        line="One language per site for now. This comes in a later release."
      >
        <div className="oks-set-later">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18" />
          </svg>
          <div className="oks-set-later-words">
            <b>Several languages</b>
            <span>Pages and posts in other languages, with a language menu for visitors.</span>
          </div>
          <Chip size="sm" variant="soft">
            Later
          </Chip>
        </div>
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
