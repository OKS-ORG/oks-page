"use client";
// Settings > Branding (spec 11, section 5), on the settings screens' cards: what the admin calls itself. The name is free
// for any site. The color, the look, the logo, the help link and the footer line are the Agency tier's: without an Agency
// key they are shown but cannot be changed, with the way to add a key. The bar at the foot saves.
import type { WhiteLabel } from "@oks-page/core";
import { Alert, SelectField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { ChangesBar, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";

export function BrandingScreen({
  initial,
  agency,
  pictures,
}: {
  initial: WhiteLabel;
  agency: boolean;
  pictures: { id: string; name: string }[];
}) {
  const [saved, setSaved] = useState(() => ({
    name: initial.name,
    logoId: initial.logoId ?? "",
    helpUrl: initial.helpUrl,
    footer: initial.footer,
    color: initial.color,
    look: initial.look as string,
    mode: initial.mode as string,
  }));
  const [form, setForm] = useState(saved);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  type Field = keyof typeof form;
  const changes = (Object.keys(form) as Field[]).filter((key) => form[key] !== saved[key]).length;
  useLeaveWarning(changes > 0);
  const set = (key: Field, value: string) => {
    setNote("");
    setForm((now) => ({ ...now, [key]: value }));
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    const response = await fetch("/api/admin/settings/branding", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...form, logoId: form.logoId === "" ? null : form.logoId }),
    });
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    setSaving(false);
    if (!response.ok) {
      setNote("");
      setProblem(body?.error?.message ?? "The branding could not be saved.");
      return;
    }
    setSaved(form);
    setNote("Saved. Open another screen to see it.");
  }

  const text = (
    key: Field,
    label: string,
    help: string,
    more: { maxLength?: number; placeholder?: string; disabled?: boolean } = {},
  ) => (
    <SettingRow
      label={label}
      htmlFor={`brand-${key}`}
      changed={form[key] !== saved[key]}
      helpId={`brand-${key}-help`}
      help={help}
    >
      <TextField
        id={`brand-${key}`}
        aria-describedby={`brand-${key}-help`}
        value={form[key]}
        onChange={(value) => set(key, value)}
        {...more}
      />
    </SettingRow>
  );
  const choice = (
    key: Field,
    label: string,
    help: string,
    options: { value: string; label: string }[],
  ) => (
    <SettingRow
      label={label}
      htmlFor={`brand-${key}`}
      changed={form[key] !== saved[key]}
      helpId={`brand-${key}-help`}
      help={help}
    >
      <SelectField
        native
        placeholderOption={null}
        id={`brand-${key}`}
        aria-describedby={`brand-${key}-help`}
        disabled={!agency}
        value={form[key]}
        onChange={(value) => set(key, String(value))}
        options={options}
      />
    </SettingRow>
  );

  return (
    <form className="oks-set-form" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard
        title="The admin's own name"
        line="When you give a site to a client, the admin can carry your name instead of the product's. The name is free for every site."
      >
        {text("name", "Admin name", "Up to 40 characters; empty uses the product's own.", {
          maxLength: 40,
        })}
      </SettingsCard>
      {agency ? null : (
        <Alert
          color="warning"
          title="These need an Agency licence key"
          description="The color, the look, the logo, the help link and the footer line are the Agency tier's tools. You can add a key in Settings > Licence keys. Handing a site to a client never needs one."
        />
      )}
      <SettingsCard
        title="For agencies"
        {...(agency ? { line: "An Agency licence key is active, so these can be set." } : {})}
      >
        {text(
          "color",
          "Brand color",
          "Like #1a5fb4. The admin makes light and dark colors from it that stay easy to read.",
          { maxLength: 7, placeholder: "#1a5fb4", disabled: !agency },
        )}
        {choice(
          "look",
          "Look",
          "For people who have not chosen their own. Each person can change it under Appearance.",
          [
            { value: "", label: "The product's own (Clear Sky)" },
            { value: "clear-sky", label: "Clear Sky" },
            { value: "pine", label: "Pine" },
            { value: "ember", label: "Ember" },
          ],
        )}
        {choice("mode", "Light or dark", "For people who have not chosen their own.", [
          { value: "", label: "The product's own (match the device)" },
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
          { value: "system", label: "Match the device" },
        ])}
        {choice("logoId", "Logo", "A picture from your library.", [
          { value: "", label: "No logo" },
          ...pictures.map((p) => ({ value: p.id, label: p.name })),
        ])}
        {text("helpUrl", "Help link", "An https:// or mailto: address.", { disabled: !agency })}
        {text("footer", "Footer line", "Up to 120 characters; replaces “Developed with …”.", {
          maxLength: 120,
          disabled: !agency,
        })}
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
