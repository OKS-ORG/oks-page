"use client";
// Tools > Backups (spec 14, part 2): make a backup, download it, put the whole site back as it was at one, or delete one.
import type { BackupInfo } from "@oks-page/core";
import { ListTable, ScreenHead } from "@oks-page/admin";
import { Alert, Button } from "oks-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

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
  const response = await fetch("/api/admin/backups", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as {
    ok?: boolean;
    error?: { message?: string };
    safetyBackup?: string;
    rows?: number;
    files?: number;
  } | null;
  return {
    ok: response.ok && data?.ok === true,
    data,
    message: data?.error?.message ?? "That did not work.",
  };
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

  return (
    <>
      <ScreenHead
        title="Backups"
        subtitle="A backup is the whole site in one file: its pages, settings, users, plugins and themes, and every picture and file in the library. Each one is checked right after it is made, by reading it again and trying it in a copy."
        actions={
          <Button
            color="primary"
            isDisabled={busy}
            onPress={() => void run({ action: "make" }, () => "The backup was made and checked.")}
          >
            {busy && !asking ? "Working…" : "Make a backup now"}
          </Button>
        }
      />
      <Alert
        color="warning"
        title="Keep two things safe"
        description="A backup holds all of the site's data, including the people who have accounts, so keep a downloaded file private. It does not hold the site's secret key (OKS_SECRET in the .env file): keep a copy of that key somewhere safe too, or saved passwords such as the email password cannot be read after a restore on another server."
      />
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <p role="status">{note}</p>
      <section aria-labelledby="backup-daily">
        <h2 id="backup-daily">Every day</h2>
        <p>
          <label style={{ display: "flex", gap: ".5rem", alignItems: "flex-start" }}>
            <input
              type="checkbox"
              checked={dailyOn}
              disabled={busy}
              onChange={async (event) => {
                const next = event.target.checked;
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
            <span>Make a backup every day at 03:00 (the site&apos;s time)</span>
          </label>
        </p>
        <p>
          The last 14 daily backups are kept, and the newest of each of the last 6 months. Backups
          you make yourself, the safety copies made before a restore and the ones an agency asks for
          are kept apart: the newest 10 of each. If the disk is too full the backup is refused, the
          site tries again an hour later, and you are told by email, at most once a day.
        </p>
        {failure ? (
          <Alert
            color="danger"
            title="The last daily backup failed"
            description={`${when(failure.at)}: ${failure.reason}`}
          />
        ) : null}
      </section>

      <section aria-labelledby="backup-list" className="oks-bare">
        <h2 id="backup-list">Backups</h2>
        {backups.length === 0 ? (
          <section aria-label="No backup">
            <p>There is no backup yet.</p>
          </section>
        ) : (
          <ListTable
            label="Backups"
            rows={backups.map((b) => ({ ...b, id: b.name }))}
            getRowKey={(row) => row.id}
            selectable={false}
            columns={[
              { key: "createdAt", header: "Made on", render: (b) => when(b.createdAt) },
              { key: "kind", header: "Kind", render: (b) => KIND[b.kind] },
              { key: "size", header: "Size", render: (b) => size(b.size) },
              {
                key: "holds",
                header: "Holds",
                render: (b) =>
                  `${b.rows.toLocaleString("en")} records, ${b.files.toLocaleString("en")} files`,
              },
              {
                key: "check",
                header: "Check",
                render: (b) =>
                  b.checkedAt === null
                    ? "Not checked"
                    : b.compatible
                      ? "Checked: every file matches and it opens in a copy"
                      : "Checked, but made by another version of the software",
              },
              {
                key: "action",
                header: "Action",
                render: (b) => (
                  <span className="oks-row-actions">
                    <a href={`/api/admin/backups/${b.name}`} download>
                      Download {b.name}
                    </a>
                    {b.compatible ? (
                      <Button
                        size="sm"
                        variant="bordered"
                        isDisabled={busy}
                        onPress={() => {
                          setAsking(b.name);
                          setSure(false);
                        }}
                      >
                        {`Restore ${b.name}`}
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="bordered"
                      color="danger"
                      isDisabled={busy}
                      onPress={() =>
                        void run(
                          { action: "delete", name: b.name },
                          () => "The backup was deleted.",
                        )
                      }
                    >
                      {`Delete ${b.name}`}
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
      </section>

      {asking ? (
        <section aria-labelledby="restore-title">
          <h2 id="restore-title">Put the whole site back</h2>
          <p>
            This puts the site back as it was at{" "}
            <strong>{when(backups.find((b) => b.name === asking)?.createdAt ?? 0)}</strong>: its
            pages, settings, users, plugins and themes. What was changed since then is replaced.
            Before it starts, the site makes a safety backup of how it is now, so a restore can be
            undone by restoring that one. People who are still in the backup stay signed in. If you
            use plugins, restart the site afterwards so they start from the restored state.
          </p>
          <p>
            <label style={{ display: "flex", gap: ".5rem", alignItems: "flex-start" }}>
              <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
              <span>I understand this replaces the site as it is now.</span>
            </label>
          </p>
          <span className="oks-row-actions">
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
    </>
  );
}
