"use client";
// Your account > Profile (its board): the name and photo readers see, a website, a short bio, and a language and time zone.
// Everything is saved with the bar at the foot, which counts what changed and can throw it away. A card on the right shows how
// readers see the person, and what their place on the site is.
import type { Profile } from "@oks-page/core";
import { Alert, Button, Chip, SelectField, TextAreaField, TextField } from "oks-ui";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { loadFile } from "./media-client";
import { MediaPicker } from "./media-picker";
import { ChangesBar, useLeaveWarning } from "./settings-rows";

const BIO_LIMIT = 300;
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const moment = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC";

const fieldsOf = (p: Profile) => ({
  name: p.name,
  photo: p.photo,
  website: p.website,
  bio: p.bio,
  timeZone: p.timeZone,
});

/** The picture, or the first letter of the name when there is none. */
function Face({ name, url, size }: { name: string; url: string | null; size: 48 | 80 }) {
  const initial = name.trim().slice(0, 1).toUpperCase() || "?";
  return url ? (
    <img src={url} alt="" width={size} height={size} className="oks-profile-face" />
  ) : (
    <span className="oks-profile-face oks-profile-initial" data-size={size} aria-hidden="true">
      {initial}
    </span>
  );
}

export function ProfileScreen({ initial, zones }: { initial: Profile; zones: string[] }) {
  const router = useRouter();
  const [saved, setSaved] = useState(() => fieldsOf(initial));
  const [form, setForm] = useState(saved);
  const [roleLabel] = useState(initial.roleLabel);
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
    try {
      const response = await fetch("/api/admin/profile", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const body = (await response.json().catch(() => null)) as {
        profile?: Profile;
        error?: { message?: string };
      } | null;
      if (!response.ok || !body?.profile) {
        setNote("");
        setProblem(body?.error?.message ?? "It could not be saved.");
      } else {
        const next = fieldsOf(body.profile);
        setSaved(next);
        setForm(next);
        setNote("Saved.");
        router.refresh();
      }
    } catch {
      setNote("");
      setProblem("The site could not be reached. Try again.");
    }
    setSaving(false);
  }

  const shownName = form.name.trim() || "Your name";
  const site = form.website.replace(/^https?:\/\//, "").replace(/\/$/, "");

  return (
    <form className="oks-set-form oks-profile" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <div className="oks-profile-grid">
        <div className="oks-profile-main">
          <section aria-labelledby="profile-about">
            <h2 id="profile-about">About you</h2>
            <div className="oks-profile-photo">
              <Face name={shownName} url={url} size={80} />
              <div>
                <div className="oks-row-actions">
                  <Button variant="bordered" onPress={() => setPicking(true)}>
                    {form.photo ? "Change photo" : "Choose photo"}
                  </Button>
                  {form.photo ? (
                    <Button variant="ghost" color="danger" onPress={() => change({ photo: "" })}>
                      Remove
                    </Button>
                  ) : null}
                </div>
                <p>
                  A square picture, at least 256 × 256. Without one, your first letter is shown.
                </p>
              </div>
            </div>
            <div className="oks-profile-fields">
              <TextField
                label="Name shown to readers"
                required
                maxLength={80}
                value={form.name}
                onChange={(name) => change({ name })}
              />
              <TextField
                label="Website"
                placeholder="https://"
                maxLength={200}
                value={form.website}
                onChange={(website) => change({ website })}
              />
              <div className="oks-profile-wide">
                <TextField
                  label="Email address"
                  readOnly
                  value={initial.email}
                  description="We send a link to the new address first. It changes only after you open it."
                  onChange={() => {}}
                />
                <div className="oks-profile-email">
                  <Chip
                    size="sm"
                    variant="soft"
                    color={initial.emailVerified ? "success" : "warning"}
                  >
                    {initial.emailVerified ? "Confirmed" : "Not confirmed yet"}
                  </Chip>
                  <a href="/admin/account">Change email</a>
                </div>
              </div>
              <div className="oks-profile-wide">
                <TextAreaField
                  label="Short bio"
                  rows={3}
                  maxLength={BIO_LIMIT}
                  value={form.bio}
                  description={`Shown under your posts. Up to ${BIO_LIMIT} characters.`}
                  onChange={(bio) => change({ bio })}
                />
              </div>
            </div>
          </section>

          <section aria-labelledby="profile-language">
            <h2 id="profile-language">Language and time</h2>
            <div className="oks-profile-fields">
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
              />
            </div>
          </section>
        </div>

        <div className="oks-profile-side">
          <section aria-labelledby="profile-seen">
            <h2 id="profile-seen">How readers see you</h2>
            <div className="oks-profile-seen">
              <Face name={shownName} url={url} size={48} />
              <div>
                <b>{shownName}</b>
                {form.bio ? <p>{form.bio}</p> : null}
                {site ? <span>{site}</span> : null}
              </div>
            </div>
          </section>
          <section aria-labelledby="profile-place">
            <h2 id="profile-place">Your place on this site</h2>
            <dl className="oks-profile-facts">
              <div>
                <dt>Role</dt>
                <dd>
                  <Chip size="sm" variant="soft" color="success">
                    {roleLabel || "Member"}
                  </Chip>
                </dd>
              </div>
              <div>
                <dt>Member since</dt>
                <dd>{initial.joinedAt === null ? "-" : day(initial.joinedAt)}</dd>
              </div>
              <div>
                <dt>Last signed in</dt>
                <dd>{initial.lastSignedInAt === null ? "-" : moment(initial.lastSignedInAt)}</dd>
              </div>
              <div>
                <dt>Entries written</dt>
                <dd>{initial.entries}</dd>
              </div>
            </dl>
            <p>Only an administrator can change a role, under People.</p>
          </section>
        </div>
      </div>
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
