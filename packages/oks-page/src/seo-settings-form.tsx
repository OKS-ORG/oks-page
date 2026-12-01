"use client";
// Settings > Search engines, on the settings screens' cards: whether search engines are asked to stay away from the site.
// The bar at the foot saves.
import type { SeoSettings } from "@oks-page/core";
import { Alert, RadioGroupField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { ChangesBar, SettingRow, SettingsCard, useLeaveWarning } from "./settings-rows";

const failure = (body: unknown, fallback: string): string =>
  (body as { error?: { message?: string } } | null)?.error?.message ?? fallback;

export function SeoSettingsFormScreen({ initial }: { initial: SeoSettings }) {
  const [saved, setSaved] = useState(initial.discourageIndexing ? "closed" : "open");
  const [mode, setMode] = useState(saved);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const changes = mode === saved ? 0 : 1;
  useLeaveWarning(changes > 0);

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    try {
      const response = await fetch("/api/admin/settings/seo", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ discourageIndexing: mode === "closed" }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(failure(body, "It could not be saved."));
      setSaved(mode);
      setNote(
        mode === "closed"
          ? "Saved. Search engines are asked to stay away, and the sitemap is switched off."
          : "Saved. Search engines may index the site, and the sitemap is on.",
      );
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    }
    setSaving(false);
  }

  return (
    <form className="oks-set-form" onSubmit={(event) => void save(event)}>
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <SettingsCard title="Search engines">
        <SettingRow
          label="Who may find the site"
          changed={mode !== saved}
          help={
            <>
              Closed adds <code>Disallow: /</code> to robots.txt, switches the sitemap off and sends{" "}
              <code>noindex, nofollow</code> with every page. It is a request: well-behaved search
              engines follow it, but it does not hide the site. Use maintenance mode or a password
              to keep people out.
            </>
          }
        >
          <RadioGroupField
            label="Who may find the site"
            name="indexing"
            options={[
              {
                label:
                  "Open: search engines may index the site (robots.txt and the sitemap are on)",
                value: "open",
              },
              {
                label: "Closed: ask search engines to stay away (for a site that is not ready)",
                value: "closed",
              },
            ]}
            value={mode}
            onChange={(value) => {
              setNote("");
              setMode(String(value));
            }}
          />
        </SettingRow>
      </SettingsCard>
      <ChangesBar
        changes={changes}
        note={note}
        saving={saving}
        onDiscard={() => {
          setMode(saved);
          setProblem(null);
        }}
      />
    </form>
  );
}
