"use client";
// Settings > Writing (its board): what a new post starts with, and the comments: whether visitors may write them and when
// one appears. The accessibility check while writing comes with the editor work.
import type { CommentSettings, LayoutChoice, WritingSettings } from "@oks-page/core";
import { Alert, Button, RadioGroupField, SelectField, SwitchField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { SaveBar, SettingRow, SettingsCard } from "./settings-rows";

type Reply = {
  settings?: WritingSettings;
  enabled?: boolean;
  hold?: CommentSettings["hold"];
  error?: { message?: string };
} | null;

async function put(url: string, body: unknown): Promise<{ ok: boolean; body: Reply }> {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { ok: response.ok, body: (await response.json().catch(() => null)) as Reply };
}

export function WritingSettingsScreen({
  initial,
  categories,
  layouts,
  comments,
}: {
  initial: WritingSettings;
  categories: { id: string; name: string }[];
  layouts: LayoutChoice[];
  comments: CommentSettings;
}) {
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(initial);
  const [savedComments, setSavedComments] = useState(comments);
  const [talk, setTalk] = useState(comments);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const writingChanged = JSON.stringify(form) !== JSON.stringify(saved);
  const talkChanged = JSON.stringify(talk) !== JSON.stringify(savedComments);
  const changed = writingChanged || talkChanged;

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    const failed = (body: Reply) => {
      setNote("");
      setProblem(body?.error?.message ?? "The settings could not be saved.");
    };
    if (writingChanged) {
      const { ok, body } = await put("/api/admin/settings/writing", form);
      if (!ok || !body?.settings) return failed(body);
      setSaved(body.settings);
      setForm(body.settings);
    }
    if (talkChanged) {
      const { ok, body } = await put("/api/admin/comments", talk);
      if (!ok || body?.enabled === undefined || !body.hold) return failed(body);
      const next = { enabled: body.enabled, hold: body.hold };
      setSavedComments(next);
      setTalk(next);
    }
    setNote(
      writingChanged ? "Writing settings saved. New posts start with them." : "Comments saved.",
    );
  }

  return (
    <form
      className="oks-set-form"
      aria-labelledby="writing-heading"
      onSubmit={(event) => void save(event)}
    >
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard
        title="New posts"
        titleId="writing-heading"
        line="Defaults for new posts. A post can always be changed on its own edit screen."
      >
        <SettingRow label="Default category" htmlFor="writing-category">
          <SelectField
            native
            placeholderOption={null}
            id="writing-category"
            value={form.defaultCategoryId ?? ""}
            onChange={(value) => setForm({ ...form, defaultCategoryId: String(value) || null })}
            options={[
              { value: "", label: "None" },
              ...categories.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
        </SettingRow>
        <SettingRow
          label="Default layout"
          htmlFor="writing-layout"
          helpId="writing-layout-help"
          help={
            layouts.length === 0
              ? "Layouts you make for pages to choose show here too (Settings, Site editor, New layout)."
              : "Layouts you made in the site editor can be chosen here."
          }
        >
          <SelectField
            native
            placeholderOption={null}
            id="writing-layout"
            value={form.defaultLayout}
            onChange={(value) => setForm({ ...form, defaultLayout: String(value) })}
            aria-describedby="writing-layout-help"
            options={[
              { value: "", label: "Post (the usual layout)" },
              ...layouts.map((l) => ({ value: l.name, label: l.title })),
            ]}
          />
        </SettingRow>
      </SettingsCard>
      <SettingsCard title="Comments" line="What visitors may write under your posts.">
        <SettingRow label="Let visitors comment on posts" htmlFor="writing-comments">
          <SwitchField
            id="writing-comments"
            checked={talk.enabled}
            onChange={(enabled) => setTalk({ ...talk, enabled })}
            showStateText
          />
        </SettingRow>
        <SettingRow
          label="Before a comment appears"
          helpId="writing-hold-help"
          help="A comment with more than two links always waits for you."
        >
          <RadioGroupField
            // The group's name for screen readers; the row shows the same words beside it.
            label="Before a comment appears"
            aria-describedby="writing-hold-help"
            name="writing-hold"
            value={talk.hold}
            onChange={(hold) => setTalk({ ...talk, hold: hold as CommentSettings["hold"] })}
            options={[
              { value: "none", label: "It appears at once" },
              { value: "links", label: "Hold it for review if it has 2 or more links" },
              { value: "all", label: "Hold every comment for review" },
            ]}
          />
        </SettingRow>
      </SettingsCard>
      <SaveBar note={changed ? "You have unsaved changes." : note || "No changes."}>
        <Button type="submit" color="primary" isDisabled={!changed}>
          Save changes
        </Button>
      </SaveBar>
    </form>
  );
}
