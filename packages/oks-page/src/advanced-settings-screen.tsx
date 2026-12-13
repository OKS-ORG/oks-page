"use client";
// Settings › Advanced (settings-advanced.html): Speed (clear the saved copies of pages when a change does not show; it
// acts at once) and More settings, the less common screens, each a page of its own.
import { Alert, Button } from "oks-ui";
import { useState } from "react";
import { request } from "./admin-request";
import { MORE } from "./settings-links";
import { ListRow, MARKS, SettingsCard } from "./settings-rows";
import { useWhen } from "./time-format";

const MARK: Record<string, keyof typeof MARKS> = {
  media: "image",
  seo: "search",
  redirects: "redirect",
  screens: "screen",
  maintenance: "pause",
  publish: "upload",
  licences: "key",
  branding: "brand",
};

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
    const answer = await request<{ at?: number; by?: string }>("/api/admin/settings/advanced", {
      json: { action: "clear-copies" },
      fallback: "The saved copies could not be cleared.",
    });
    const body = answer.body;
    if (!answer.ok || !body?.at) {
      setNote("");
      setProblem(answer.message || "The saved copies could not be cleared.");
      return;
    }
    setCleared({ at: body.at, by: body.by ?? "" });
    setNote("The saved copies are cleared. Each page is made fresh at its next visit.");
  }

  return (
    <div className="oks-set-form oks-advanced">
      {problem ? <Alert color="danger" title="Not cleared" description={problem} /> : null}
      <SettingsCard title="Speed" line="Help pages open fast.">
        <div className="oks-set-list">
          <ul aria-label="Speed">
            <ListRow
              mark={MARKS.clock}
              name="Saved copies of pages"
              line="They refresh by themselves. Clear them if a change does not show."
              end={
                <Button type="button" variant="bordered" size="sm" onPress={() => void clear()}>
                  Clear saved copies
                </Button>
              }
            />
          </ul>
        </div>
        <p className="oks-set-empty">
          {cleared
            ? `Last cleared by hand ${when(new Date(cleared.at).toISOString())}${cleared.by ? ` by ${cleared.by}` : ""}.`
            : "Not cleared by hand yet."}
        </p>
        <p className="oks-status-line" role="status">
          {note}
        </p>
      </SettingsCard>
      <SettingsCard title="More settings" line="Less common settings, each on its own page.">
        <div className="oks-set-list">
          <ul aria-label="More settings">
            {MORE.filter((s) => s.parent === "advanced").map((s) => (
              <ListRow
                key={s.key}
                mark={MARKS[MARK[s.key] ?? "arrow"]}
                name={<a href={s.href}>{s.label}</a>}
                line={s.line}
                end={<span className="oks-set-go">{MARKS.arrow}</span>}
              />
            ))}
          </ul>
        </div>
      </SettingsCard>
    </div>
  );
}
