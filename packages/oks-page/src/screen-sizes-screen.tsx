"use client";
// Settings > Screen sizes, on the settings screens' cards: which of the seven screen sizes the site designs for, with the
// widths each one covers. The smallest (phone) is always on. The bar at the foot saves.
import { BREAKPOINTS, screenSizesOf } from "@oks-page/content-safety";
import { Alert, SwitchField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { ChangesBar, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";

export function ScreenSizesScreen({ initial }: { initial: string[] }) {
  const [saved, setSaved] = useState(initial);
  const [on, setOn] = useState(initial);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isOn = (sizes: string[], name: string) => name === "base" || sizes.includes(name);
  const changes = BREAKPOINTS.filter((b) => isOn(on, b.name) !== isOn(saved, b.name)).length;
  useLeaveWarning(changes > 0);
  const ranges = screenSizesOf(on);
  const labels = screenSizesOf(BREAKPOINTS.map((b) => b.name));

  const toggle = (name: string, value: boolean) => {
    setNote("");
    setOn((now) =>
      BREAKPOINTS.filter((b) => (b.name === name ? value : now.includes(b.name))).map(
        (b) => b.name,
      ),
    );
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    const response = await fetch("/api/admin/settings/screens", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sizes: on }),
    });
    const body = (await response.json().catch(() => null)) as {
      sizes?: string[];
      error?: { message?: string };
    } | null;
    setSaving(false);
    if (!response.ok || !body?.sizes) {
      setNote("");
      setProblem(body?.error?.message ?? "The screen sizes could not be saved.");
      return;
    }
    setSaved(body.sizes);
    setOn(body.sizes);
    setNote("Screen sizes saved. Your site shows the change now.");
  }

  return (
    <form className="oks-set-form" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard
        title="Sizes you design for"
        line="Each size you switch on covers the widths shown under its name, up to the next size that is on, so there is never a gap. A style you set for a size that is off is not shown; a page keeps it until the page is saved again, so switching the size back on brings it back."
      >
        {BREAKPOINTS.map((b) => {
          const range = ranges.find((r) => r.name === b.name);
          const id = `screen-${b.name}`;
          return (
            <SettingRow
              key={b.name}
              label={labels.find((r) => r.name === b.name)!.label}
              htmlFor={id}
              changed={isOn(on, b.name) !== isOn(saved, b.name)}
              helpId={`${id}-range`}
              help={`${
                range
                  ? range.to === null
                    ? `${range.from} px and wider`
                    : `${range.from} to ${range.to} px`
                  : "Off"
              }${b.name === "base" ? ". Always on." : ""}`}
            >
              <SwitchField
                id={id}
                aria-describedby={`${id}-range`}
                checked={isOn(on, b.name)}
                disabled={b.name === "base"}
                onChange={(value) => toggle(b.name, value)}
                showStateText
              />
            </SettingRow>
          );
        })}
      </SettingsCard>
      <ChangesBar
        changes={changes}
        note={note}
        saving={saving}
        onDiscard={() => {
          setOn(saved);
          setProblem(null);
        }}
      />
    </form>
  );
}
