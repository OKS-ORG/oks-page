"use client";
// Settings > Admin look (settings-admin-look.html): the team's starting look for the admin, under each person's own choice
// (Your account > Appearance). Light or dark, the main colour and the logo are the Agency tier's (founder, 13 December 2026):
// without an Agency key they are shown but locked, with the way to add a key. The website's look is in Themes, never here.
// It saves through the branding settings, sending every white-label value back so nothing else changes.
import type { WhiteLabel } from "@oks-page/core";
import { Alert, Button, RadioGroupField, TextField } from "oks-ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAdminMove } from "./admin-navigation";
import { request } from "./admin-request";
import { MediaPicker } from "./media-picker";
import { ChangesBar, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";

/** The six ready colours of the board; any other "#rrggbb" can be written in the box. */
const SWATCHES = [
  { key: "blue", name: "Blue", hex: "#0b57d0" },
  { key: "green", name: "Green", hex: "#0f6e56" },
  { key: "red", name: "Red", hex: "#c62828" },
  { key: "purple", name: "Purple", hex: "#7c3aed" },
  { key: "orange", name: "Orange", hex: "#b45309" },
  { key: "teal", name: "Teal", hex: "#0e7490" },
] as const;

const COLOR = /^#[0-9a-f]{6}$/;

interface Logo {
  id: string;
  name: string;
  url: string;
}

export function AdminLookScreen({
  initial,
  agency,
  logo,
}: {
  initial: WhiteLabel;
  agency: boolean;
  logo: Logo | null;
}) {
  const move = useAdminMove();
  const start: { mode: string; color: string; logo: Logo | null } = {
    mode: initial.mode || "system",
    color: initial.color,
    logo,
  };
  const [saved, setSaved] = useState(start);
  const [form, setForm] = useState(start);
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changes =
    Number(form.mode !== saved.mode) +
    Number(form.color !== saved.color) +
    Number((form.logo?.id ?? null) !== (saved.logo?.id ?? null));
  useLeaveWarning(changes > 0);
  const change = (patch: Partial<typeof form>) => {
    setNote("");
    setForm((now) => ({ ...now, ...patch }));
  };

  // The small square in the colour box shows the colour written there.
  const own = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    own.current?.style.setProperty(
      "--oks-al-own",
      COLOR.test(form.color) ? form.color : "transparent",
    );
  }, [form.color]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    const answer = await request("/api/admin/settings/branding", {
      method: "PUT",
      json: {
        name: initial.name,
        helpUrl: initial.helpUrl,
        footer: initial.footer,
        look: initial.look,
        mode: form.mode,
        color: form.color.trim().toLowerCase(),
        logoId: form.logo?.id ?? null,
      },
      fallback: "The admin look could not be saved.",
    });
    setSaving(false);
    if (!answer.ok) {
      setNote("");
      setProblem(answer.message);
      return;
    }
    setSaved(form);
    setNote("Saved. Open another screen to see it.");
  }

  const swatch = SWATCHES.find((s) => s.hex === form.color.trim().toLowerCase());

  return (
    <form className="oks-set-form" onSubmit={(event) => void save(event)}>
      <p className="oks-al-only">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 8h.01M11 12h1v4h1" />
        </svg>
        <span>
          This is only the admin, for you and your team. Your website&apos;s look is in{" "}
          <Button variant="link" className="oks-al-themes" onPress={() => move("/admin/themes")}>
            Themes
          </Button>
          .
        </span>
      </p>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      {agency ? null : (
        <Alert
          color="warning"
          variant="soft"
          title="These need an Agency licence key"
          description="The team's light or dark, main colour and logo are the Agency tier's. Each person can still choose their own look in Your account › Appearance."
          actions={
            <Button variant="bordered" onPress={() => move("/admin/settings/licences")}>
              Add a key
            </Button>
          }
        />
      )}
      <SettingsCard title="Light or dark" line="The starting choice for everyone on your team.">
        <div className="oks-al-modes">
          <RadioGroupField
            label="Light or dark"
            disabled={!agency}
            value={form.mode}
            onChange={(mode) => change({ mode })}
            options={(
              [
                ["light", "Light"],
                ["dark", "Dark"],
                ["system", "Same as device"],
              ] as const
            ).map(([value, name]) => ({
              value,
              label: (
                <span className="oks-al-mode">
                  <span className={`oks-al-pic oks-al-pic-${value}`} aria-hidden="true">
                    <i />
                    <b />
                    <b />
                  </span>
                  <span>{name}</span>
                </span>
              ),
            }))}
          />
        </div>
      </SettingsCard>
      <SettingsCard title="Main colour" line="For buttons, links and the chosen menu item.">
        <div className="oks-al-swatches">
          <RadioGroupField
            label="Main colour"
            disabled={!agency}
            value={swatch?.hex ?? ""}
            onChange={(hex) => change({ color: String(hex) })}
            options={SWATCHES.map((s) => ({
              value: s.hex,
              label: (
                <span className={`oks-al-sw oks-al-sw-${s.key}`}>
                  <span className="oks-al-name">{s.name}</span>
                </span>
              ),
            }))}
          />
          <span className="oks-al-chosen">
            {swatch ? swatch.name : form.color ? "Your own" : ""}
          </span>
        </div>
        <SettingRow
          label="Or your own colour"
          htmlFor="al-color"
          changed={form.color !== saved.color}
          helpId="al-color-help"
          help="Like #0b57d0. Hard-to-read colours are adjusted for you."
        >
          <div className="oks-set-short oks-al-own">
            <span ref={own} className="oks-al-own-sq" aria-hidden="true" />
            <TextField
              id="al-color"
              aria-describedby="al-color-help"
              maxLength={7}
              placeholder="#0b57d0"
              disabled={!agency}
              value={form.color}
              onChange={(color) => change({ color: String(color).trim() })}
            />
          </div>
        </SettingRow>
      </SettingsCard>
      <SettingsCard title="Your logo" line="Shown at the top of the admin's side menu.">
        <div className="oks-set-icon">
          {form.logo ? (
            <img src={form.logo.url} alt="Your logo" width={44} height={44} />
          ) : (
            <span className="oks-set-icon-none" aria-hidden="true" />
          )}
          <span className="oks-set-icon-words">
            {form.logo ? (
              <>
                <b>{form.logo.name}</b> From Media
              </>
            ) : (
              "No logo yet. A PNG, JPEG, WebP or AVIF picture from Media."
            )}
          </span>
          <Button
            variant="bordered"
            isDisabled={!agency}
            aria-label={form.logo ? "Change the logo" : "Choose a logo"}
            onPress={() => setPicking(true)}
          >
            {form.logo ? "Change" : "Choose"}
          </Button>
          {form.logo && agency ? (
            <Button
              variant="ghost"
              aria-label="Remove the logo"
              onPress={() => change({ logo: null })}
            >
              Remove
            </Button>
          ) : null}
        </div>
      </SettingsCard>
      <SettingsCard
        title="Each person's own choice"
        line="People can change the look just for themselves."
      >
        <div className="oks-set-info oks-al-person">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9 10a3 3 0 1 0 6 0a3 3 0 1 0-6 0M6.2 18.4a6 6 0 0 1 11.6 0" />
          </svg>
          <div>
            <b>Your account › Appearance</b>
            <span>
              A person&apos;s own choice wins over the team&apos;s. &quot;Reset&quot; brings back
              the team&apos;s look.
            </span>
          </div>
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
        title="Choose a logo from the library"
        pickLabel="Use as logo"
        onPick={(item) => {
          setPicking(false);
          change({ logo: { id: item.id, name: item.fileName ?? "Logo", url: item.url } });
        }}
      />
    </form>
  );
}
