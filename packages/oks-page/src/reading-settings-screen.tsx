"use client";
// Settings > Reading, on the settings screens' cards: what the home page shows, the page that lists your posts, how many
// posts a list shows, and what feeds carry. The bar at the foot saves.
import type { PageChoice, ReadingSettings } from "@oks-page/core";
import { Alert, RadioGroupField, SelectField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { ChangesBar, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";

export function ReadingSettingsScreen({
  initial,
  pages,
}: {
  initial: ReadingSettings;
  pages: PageChoice[];
}) {
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(initial);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changes = (Object.keys(form) as (keyof ReadingSettings)[]).filter(
    (key) => form[key] !== saved[key],
  ).length;
  const set = (next: Partial<ReadingSettings>) => {
    setNote("");
    setForm((now) => ({ ...now, ...next }));
  };
  useLeaveWarning(changes > 0);
  const choices = pages.map((p) => ({ value: p.id, label: p.title || p.slug }));

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    const response = await fetch("/api/admin/settings/reading", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const body = (await response.json().catch(() => null)) as {
      settings?: ReadingSettings;
      error?: { message?: string };
    } | null;
    setSaving(false);
    if (!response.ok || !body?.settings) {
      setNote("");
      setProblem(body?.error?.message ?? "The settings could not be saved.");
      return;
    }
    setSaved(body.settings);
    setForm(body.settings);
    setNote("Reading settings saved. Your site shows the change now.");
  }

  return (
    <form className="oks-set-form" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard title="What visitors see first">
        <SettingRow label="Your home page shows" changed={form.homeShows !== saved.homeShows}>
          <RadioGroupField
            label="Your home page shows"
            name="home-shows"
            value={form.homeShows}
            onChange={(value) => set({ homeShows: value as ReadingSettings["homeShows"] })}
            options={[
              { value: "posts", label: "Your latest posts" },
              { value: "page", label: "A page you choose" },
            ]}
          />
        </SettingRow>
        {form.homeShows === "page" ? (
          <SettingRow
            label="Home page"
            htmlFor="reading-home"
            changed={form.homePageId !== saved.homePageId}
          >
            <SelectField
              native
              placeholderOption={null}
              id="reading-home"
              value={form.homePageId ?? ""}
              onChange={(value) => set({ homePageId: String(value) || null })}
              options={[{ value: "", label: 'The page at the address "home"' }, ...choices]}
            />
          </SettingRow>
        ) : null}
        <SettingRow
          label="Posts page"
          htmlFor="reading-posts"
          changed={form.postsPageId !== saved.postsPageId}
          helpId="reading-posts-help"
          help="Your posts are listed on this page, in place of its own text."
        >
          <SelectField
            native
            placeholderOption={null}
            id="reading-posts"
            aria-describedby="reading-posts-help"
            value={form.postsPageId ?? ""}
            onChange={(value) => set({ postsPageId: String(value) || null })}
            options={[{ value: "", label: "None" }, ...choices]}
          />
        </SettingRow>
      </SettingsCard>
      <SettingsCard title="Lists and feeds">
        <SettingRow
          label="Posts per page"
          htmlFor="reading-per-page"
          changed={form.perPage !== saved.perPage}
          helpId="reading-per-page-help"
          help="For the newest posts and for the category and tag lists. Older posts are on the next pages (“Older posts”, at addresses such as /page/2)."
        >
          <TextField
            id="reading-per-page"
            type="number"
            min={1}
            max={50}
            aria-describedby="reading-per-page-help"
            value={String(form.perPage)}
            onChange={(value) =>
              set({ perPage: Math.max(1, Math.min(50, Math.round(Number(value)) || 1)) })
            }
          />
        </SettingRow>
        <SettingRow label="Feeds show" changed={form.feedFullText !== saved.feedFullText}>
          <RadioGroupField
            label="Feeds show"
            name="feed-text"
            value={form.feedFullText ? "full" : "summary"}
            onChange={(value) => set({ feedFullText: value === "full" })}
            options={[
              { value: "full", label: "The full text" },
              { value: "summary", label: "A summary" },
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
