"use client";
// Settings > General (its board): the site's name, tagline, icon and address, and the time zone. Everything is saved with
// the bar at the foot, which counts what changed and can throw it away.
import type { GeneralSettings } from "@oks-page/core";
import { formatInZone } from "@oks-page/core/timezone";
import { Alert, Button, SelectField, TextField } from "oks-ui";
import { useEffect, useState, type FormEvent } from "react";
import { MediaPicker } from "./media-picker";
import { SaveBar, SettingRow, SettingsCard } from "./settings-rows";
import { useInBrowser } from "./time-format";

const failure = (body: unknown, fallback: string): string =>
  (body as { error?: { message?: string } } | null)?.error?.message ?? fallback;

export interface SiteIcon {
  url: string;
  width: number;
}

async function put(url: string, value: unknown, fallback: string): Promise<unknown> {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(value),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(failure(body, fallback));
  return body;
}

/** "PNG" from the end of a file's address. */
const kindOf = (url: string): string =>
  /\.([a-z0-9]+)(?:\?|$)/i.exec(url)?.[1]?.toUpperCase() ?? "";

export function GeneralSettingsFormScreen({
  initial,
  zones,
  initialIcon,
  address,
}: {
  initial: GeneralSettings;
  /** Every time zone name the site can use. */
  zones: string[];
  initialIcon: SiteIcon | null;
  /** The site's address, set where the site runs. */
  address: string;
}) {
  const fields = (s: GeneralSettings) => ({
    siteName: s.siteName,
    tagline: s.tagline,
    zone: s.timeZone ?? "",
  });
  const [saved, setSaved] = useState(() => fields(initial));
  const [form, setForm] = useState(saved);
  const [savedIcon, setSavedIcon] = useState(initialIcon);
  // A picture chosen (or the icon taken away) and not saved yet.
  const [iconChange, setIconChange] = useState<{
    mediaId: string | null;
    shown: SiteIcon | null;
  }>();
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inBrowser = useInBrowser();
  const icon = iconChange ? iconChange.shown : savedIcon;
  const changedFields = (Object.keys(form) as (keyof typeof form)[]).filter(
    (key) => form[key] !== saved[key],
  ).length;
  const changes = changedFields + (iconChange ? 1 : 0);
  const change = (next: Partial<typeof form>) => {
    setNote("");
    setForm((now) => ({ ...now, ...next }));
  };

  // Leaving with changes that were not saved asks first.
  useEffect(() => {
    if (changes === 0) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [changes]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    try {
      if (changedFields > 0) {
        const body = (await put(
          "/api/admin/settings/general",
          {
            siteName: form.siteName,
            tagline: form.tagline,
            timeZone: form.zone === "" ? null : form.zone,
          },
          "It could not be saved.",
        )) as { settings: GeneralSettings };
        const next = fields(body.settings);
        setSaved(next);
        setForm(next);
      }
      if (iconChange) {
        const body = (await put(
          "/api/admin/settings/site-icon",
          { mediaId: iconChange.mediaId },
          "The site icon could not be saved.",
        )) as { icon: SiteIcon | null };
        setSavedIcon(body.icon);
        setIconChange(undefined);
      }
      setNote("Saved.");
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    }
    setSaving(false);
  }

  return (
    <form className="oks-general-settings oks-set-form" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard title="Your site">
        <SettingRow
          label="Site name"
          htmlFor="general-name"
          helpId="general-name-help"
          help="Shown in the browser tab and in search results."
        >
          <TextField
            id="general-name"
            name="siteName"
            required
            maxLength={100}
            aria-describedby="general-name-help"
            value={form.siteName}
            onChange={(siteName) => change({ siteName })}
          />
        </SettingRow>
        <SettingRow
          label="Tagline"
          htmlFor="general-tagline"
          helpId="general-tagline-help"
          help="A short line about the site. Some themes show it."
        >
          <TextField
            id="general-tagline"
            name="tagline"
            maxLength={200}
            aria-describedby="general-tagline-help"
            value={form.tagline}
            onChange={(tagline) => change({ tagline })}
          />
        </SettingRow>
        <SettingRow
          label="Site icon"
          help="The small picture in the browser tab. Square, at least 512 × 512."
        >
          <div className="oks-set-icon">
            {icon ? (
              <img src={icon.url} alt="Your site icon" width={56} height={56} />
            ) : (
              <span className="oks-set-icon-none" aria-hidden="true" />
            )}
            <span className="oks-set-icon-words">
              {icon ? `${icon.width} × ${icon.width} · ${kindOf(icon.url)}` : "No site icon yet."}
            </span>
            <Button
              variant="bordered"
              aria-label={icon ? "Replace the site icon" : "Choose a site icon"}
              onPress={() => setPicking(true)}
            >
              {icon ? "Replace" : "Choose"}
            </Button>
            {icon ? (
              <Button
                variant="ghost"
                aria-label="Remove the site icon"
                onPress={() => {
                  setNote("");
                  setIconChange(savedIcon ? { mediaId: null, shown: null } : undefined);
                }}
              >
                Remove
              </Button>
            ) : null}
          </div>
        </SettingRow>
        <SettingRow
          label="Site address"
          htmlFor="general-address"
          helpId="general-address-help"
          help={
            <>
              <a href="/admin/settings/domains">Domains</a> says how it is set.
            </>
          }
        >
          <TextField
            id="general-address"
            readOnly
            aria-describedby="general-address-help"
            value={address}
          />
        </SettingRow>
      </SettingsCard>
      <SettingsCard title="Date and time">
        <SettingRow
          label="Time zone"
          htmlFor="general-zone"
          helpId="general-zone-help"
          help="The time to publish a page, and the dates the admin shows, use this time zone."
        >
          <SelectField
            native
            placeholderOption={null}
            id="general-zone"
            aria-describedby="general-zone-help"
            value={form.zone}
            onChange={(zone) => change({ zone: String(zone) })}
            options={[
              { value: "", label: "Automatic (each person’s own browser)" },
              ...zones.map((name) => ({ value: name, label: name.replace(/_/g, " ") })),
            ]}
          />
          {form.zone && inBrowser ? (
            <p>{`It is ${formatInZone(Date.now(), form.zone, { dateStyle: "medium", timeStyle: "short" })} there now.`}</p>
          ) : null}
        </SettingRow>
      </SettingsCard>
      <SaveBar
        note={
          changes > 0
            ? `${changes} unsaved ${changes === 1 ? "change" : "changes"}`
            : note || "No changes"
        }
      >
        <div className="oks-save-actions">
          {changes > 0 ? (
            <Button
              variant="bordered"
              onPress={() => {
                setForm(saved);
                setIconChange(undefined);
                setProblem(null);
              }}
            >
              Discard changes
            </Button>
          ) : null}
          <Button color="primary" type="submit" isDisabled={changes === 0 || saving}>
            Save changes
          </Button>
        </div>
      </SaveBar>
      <MediaPicker
        isOpen={picking}
        onClose={() => setPicking(false)}
        title="Choose a site icon from the library"
        pickLabel="Use as site icon"
        onPick={(item) => {
          setPicking(false);
          setNote("");
          setIconChange({
            mediaId: item.id,
            shown: { url: item.url, width: item.width ?? 0 },
          });
        }}
      />
    </form>
  );
}
