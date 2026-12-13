"use client";
// Your account > Profile (its board): the name and photo readers see, a website, a short bio, and a language and time zone.
// Everything is saved with the bar at the foot, which counts what changed and can throw it away. A card on the right shows how
// readers see the person, and what their place on the site is.
import type { Profile } from "@oks-page/core";
import { Alert, Button, SelectField, TextAreaField, TextField } from "oks-ui";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { loadFile } from "./media-client";
import { MediaPicker } from "./media-picker";
import { ChangesBar, ListRow, SettingsCard, useLeaveWarning } from "./settings-rows";

const BIO_LIMIT = 300;

const fieldsOf = (p: Profile) => ({
  name: p.name,
  photo: p.photo,
  website: p.website,
  bio: p.bio,
  timeZone: p.timeZone,
});

/** The picture, or the first letter of the name when there is none. */
function Face({ name, url, size }: { name: string; url: string | null; size: 48 | 80 }) {
  const initial =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join("") || "?";
  return url ? (
    <img src={url} alt="" width={size} height={size} className="oks-you-face" />
  ) : (
    <span className="oks-you-face" data-size={size} aria-hidden="true">
      {initial}
    </span>
  );
}

export function ProfileScreen({ initial, zones }: { initial: Profile; zones: string[] }) {
  const router = useRouter();
  const [saved, setSaved] = useState(() => fieldsOf(initial));
  const [form, setForm] = useState(saved);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [url, setUrl] = useState<string | null>(null);

  // The chosen picture's address, asked for whenever the choice changes.
  useEffect(() => {
    let current = true;
    if (!form.photo) {
      setUrl(null);
      return;
    }
    void loadFile(form.photo)
      .then(({ item }) => {
        if (current) setUrl(item.url);
      })
      .catch(() => {
        if (current) setUrl(null);
      });
    return () => {
      current = false;
    };
  }, [form.photo]);

  const changes = (Object.keys(form) as (keyof typeof form)[]).filter(
    (key) => form[key] !== saved[key],
  ).length;
  const change = (next: Partial<typeof form>) => {
    setNote("");
    setForm((now) => ({ ...now, ...next }));
  };
  useLeaveWarning(changes > 0);

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    const answer = await request<{ profile?: Profile }>("/api/admin/profile", {
      method: "PUT",
      json: form,
      fallback: "It could not be saved.",
    });
    const profile = answer.body?.profile;
    if (!answer.ok || !profile) {
      setNote("");
      setProblem(answer.message);
    } else {
      const next = fieldsOf(profile);
      setSaved(next);
      setForm(next);
      setNote("Saved.");
      router.refresh();
    }
    setSaving(false);
  }

  const shownName = form.name.trim() || "Your name";

  return (
    <form className="oks-you-profile" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard
        title="How readers see you"
        titleId="profile-about"
        line="Readers see them next to what you write."
      >
        <div className="oks-set-list">
          <ul aria-label="Your photo">
            <ListRow
              mark={<Face name={shownName} url={url} size={48} />}
              name="Photo"
              line={
                form.photo ? "Chosen from Media." : "Without one, your first letters are shown."
              }
              end={
                <span className="oks-you-actions">
                  {form.photo ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      color="danger"
                      onPress={() => change({ photo: "" })}
                    >
                      Remove
                    </Button>
                  ) : null}
                  <Button variant="bordered" size="sm" onPress={() => setPicking(true)}>
                    {form.photo ? "Change photo" : "Choose photo"}
                  </Button>
                </span>
              }
            />
          </ul>
        </div>
        <TextField
          label="Name shown to readers"
          required
          maxLength={80}
          value={form.name}
          onChange={(name) => change({ name })}
        />
        <TextAreaField
          label="Short bio"
          rows={3}
          maxLength={BIO_LIMIT}
          value={form.bio}
          description={`One or two lines, shown under your posts. Up to ${BIO_LIMIT} characters.`}
          onChange={(bio) => change({ bio })}
        />
        <TextField
          label="Website"
          placeholder="https://"
          maxLength={200}
          value={form.website}
          onChange={(website) => change({ website })}
        />
      </SettingsCard>
      <SettingsCard
        title="Language and time"
        titleId="profile-language"
        line="For you only. Visitors see the site's own language."
      >
        <div className="oks-you-pair">
          <SelectField
            native
            placeholderOption={null}
            label="Language of the admin"
            value="en"
            onChange={() => {}}
            options={[{ value: "en", label: "English" }]}
            description="More languages come later."
          />
          <SelectField
            native
            placeholderOption={null}
            label="Time zone"
            value={form.timeZone}
            onChange={(timeZone) => change({ timeZone: String(timeZone) })}
            options={[
              { value: "", label: "Same as the site" },
              ...zones.map((name) => ({ value: name, label: name.replace(/_/g, " ") })),
            ]}
            description="For dates and times in the admin."
          />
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
      <MediaPicker
        isOpen={picking}
        onClose={() => setPicking(false)}
        title="Choose your photo from the library"
        pickLabel="Use as my photo"
        onPick={(item) => {
          setPicking(false);
          change({ photo: item.id });
        }}
      />
    </form>
  );
}
