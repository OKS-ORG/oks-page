"use client";
// Settings > Licence keys, on the settings screens' cards: paste a key, see what each key allows, remove one. A key is
// checked on the site; nothing is sent.
import type { LicencePayload, LicenceState } from "@oks-page/core";
import { Alert, Button, TextAreaField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { SettingRow, SettingsCard } from "./settings-rows";

interface Row {
  licence: LicencePayload;
  state: LicenceState;
}

const failure = (body: unknown, fallback: string): string =>
  (body as { error?: { message?: string } } | null)?.error?.message ?? fallback;

const KIND: Record<LicencePayload["kind"], string> = {
  normal: "Normal",
  trial: "Trial",
  development: "Development",
};

const covers = (licence: LicencePayload): string =>
  licence.covers.includes("*") ? "everything" : licence.covers.join(", ");

const updates = (licence: LicencePayload): string =>
  licence.updatesUntil
    ? `updates until ${licence.updatesUntil}`
    : licence.maxMajor
      ? `lifetime for version ${licence.maxMajor}`
      : "no end date";

const about = (licence: LicencePayload): string =>
  `${KIND[licence.kind]} · covers ${covers(licence)} · ${licence.sites} ${licence.sites === 1 ? "site" : "sites"} · ${updates(licence)}`;

export function LicencesScreen({ initial, canCheck }: { initial: Row[]; canCheck: boolean }) {
  const [rows, setRows] = useState(initial);
  const [key, setKey] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  async function add(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setNote("Checking…");
    try {
      const response = await fetch("/api/admin/licences", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key }),
      });
      const body = (await response.json().catch(() => null)) as { key?: Row } | null;
      if (!response.ok) throw new Error(failure(body, "The key could not be added."));
      if (body?.key) setRows((current) => [...current, body.key!]);
      setKey("");
      setNote("The key is added.");
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    }
  }

  async function remove(id: string) {
    setProblem(null);
    setNote("Removing…");
    try {
      const response = await fetch(`/api/admin/licences?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(failure(body, "The key could not be removed."));
      setRows((current) => current.filter((row) => row.licence.id !== id));
      setNote("The key is removed.");
    } catch (error) {
      setNote("");
      setProblem((error as Error).message);
    }
  }

  return (
    <div className="oks-set-form">
      {canCheck ? null : (
        <Alert
          color="warning"
          title="Keys cannot be checked yet"
          description="This version has no signing key built in, so no key can be added."
        />
      )}
      <SettingsCard
        title="Keys on this site"
        line="A licence key unlocks updates for a paid plug-in or theme. It is checked on this site and nothing is sent to us. When a key ends, the plug-in or theme keeps working; only updates stop."
      >
        {rows.length === 0 ? (
          <div className="oks-set-actions">
            <p>No keys yet.</p>
          </div>
        ) : (
          rows.map(({ licence, state }) => (
            <SettingRow
              key={licence.id}
              read
              group={`Key ${licence.id}`}
              label={licence.holder ? `${licence.id} (${licence.holder})` : licence.id}
              help={about(licence)}
            >
              <p>{state.message}</p>
              <div>
                <Button
                  type="button"
                  variant="bordered"
                  color="danger"
                  onPress={() => void remove(licence.id)}
                  aria-label={`Remove key ${licence.id}`}
                >
                  Remove
                </Button>
              </div>
            </SettingRow>
          ))
        )}
      </SettingsCard>
      <form className="oks-set-draft" aria-label="Add a key" onSubmit={(e) => void add(e)}>
        <SettingsCard title="A new key">
          <SettingRow label="Add a licence key" htmlFor="licence-key">
            <TextAreaField
              id="licence-key"
              name="key"
              rows={4}
              spellCheck={false}
              value={key}
              onChange={setKey}
              placeholder="OKS1...."
            />
          </SettingRow>
          <div className="oks-set-actions">
            {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
            <Button color="primary" type="submit" isDisabled={key.trim() === ""}>
              Add key
            </Button>
            <p role="status">{note}</p>
          </div>
        </SettingsCard>
      </form>
    </div>
  );
}
