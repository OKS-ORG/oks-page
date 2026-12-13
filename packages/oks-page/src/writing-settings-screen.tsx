"use client";
// Settings > Writing (its board): what a new post starts with, the accessibility check while writing, and the comments:
// whether visitors may write them and when one appears. The bar at the foot saves.
import type { CommentSettings, LayoutChoice, WritingSettings } from "@oks-page/core";
import { Alert, RadioGroupField, SelectField, SwitchField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import {
  ChangesBar,
  choice,
  SwitchRow,
  SettingRow,
  SettingsCard,
  useLeaveWarning,
} from "./settings-rows";

type Reply = {
  settings?: WritingSettings;
  enabled?: boolean;
  hold?: CommentSettings["hold"];
  error?: { message?: string };
} | null;

async function put(url: string, body: unknown): Promise<{ ok: boolean; body: Reply }> {
  const answer = await request<NonNullable<Reply>>(url, { method: "PUT", json: body });
  // A site that cannot be reached answers with the same words every screen uses.
  const reply: Reply = answer.status === 0 ? { error: { message: answer.message } } : answer.body;
  return { ok: answer.ok, body: reply };
}

const differences = <T extends object>(now: T, saved: T): number =>
  (Object.keys(now) as (keyof T)[]).filter((key) => now[key] !== saved[key]).length;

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
  const [savedTalk, setSavedTalk] = useState(comments);
  const [talk, setTalk] = useState(comments);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const writingChanges = differences(form, saved);
  const talkChanges = differences(talk, savedTalk);
  const changes = writingChanges + talkChanges;
  const write = (next: Partial<WritingSettings>) => {
    setNote("");
    setForm((now) => ({ ...now, ...next }));
  };
  const comment = (next: Partial<CommentSettings>) => {
    setNote("");
    setTalk((now) => ({ ...now, ...next }));
  };
  useLeaveWarning(changes > 0);

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    const failed = (body: Reply) => {
      setNote("");
      setProblem(body?.error?.message ?? "The settings could not be saved.");
      setSaving(false);
    };
    if (writingChanges > 0) {
      const { ok, body } = await put("/api/admin/settings/writing", form);
      if (!ok || !body?.settings) return failed(body);
      setSaved(body.settings);
      setForm(body.settings);
    }
    if (talkChanges > 0) {
      const { ok, body } = await put("/api/admin/comments", talk);
      if (!ok || body?.enabled === undefined || !body.hold) return failed(body);
      const next = { enabled: body.enabled, hold: body.hold };
      setSavedTalk(next);
      setTalk(next);
    }
    setSaving(false);
    setNote(
      writingChanges > 0 ? "Writing settings saved. New posts start with them." : "Comments saved.",
    );
  }

  return (
    <form className="oks-set-form" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard
        title="New posts"
        line="What every new post starts with. You can change it in each post."
      >
        <div className="oks-set-pair">
          <SettingRow
            label="Default category"
            htmlFor="writing-category"
            changed={form.defaultCategoryId !== saved.defaultCategoryId}
          >
            <SelectField
              native
              placeholderOption={null}
              id="writing-category"
              value={form.defaultCategoryId ?? ""}
              onChange={(value) => write({ defaultCategoryId: String(value) || null })}
              options={[
                { value: "", label: "None" },
                ...categories.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </SettingRow>
          <SettingRow
            label="Default template"
            htmlFor="writing-layout"
            changed={form.defaultLayout !== saved.defaultLayout}
            helpId="writing-layout-help"
            help={
              layouts.length === 0
                ? "Layouts you make in the site editor show here too."
                : "Layouts you made in the site editor can be chosen here."
            }
          >
            <SelectField
              native
              placeholderOption={null}
              id="writing-layout"
              value={form.defaultLayout}
              onChange={(value) => write({ defaultLayout: String(value) })}
              aria-describedby="writing-layout-help"
              options={[
                { value: "", label: "Post (the usual layout)" },
                ...layouts.map((l) => ({ value: l.name, label: l.title })),
              ]}
            />
          </SettingRow>
        </div>
        <SwitchRow
          label="Check accessibility while writing"
          htmlFor="writing-check"
          changed={form.checkAccessibility !== saved.checkAccessibility}
          helpId="writing-check-help"
          help="Points out missing image descriptions and other problems as you write."
        >
          <SwitchField
            id="writing-check"
            aria-describedby="writing-check-help"
            checked={form.checkAccessibility}
            onChange={(checkAccessibility) => write({ checkAccessibility })}
            showStateText
          />
        </SwitchRow>
      </SettingsCard>
      <SettingsCard
        title="Comments"
        line="Whether visitors can comment, and which comments wait for you first."
      >
        <SwitchRow
          label="Let visitors comment on posts"
          htmlFor="writing-comments"
          changed={talk.enabled !== savedTalk.enabled}
          help="A comment box shows under every post."
        >
          <SwitchField
            id="writing-comments"
            checked={talk.enabled}
            onChange={(enabled) => comment({ enabled })}
            showStateText
          />
        </SwitchRow>
        <SettingRow
          label="Before a comment appears"
          changed={talk.hold !== savedTalk.hold}
          helpId="writing-hold-help"
          help="A comment with more than two links always waits for you."
        >
          <div className="oks-set-stack">
            <RadioGroupField
              // The group's name for screen readers; the row shows the same words beside it.
              label="Before a comment appears"
              aria-describedby="writing-hold-help"
              name="writing-hold"
              value={talk.hold}
              onChange={(hold) => comment({ hold: hold as CommentSettings["hold"] })}
              options={[
                {
                  value: "none",
                  label: choice("It appears at once", "Fast, but spam can show for a while"),
                },
                {
                  value: "links",
                  label: choice("Hold it if it has 2 or more links", "Most spam has links"),
                },
                {
                  value: "all",
                  label: choice("Hold every comment for review", "Nothing shows until you say yes"),
                },
              ]}
            />
          </div>
        </SettingRow>
      </SettingsCard>
      <ChangesBar
        changes={changes}
        note={note}
        saving={saving}
        onDiscard={() => {
          setForm(saved);
          setTalk(savedTalk);
          setProblem(null);
        }}
      />
    </form>
  );
}
