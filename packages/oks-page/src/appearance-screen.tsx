"use client";
// Your account › Appearance (account-appearance.html): light or dark and the main colour of the admin, for the signed-in
// person only. A choice shows at once and is saved as it is made; Reset goes back to the team look (Settings › Admin look).
import {
  accentAdjusted,
  appearanceCss,
  needsAppearanceCss,
  type Appearance,
  type AppearanceMode,
} from "@oks-page/core/appearance";
import { Alert, Button, RadioGroupField, TextField } from "oks-ui";
import { useEffect, useRef, useState } from "react";
import { request } from "./admin-request";
import { ListRow, MARKS, SettingRow, SettingsCard } from "./settings-rows";

export const MODES: { value: AppearanceMode; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Same as device" },
];

/** The six ready colours of the board, the same as Settings › Admin look; any other "#rrggbb" can be written. */
export const SWATCHES = [
  { key: "blue", name: "Blue", hex: "#0b57d0" },
  { key: "green", name: "Green", hex: "#0f6e56" },
  { key: "red", name: "Red", hex: "#c62828" },
  { key: "purple", name: "Purple", hex: "#7c3aed" },
  { key: "orange", name: "Orange", hex: "#b45309" },
  { key: "teal", name: "Teal", hex: "#0e7490" },
] as const;

/** The colours to pick from; the first is the look's own. */
export const ACCENTS: { value: string; label: string }[] = [
  { value: "", label: "The look's own colour" },
  { value: "#0b57d0", label: "Blue" },
  { value: "#0f6b5c", label: "Green" },
  { value: "#c8372d", label: "Red" },
  { value: "#7c3aed", label: "Violet" },
  { value: "#b45309", label: "Amber" },
  { value: "#0e7490", label: "Teal" },
];

const HEX = /^#[0-9a-fA-F]{6}$/;

export function AppearanceScreen({
  initial,
  siteDefault,
}: {
  initial: Appearance;
  siteDefault: Appearance;
}) {
  const [a, setA] = useState(initial);
  const [typed, setTyped] = useState(initial.accent);
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const saving = useRef(0);

  // The page itself shows the choice at once: the wrapper takes the look and mode, and the rules for the colours come with this screen.
  useEffect(() => {
    const root = document.querySelector(".oks-admin");
    if (!root) return;
    root.setAttribute("data-look", a.look);
    root.setAttribute("data-mode", a.mode);
    // oks-ui's parts follow <html>, so it takes the mode too; "system" is what the device says now.
    const dark =
      a.mode === "dark" ||
      (a.mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    if (needsAppearanceCss(a)) root.setAttribute("data-appearance", "custom");
    else root.removeAttribute("data-appearance");
  }, [a]);

  async function change(patch: Partial<Appearance>) {
    const next = { ...a, ...patch };
    setA(next);
    setProblem(null);
    setStatus(null);
    const ticket = ++saving.current;
    const answer = await request("/api/admin/appearance", {
      method: "PUT",
      json: patch,
      fallback: "It could not be saved. Try again.",
    });
    if (ticket !== saving.current) return;
    if (answer.ok) setStatus("Saved.");
    else setProblem(answer.message);
  }

  async function reset() {
    const ticket = ++saving.current;
    setProblem(null);
    const answer = await request("/api/admin/appearance", {
      method: "DELETE",
      fallback: "It could not be reset. Try again.",
    });
    if (ticket !== saving.current) return;
    if (!answer.ok) {
      setProblem(answer.message);
      return;
    }
    setA({ ...siteDefault, menuCollapsed: a.menuCollapsed });
    setTyped(siteDefault.accent);
    setStatus("Back to the team look.");
  }

  function typeColour(value: string) {
    setTyped(value);
    if (HEX.test(value)) void change({ accent: value.toLowerCase() });
  }

  const adjusted = accentAdjusted(a.look, a.accent);
  const swatch = SWATCHES.find((c) => c.hex === a.accent.toLowerCase());
  const teamMode = MODES.find((m) => m.value === siteDefault.mode)?.label ?? "Same as device";
  const teamColour =
    SWATCHES.find((c) => c.hex === siteDefault.accent.toLowerCase())?.name.toLowerCase() ??
    (siteDefault.accent ? siteDefault.accent : "the look's own colour");
  return (
    <div className="oks-appearance">
      {needsAppearanceCss(a) ? (
        <style dangerouslySetInnerHTML={{ __html: appearanceCss(a) }} />
      ) : null}
      <Alert
        color="primary"
        variant="soft"
        description={
          <>
            Only for you. Your team&apos;s starting look is in{" "}
            <a href="/admin/settings/admin-look">Settings › Admin look</a>.
          </>
        }
      />
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard title="Light or dark" line="How the admin looks for you.">
        <div className="oks-al-modes">
          <RadioGroupField
            label="Light or dark"
            value={a.mode}
            onChange={(mode) => void change({ mode: mode as AppearanceMode })}
            options={MODES.map((m) => ({
              value: m.value,
              label: (
                <span className="oks-al-mode">
                  <span className={`oks-al-pic oks-al-pic-${m.value}`} aria-hidden="true">
                    <i />
                    <b />
                    <b />
                  </span>
                  <span>{m.label}</span>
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
            value={swatch?.hex ?? ""}
            onChange={(hex) => {
              setTyped(String(hex));
              void change({ accent: String(hex) });
            }}
            options={SWATCHES.map((c) => ({
              value: c.hex,
              label: (
                <span className={`oks-al-sw oks-al-sw-${c.key}`}>
                  <span className="oks-al-name">{c.name}</span>
                </span>
              ),
            }))}
          />
          <span className="oks-al-chosen">{swatch ? swatch.name : a.accent ? "Your own" : ""}</span>
        </div>
        <SettingRow
          label="Or your own colour"
          htmlFor="accent-own"
          helpId="accent-help"
          help={
            typed !== "" && !HEX.test(typed)
              ? "Write it like #1a5fb4: a # and six letters or digits."
              : adjusted
                ? "Made a little darker or lighter so words stay readable."
                : "Hard-to-read colours are adjusted for you."
          }
        >
          <div className="oks-set-short oks-al-own">
            <span
              className="oks-al-own-sq"
              aria-hidden="true"
              style={HEX.test(typed) ? { background: typed } : undefined}
            />
            <TextField
              id="accent-own"
              aria-describedby="accent-help"
              maxLength={7}
              placeholder="#1a5fb4"
              spellCheck={false}
              value={typed}
              onChange={(value) => typeColour(String(value).trim())}
            />
          </div>
        </SettingRow>
      </SettingsCard>
      <SettingsCard title="Back to the team look" line="Drop your own choices.">
        <div className="oks-set-list">
          <ul aria-label="The team look">
            <ListRow
              mark={MARKS.history}
              name="Use the team look"
              line={`${teamMode}, ${teamColour}.`}
              end={
                <Button variant="bordered" size="sm" onPress={() => void reset()}>
                  Reset
                </Button>
              }
            />
          </ul>
        </div>
      </SettingsCard>
      <p role="status" className="oks-status-line">
        {status}
      </p>
    </div>
  );
}
