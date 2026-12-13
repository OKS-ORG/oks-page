"use client";
// Settings › Backups, as the approved board (settings-backups.html): whether the site is safe with Make a backup now,
// when backups are made, every backup with Download, Restore and Delete (paged), and the two things to keep safe. Light
// backups and a copy kept away from the server come later (beta.10 scope).
import type { BackupInfo } from "@oks-page/core";
import { Accordion, AccordionItem, Alert, Button, Checkbox, Chip, SwitchField } from "oks-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { request } from "./admin-request";
import { ListRow, MARKS, PagedList, SettingsCard, SwitchRow } from "./settings-rows";

const when = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC";
const size = (bytes: number) =>
  bytes >= 1024 * 1024 * 1024
    ? `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
    : bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const KIND = {
  manual: "Made by a person",
  daily: "Daily",
  safety: "Safety copy before a restore",
  remote: "Asked for by the agency",
} as const;

async function post(body: Record<string, unknown>) {
  const answer = await request<{
    ok?: boolean;
    error?: { message?: string };
    safetyBackup?: string;
    rows?: number;
    files?: number;
  }>("/api/admin/backups", { json: body, fallback: "That did not work." });
  const data = answer.body;
  return { ok: answer.ok && data?.ok === true, data, message: answer.message };
}

export function BackupsScreen({
  backups,
  daily,
  failure,
}: {
  backups: BackupInfo[];
  daily: boolean;
  failure: { at: number; reason: string } | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [dailyOn, setDailyOn] = useState(daily);
  const newest = backups.reduce<BackupInfo | null>(
    (a, b) => (!a || b.createdAt > a.createdAt ? b : a),
    null,
  );

  async function run(
    body: Record<string, unknown>,
    done: (r: Awaited<ReturnType<typeof post>>) => string,
  ) {
    setBusy(true);
    setProblem("");
    setNote("");
    try {
      const r = await post(body);
      if (!r.ok) return setProblem(r.message);
      setNote(done(r));
      setAsking(null);
      setSure(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const make = (
    <Button
      color="primary"
      isDisabled={busy}
      onPress={() => void run({ action: "make" }, () => "The backup was made and checked.")}
    >
      {busy && !asking ? "Working…" : "Make a backup now"}
    </Button>
  );

  return (
    <div className="oks-set-form oks-backups">
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      {failure ? (
        <Alert
          color="danger"
          title="The last daily backup failed"
          description={`${when(failure.at)}: ${failure.reason}`}
          actions={make}
        />
      ) : newest ? (
        <Alert
          color="success"
          variant="soft"
          title="Your whole site is safe, by itself"
          description={`The last backup: ${when(newest.createdAt)}, ${size(newest.size)}. Each one is checked right after it is made.`}
          actions={make}
        />
      ) : (
        <Alert
          color="warning"
          variant="soft"
          title="There is no backup yet"
          description="Make the first one now. It holds the pages, settings, users, plugins, themes and every file."
          actions={make}
        />
      )}
      <p className="oks-status-line" role="status">
        {note}
      </p>
      <SettingsCard
        title="When backups are made"
        line="Nobody has to remember. Each one is checked right after it is made."
      >
        <SwitchRow
          label="Every day at 03:00"
          htmlFor="backup-daily"
          help="Site time. The last 14 days are kept, and the newest of each of the last 6 months."
        >
          <SwitchField
            id="backup-daily"
            checked={dailyOn}
            disabled={busy}
            showStateText
            onChange={async (next) => {
              setDailyOn(next);
              const r = await post({ action: "schedule", daily: next });
              if (!r.ok) {
                setDailyOn(!next);
                setProblem(r.message);
              } else {
                setNote(next ? "A backup will be made every day." : "The daily backup is off.");
              }
            }}
          />
        </SwitchRow>
        <div className="oks-set-list">
          <ul aria-label="Other backups">
            <ListRow
              mark={MARKS.ok}
              tone="success"
              name="Before a restore"
              line="A safety copy of the site as it is, so a restore can be undone."
              end={
                <Chip size="sm" variant="soft" color="success">
                  Always
                </Chip>
              }
            />
          </ul>
        </div>
        <p className="oks-set-empty">
          If the disk is too full the backup is refused, the site tries again an hour later, and you
          are told by email, at most once a day.
        </p>
      </SettingsCard>
      <SettingsCard title="Your backups" line="Pick one to put the whole site back as it was.">
        {backups.length === 0 ? (
          <p className="oks-set-empty">There is no backup yet.</p>
        ) : (
          <PagedList items={backups} label="Backups">
            {(shown) =>
              shown.map((b) => (
                <ListRow
                  key={b.name}
                  mark={MARKS.clock}
                  name={when(b.createdAt)}
                  line={`${KIND[b.kind]} · ${size(b.size)} · ${
                    b.checkedAt === null
                      ? "not checked"
                      : b.compatible
                        ? "checked"
                        : "made by another version"
                  }`}
                  end={
                    <span className="oks-backups-actions">
                      <a
                        className="oks-link-button"
                        href={`/api/admin/backups/${b.name}`}
                        download
                        aria-label={`Download ${b.name}`}
                      >
                        Download
                      </a>
                      {b.compatible ? (
                        <Button
                          size="sm"
                          variant="bordered"
                          isDisabled={busy}
                          aria-label={`Restore ${b.name}`}
                          onPress={() => {
                            setAsking(b.name);
                            setSure(false);
                          }}
                        >
                          Restore
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        color="danger"
                        isDisabled={busy}
                        aria-label={`Delete ${b.name}`}
                        onPress={() =>
                          void run(
                            { action: "delete", name: b.name },
                            () => "The backup was deleted.",
                          )
                        }
                      >
                        Delete
                      </Button>
                    </span>
                  }
                />
              ))
            }
          </PagedList>
        )}
        {asking ? (
          <section className="oks-backups-restore" aria-labelledby="restore-title">
            <h3 id="restore-title">Put the whole site back</h3>
            <p>
              This puts the site back as it was at{" "}
              <strong>{when(backups.find((b) => b.name === asking)?.createdAt ?? 0)}</strong>: its
              pages, settings, users, plugins and themes. What was changed since then is replaced.
              Before it starts, the site makes a safety backup of how it is now, so a restore can be
              undone by restoring that one. People who are still in the backup stay signed in. If
              you use plugins, restart the site afterwards so they start from the restored state.
            </p>
            <Checkbox
              label="I understand this replaces the site as it is now."
              checked={sure}
              onChange={setSure}
            />
            <span className="oks-backups-actions">
              <Button
                color="danger"
                isDisabled={!sure || busy}
                onPress={() =>
                  void run(
                    { action: "restore", name: asking, confirm: true },
                    (r) =>
                      `The site was put back. The site as it was before is kept as ${r.data?.safetyBackup ?? "a safety backup"}.`,
                  )
                }
              >
                {busy ? "Putting it back…" : "Put the site back"}
              </Button>
              <Button variant="bordered" isDisabled={busy} onPress={() => setAsking(null)}>
                Cancel
              </Button>
            </span>
          </section>
        ) : null}
      </SettingsCard>
      <SettingsCard title="Coming later" line="Planned for a later release.">
        <div className="oks-set-later">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3s-3.6 3-8 3s-8-1.3-8-3M4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
          </svg>
          <span className="oks-set-later-words">
            <b>Light backups</b>
            <span>Each picture kept once; a new backup adds only what changed.</span>
          </span>
          <Chip size="sm" variant="soft">
            Later
          </Chip>
        </div>
        <div className="oks-set-later">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 18a4.5 4.5 0 0 1 0-9a6 6 0 0 1 11.3 1.5A4 4 0 0 1 17.5 18zM12 11v6M9.5 13.5L12 11l2.5 2.5" />
          </svg>
          <span className="oks-set-later-words">
            <b>A copy away</b>
            <span>Backups kept on another service, safe if this server stops.</span>
          </span>
          <Chip size="sm" variant="soft">
            Later
          </Chip>
        </div>
      </SettingsCard>
      <SettingsCard title="Keep two things safe" line="A backup holds everyone's accounts.">
        <p className="oks-set-empty">
          Keep downloaded files private. Keep the site&apos;s secret key safe too: without it, saved
          passwords cannot be read after a restore on another server.
        </p>
        <Accordion className="oks-set-tech">
          <AccordionItem itemKey="key" title="Technical details">
            The key is the line <code>OKS_SECRET</code> in the site&apos;s <code>.env</code> file.
          </AccordionItem>
        </Accordion>
      </SettingsCard>
    </div>
  );
}
