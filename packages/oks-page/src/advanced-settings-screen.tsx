"use client";
// Settings > Advanced, the saved copies of pages: clear them when a change does not show. It acts at once, so it is not
// part of what the bar at the foot saves.
import { Alert, Button } from "oks-ui";
import { useState } from "react";
import { SettingRow, SettingsCard } from "./settings-rows";
import { useWhen } from "./time-format";

export function AdvancedSettingsScreen({
  lastCleared,
}: {
  lastCleared: { at: number; by: string } | null;
}) {
  const [cleared, setCleared] = useState(lastCleared);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const when = useWhen(null);
  async function clear() {
    setProblem(null);
    setNote("Clearing…");
    const response = await fetch("/api/admin/settings/advanced", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "clear-copies" }),
    });
    const body = (await response.json().catch(() => null)) as {
      at?: number;
      by?: string;
      error?: { message?: string };
    } | null;
    if (!response.ok || !body?.at) {
      setNote("");
      setProblem(body?.error?.message ?? "The saved copies could not be cleared.");
      return;
    }
    setCleared({ at: body.at, by: body.by ?? "" });
    setNote("The saved copies are cleared. Each page is made fresh at its next visit.");
  }

  return (
    <SettingsCard title="Speed">
      <SettingRow
        read
        label="Saved copies of pages"
        help="Your site keeps ready copies of pages so they open fast, and refreshes them by itself when something changes. Clear them if a change does not show."
      >
        {problem ? <Alert color="danger" title="Not cleared" description={problem} /> : null}
        <div>
          <Button type="button" variant="bordered" onPress={() => void clear()}>
            Clear saved copies
          </Button>
        </div>
        <p>
          {cleared
            ? `Last cleared by hand ${when(new Date(cleared.at).toISOString())}${cleared.by ? ` by ${cleared.by}` : ""}.`
            : "Not cleared by hand yet."}
        </p>
        <p role="status">{note}</p>
      </SettingRow>
    </SettingsCard>
  );
}
