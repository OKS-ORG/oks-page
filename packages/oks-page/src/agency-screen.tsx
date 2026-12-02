"use client";
// Tools > Agency dashboard (spec 11, section 6): connect client sites with the code each site made, see their state at a glance,
// check them all at once, and read a site's page and visit counts.
import type { AgencySiteView } from "@oks-page/core";
import { ListTable, ScreenHead } from "@oks-page/admin";
import { Alert, Button, TextAreaField, TextField } from "oks-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const when = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC";
const gb = (bytes: number | null) =>
  bytes === null ? "not known" : `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB free`;

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/admin/agency", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as {
    ok?: boolean;
    error?: { message?: string };
  } | null;
  return {
    ok: response.ok && data?.ok === true,
    data,
    message: data?.error?.message ?? "That did not work.",
  };
}

function State({ site }: { site: AgencySiteView }) {
  const last = site.last;
  if (!last) return <>Not checked yet</>;
  if (!last.ok) return <>Problem: {last.error}</>;
  const s = last.status!;
  const bad = s.checks.filter((c) => !c.ok);
  return (
    <>
      Reachable. Version {s.version || "unknown"}.{" "}
      {bad.length === 0
        ? "All checks are fine."
        : `Needs a look: ${bad.map((c) => c.label).join("; ")}.`}
    </>
  );
}

export function AgencyScreen({
  sites,
  active,
  limit,
}: {
  sites: AgencySiteView[];
  active: boolean;
  limit: number;
}) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(body: Record<string, unknown>, done?: string) {
    setProblem("");
    setNote("");
    setBusy(true);
    try {
      const r = await post(body);
      if (!r.ok) {
        setProblem(r.message);
        return null;
      }
      if (done) setNote(done);
      router.refresh();
      return r;
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <ScreenHead
        title="Agency dashboard"
        subtitle="The client sites you look after, with what each one reports: its version, whether email and two-factor are set up, the free disk space and its page and visit counts. A site can never be read beyond that."
        actions={
          sites.length > 0 ? (
            <Button
              color="primary"
              isDisabled={!active || busy}
              onPress={() => void run({ action: "check" }, "All sites were asked.")}
            >
              {busy ? "Checking…" : "Check all sites"}
            </Button>
          ) : undefined
        }
      />
      {active ? (
        <p>
          Your Agency key covers {limit} site{limit === 1 ? "" : "s"}; {sites.length} connected.
        </p>
      ) : (
        <Alert
          color="warning"
          title="The dashboard needs an Agency key"
          description="Without a valid Agency key you can see the last known state of the sites below and disconnect them. Add an Agency key under Tools > Licences to connect or check sites."
        />
      )}
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <p role="status">{note}</p>

      <section aria-labelledby="agency-sites" className="oks-bare">
        <h2 id="agency-sites">Sites</h2>
        {sites.length === 0 ? (
          <section aria-label="No site">
            <p>No site is connected yet.</p>
          </section>
        ) : (
          <ListTable
            label="Sites"
            rows={sites.map((x) => ({ ...x, id: x.id }))}
            getRowKey={(row) => row.id}
            selectable={false}
            columns={[
              {
                key: "name",
                header: "Site",
                render: (x) => (
                  <>
                    {x.name}
                    <br />
                    <small>{x.url}</small>
                  </>
                ),
              },
              { key: "state", header: "State", render: (x) => <State site={x} /> },
              {
                key: "updates",
                header: "Updates",
                render: (x) =>
                  x.last?.status
                    ? x.last.status.pendingUpdates === null
                      ? "Not known yet"
                      : `${x.last.status.pendingUpdates} waiting`
                    : "-",
              },
              {
                key: "backup",
                header: "Last backup",
                render: (x) =>
                  x.last?.status
                    ? x.last.status.lastBackupAt === null
                      ? "None yet"
                      : when(x.last.status.lastBackupAt)
                    : "-",
              },
              {
                key: "disk",
                header: "Disk",
                render: (x) => (x.last?.status ? gb(x.last.status.diskFreeBytes) : "-"),
              },
              {
                key: "checked",
                header: "Checked",
                render: (x) => (x.last ? when(x.last.at) : "-"),
              },
              {
                key: "action",
                header: "Action",
                render: (x) => (
                  <span className="oks-row-actions">
                    {active ? (
                      <a href={`/admin/tools/agency/report/${x.id}`}>Report for {x.name}</a>
                    ) : null}
                    {active ? (
                      <Button
                        size="sm"
                        variant="bordered"
                        isDisabled={busy}
                        onPress={() =>
                          void run(
                            { action: "backup", id: x.id },
                            `A backup of ${x.name} was made and checked.`,
                          )
                        }
                      >
                        {`Back up ${x.name} now`}
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="bordered"
                      color="danger"
                      isDisabled={busy}
                      onPress={() =>
                        void run({ action: "remove", id: x.id }, `${x.name} was disconnected.`)
                      }
                    >
                      {`Disconnect ${x.name}`}
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
      </section>

      <section aria-labelledby="agency-add">
        <h2 id="agency-add">Connect a site</h2>
        <form
          className="oks-menu-add"
          onSubmit={async (event) => {
            event.preventDefault();
            const r = await run({ action: "add", code, name }, "The site is connected.");
            if (r) {
              setCode("");
              setName("");
            }
          }}
        >
          <TextAreaField
            label="The connection code (from Tools > Connection on the client's site)"
            rows={3}
            value={code}
            onChange={setCode}
            disabled={!active}
            required
          />
          <TextField
            label="A name for it (optional)"
            value={name}
            onChange={setName}
            disabled={!active}
            maxLength={80}
          />
          <div>
            <Button type="submit" color="primary" isDisabled={!active || busy}>
              Connect the site
            </Button>
          </div>
        </form>
      </section>
    </>
  );
}
