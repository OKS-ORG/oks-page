"use client";
// Settings > General (settings-general.html): Your site (name, short description, site icon), Address (where people find
// the site, with Manage domains), Time and dates (the time zone), and "Is your site open?" (maintenance mode on or off).
// Everything is saved with the bar at the foot, which counts what changed and can throw it away. Not built (new work on the
// board): the logo, "Week starts on" and the date and time formats.
import type { GeneralSettings } from "@oks-page/core";
import { formatInZone } from "@oks-page/core/timezone";
import { Alert, Button, RadioGroupField, SelectField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { MediaPicker } from "./media-picker";
import { requestOrThrow } from "./admin-request";
import { ChangesBar, choice, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";
import { useInBrowser } from "./time-format";
import { useAdminMove } from "./admin-navigation";

export interface SiteIcon {
  url: string;
  width: number;
}

const put = (url: string, json: unknown, fallback: string): Promise<unknown> =>
  requestOrThrow(url, { method: "PUT", json, fallback });

/** "PNG" from the end of a file's address. */
const kindOf = (url: string): string =>
  /\.([a-z0-9]+)(?:\?|$)/i.exec(url)?.[1]?.toUpperCase() ?? "";

export function GeneralSettingsFormScreen({
  initial,
  zones,
  initialIcon,
  address,
  initialOpen,
}: {
  /** Maintenance mode is off: everyone may visit. */
  initialOpen: boolean;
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
  const [savedOpen, setSavedOpen] = useState(initialOpen);
  const [open, setOpen] = useState(initialOpen);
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
  const move = useAdminMove();
  const icon = iconChange ? iconChange.shown : savedIcon;
  const changedFields = (Object.keys(form) as (keyof typeof form)[]).filter(
    (key) => form[key] !== saved[key],
  ).length;
  const changes = changedFields + (iconChange ? 1 : 0) + (open !== savedOpen ? 1 : 0);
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
      if (open !== savedOpen) {
        await put(
          "/api/admin/settings/maintenance",
          { enabled: !open },
          "Opening or closing the site could not be saved.",
        );
        setSavedOpen(open);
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
      <SettingsCard
        title="Your site"
        line="The name and words people see in the browser tab and in search results."
      >
        <SettingRow
          label="Site name"
          changed={form.siteName !== saved.siteName}
          htmlFor="general-name"
        >
          <TextField
            id="general-name"
            name="siteName"
            required
            maxLength={100}
            value={form.siteName}
            onChange={(siteName) => change({ siteName })}
          />
        </SettingRow>
        <SettingRow
          label="Short description"
          changed={form.tagline !== saved.tagline}
          htmlFor="general-tagline"
          helpId="general-tagline-help"
          help="One line about the site. Some themes show it under the name."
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
        <SettingRow label="Site icon" changed={Boolean(iconChange)}>
          <div className="oks-set-icon">
            {icon ? (
              <img src={icon.url} alt="Your site icon" width={44} height={44} />
            ) : (
              <span className="oks-set-icon-none" aria-hidden="true" />
            )}
            <span className="oks-set-icon-words">
              {icon
                ? `Shown in the browser tab and the admin header · ${icon.width} × ${icon.width} · ${kindOf(icon.url)}`
                : "Shown in the browser tab and the admin header. Square, at least 512 × 512."}
            </span>
            <Button
              variant="bordered"
              aria-label={icon ? "Replace the site icon" : "Choose a site icon"}
              onPress={() => setPicking(true)}
            >
              {icon ? "Change" : "Choose"}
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
      </SettingsCard>
      <SettingsCard title="Address" line="Where people find your site.">
        <div className="oks-set-address">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18" />
          </svg>
          <div>
            <b>{address.replace(/^https?:\/\//, "")}</b>
            {address.startsWith("https://") ? (
              <span className="oks-set-secure">Secure · your main address</span>
            ) : (
              <span>Your main address</span>
            )}
          </div>
          <Button variant="bordered" onPress={() => move("/admin/settings/domains")}>
            Manage domains
          </Button>
        </div>
      </SettingsCard>
      <SettingsCard
        title="Time and dates"
        line="Used for scheduled posts and the dates the admin shows."
      >
        <SettingRow label="Time zone" changed={form.zone !== saved.zone} htmlFor="general-zone">
          <SelectField
            native
            placeholderOption={null}
            id="general-zone"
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
      <SettingsCard
        title="Is your site open?"
        line="Close it while you build. People who manage the site still see everything."
      >
        <RadioGroupField
          label="Is your site open?"
          value={open ? "open" : "closed"}
          onChange={(value) => {
            setNote("");
            setOpen(value === "open");
          }}
          options={[
            {
              value: "open",
              label: choice("Open to everyone", "Anyone can visit and search engines can list it"),
            },
            {
              value: "closed",
              label: choice("Closed for now", "Visitors see a short “back soon” message"),
            },
          ]}
        />
      </SettingsCard>
      <ChangesBar
        changes={changes}
        note={note}
        saving={saving}
        onDiscard={() => {
          setForm(saved);
          setIconChange(undefined);
          setOpen(savedOpen);
          setProblem(null);
        }}
      />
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
