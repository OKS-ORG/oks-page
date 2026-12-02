"use client";
// Tools > Publish: the places the owner sends the exported site to, and a button to publish to each. The exported site is the
// folder `oks export` makes; this screen sends it (only what changed, in an order that never leaves a broken site).
import type { PublicPublishTarget, PublishLast } from "@oks-page/core";
import { ListTable, ScreenHead } from "@oks-page/admin";
import {
  Accordion,
  AccordionItem,
  Alert,
  Button,
  Checkbox,
  SelectField,
  TextAreaField,
  TextField,
} from "oks-ui";
import { useEffect, useState } from "react";

export interface PublishState {
  targets: PublicPublishTarget[];
  last: Record<string, PublishLast>;
  running: { targetId: string; startedAt: number; steps: number } | null;
  exportReady: boolean;
  exportFolder: string;
  zipFolder: string;
}

interface Draft {
  id: string | null;
  kind: string;
  label: string;
  path: string;
  host: string;
  port: string;
  username: string;
  auth: "password" | "key";
  hostKey: string;
  /** What was typed; a secret that was not touched is left out of the request, so the saved one stays. */
  password: string;
  privateKey: string;
  passphrase: string;
  /** GitHub Pages: the branch the site is committed to, and the token. */
  branch: string;
  token: string;
  /** The saved secrets of the place being changed. */
  has: { password: boolean; privateKey: boolean; passphrase: boolean; token: boolean };
  /** The fingerprint the server showed, waiting for the owner to confirm it. */
  seen: string;
  confirmed: boolean;
}

const KIND: Record<string, string> = {
  folder: "A folder",
  zip: "A zip file",
  sftp: "An SFTP server",
  github: "GitHub Pages",
  netlify: "Netlify",
};

const when = (at: number) => new Date(at).toISOString().replace("T", " ").slice(0, 16) + " UTC";

const blank = (): Draft => ({
  id: null,
  kind: "folder",
  label: "",
  path: "",
  host: "",
  port: "22",
  username: "",
  auth: "password",
  hostKey: "",
  password: "",
  privateKey: "",
  passphrase: "",
  branch: "gh-pages",
  token: "",
  has: { password: false, privateKey: false, passphrase: false, token: false },
  seen: "",
  confirmed: false,
});

const draftOf = (t: PublicPublishTarget): Draft => ({
  ...blank(),
  id: t.id,
  kind: t.kind,
  label: t.label,
  path: t.path,
  has: t.has,
  ...(t.github ? { branch: t.github.branch } : {}),
  ...(t.sftp
    ? {
        host: t.sftp.host,
        port: String(t.sftp.port),
        username: t.sftp.username,
        auth: t.sftp.auth,
        hostKey: t.sftp.hostKey,
      }
    : {}),
});

const where = (t: PublicPublishTarget, zipFolder: string): string =>
  t.kind === "zip"
    ? `${zipFolder}/${t.path}`
    : t.kind === "sftp" && t.sftp
      ? `${t.sftp.username}@${t.sftp.host}:${t.sftp.port} ${t.path}`
      : t.kind === "github" && t.github
        ? `${t.path} (branch ${t.github.branch})`
        : t.kind === "netlify"
          ? `${t.path} on Netlify`
          : t.path;

export function PublishScreen({ initial }: { initial: PublishState }) {
  const [state, setState] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  async function refresh() {
    const response = await fetch("/api/admin/publish");
    if (response.ok) setState((await response.json()) as PublishState);
  }

  // While a publish runs the screen asks how it is going.
  const running = state.running !== null;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void refresh(), 1500);
    return () => clearInterval(timer);
  }, [running]);

  async function post(body: Record<string, unknown>) {
    setProblem(null);
    const response = await fetch("/api/admin/publish", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const answer = (await response.json().catch(() => null)) as {
      error?: { message?: string };
      fingerprint?: string;
    } | null;
    if (!response.ok) {
      setProblem(answer?.error?.message ?? "That did not work.");
      return null;
    }
    return answer ?? {};
  }

  async function save() {
    if (!editing) return;
    const sftp = editing.kind === "sftp";
    const answer = await post({
      action: "save",
      ...(editing.id ? { id: editing.id } : {}),
      kind: editing.kind,
      label: editing.label,
      path: editing.path,
      ...(sftp
        ? {
            host: editing.host,
            port: editing.port,
            username: editing.username,
            auth: editing.auth,
            hostKey: editing.confirmed ? editing.seen : editing.hostKey,
            // A secret left empty keeps the saved one; only what was typed is sent.
            ...(editing.password ? { password: editing.password } : {}),
            ...(editing.privateKey ? { privateKey: editing.privateKey } : {}),
            ...(editing.passphrase ? { passphrase: editing.passphrase } : {}),
          }
        : {}),
      ...(editing.kind === "github"
        ? { branch: editing.branch, ...(editing.token ? { token: editing.token } : {}) }
        : {}),
      ...(editing.kind === "netlify" && editing.token ? { token: editing.token } : {}),
    });
    if (answer) {
      setNote(`${editing.label} is saved.`);
      setEditing(null);
      await refresh();
    }
  }

  async function check() {
    if (!editing) return;
    setNote("Checking the server…");
    const answer = await post({ action: "probe", host: editing.host, port: editing.port });
    setNote("");
    if (answer?.fingerprint) setEditing({ ...editing, seen: answer.fingerprint, confirmed: false });
  }

  async function run(target: PublicPublishTarget) {
    setNote("");
    if (await post({ action: "run", id: target.id })) {
      setNote(`Publishing to ${target.label}…`);
      await refresh();
    }
  }

  async function remove(target: PublicPublishTarget) {
    setProblem(null);
    const response = await fetch(`/api/admin/publish?id=${encodeURIComponent(target.id)}`, {
      method: "DELETE",
    });
    setRemoving(null);
    if (!response.ok) setProblem("The place could not be removed.");
    else setNote(`${target.label} is removed.`);
    await refresh();
  }

  const kindName = (k: string) =>
    k === "zip"
      ? "File name"
      : k === "sftp"
        ? "Folder on the server"
        : k === "github"
          ? "Repository (owner/name)"
          : k === "netlify"
            ? "Site (name or id)"
            : "Folder (the whole path)";
  const secretHint = (saved: boolean, fresh: string) =>
    saved ? "One is saved. It is never shown again." : fresh;
  const keep = (saved: boolean) => (saved ? "Leave empty to keep the saved one" : "");
  const rows = state.targets.map((t) => ({
    id: t.id,
    target: t,
    label: t.label,
    kind: KIND[t.kind] ?? t.kind,
    where: where(t, state.zipFolder),
    last: state.last[t.id]
      ? `${when(state.last[t.id]!.at)}: ${state.last[t.id]!.message}`
      : "Never",
  }));

  return (
    <>
      <ScreenHead
        title="Publish"
        subtitle="Send your site as plain files to a folder, a zip file, a server, GitHub Pages or Netlify. Only the files that changed are sent, and a publish that is cut off never leaves a broken site."
        actions={
          <Button color="primary" onPress={() => setEditing(blank())}>
            Add a place
          </Button>
        }
      />
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <section aria-labelledby="publish-ready">
        <h2 id="publish-ready">Your site files</h2>
        <p>
          {state.exportReady
            ? "Your site files are ready."
            : "Your site files are not made yet. Make them first (the technical details say how), then come back."}
        </p>
        <Accordion selectionMode="single">
          <AccordionItem itemKey="technical" title="Technical details">
            <p>
              A static site is a folder of plain files. Make it with <code>oks export</code>. The
              exported site is read from <code>{state.exportFolder}</code>.
            </p>
          </AccordionItem>
        </Accordion>
        <p role="status" className="oks-menu-note">
          {state.running
            ? `Publishing to ${state.targets.find((t) => t.id === state.running!.targetId)?.label ?? "the place"}… ${state.running.steps} step${state.running.steps === 1 ? "" : "s"} done.`
            : note}
        </p>
      </section>
      <section aria-labelledby="publish-places" className="oks-bare">
        <h2 id="publish-places" className="oks-sr-only">
          Places
        </h2>
        {state.targets.length === 0 ? (
          <section aria-label="No place yet">
            <p>There is no place to publish to yet.</p>
          </section>
        ) : (
          <ListTable
            label="Places to publish to"
            rows={rows}
            getRowKey={(row) => row.id}
            selectable={false}
            columns={[
              { key: "label", header: "Place", sortable: true },
              { key: "kind", header: "Kind" },
              { key: "where", header: "Where", render: (row) => <code>{row.where}</code> },
              { key: "last", header: "Last publish" },
              {
                key: "actions",
                header: "Actions",
                render: (row) => (
                  <span className="oks-row-actions">
                    <Button
                      size="sm"
                      color="primary"
                      isDisabled={running || !state.exportReady}
                      onPress={() => void run(row.target)}
                    >
                      Publish now
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onPress={() => setEditing(draftOf(row.target))}
                    >
                      Edit
                    </Button>
                    {removing === row.id ? (
                      <>
                        <span>Remove {row.label}?</span>
                        <Button size="sm" color="danger" onPress={() => void remove(row.target)}>
                          Yes, remove
                        </Button>
                        <Button size="sm" onPress={() => setRemoving(null)}>
                          No
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="bordered"
                        color="danger"
                        onPress={() => setRemoving(row.id)}
                      >
                        Remove
                      </Button>
                    )}
                  </span>
                ),
              },
            ]}
          />
        )}
      </section>
      {editing ? (
        <section aria-labelledby="publish-edit">
          <h2 id="publish-edit">{editing.id ? "Change this place" : "Add a place"}</h2>
          <form
            className="oks-menu-add"
            aria-label={editing.id ? "Change this place" : "Add a place"}
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <TextField
              label="Name"
              value={editing.label}
              onChange={(next) => setEditing({ ...editing, label: next })}
            />
            <SelectField
              native
              placeholderOption={null}
              label="Kind"
              value={editing.kind}
              onChange={(next) => setEditing({ ...editing, kind: String(next) })}
              options={[
                { value: "folder", label: "A folder on this computer" },
                { value: "zip", label: "A zip file" },
                { value: "sftp", label: "An SFTP server" },
                { value: "github", label: "GitHub Pages" },
                { value: "netlify", label: "Netlify" },
              ]}
            />
            {editing.kind === "sftp" ? (
              <>
                <TextField
                  label="Server address"
                  placeholder="sftp.example.com"
                  value={editing.host}
                  onChange={(next) =>
                    setEditing({ ...editing, host: next, seen: "", confirmed: false })
                  }
                />
                <TextField
                  label="Port"
                  inputMode="numeric"
                  value={editing.port}
                  onChange={(next) =>
                    setEditing({ ...editing, port: next, seen: "", confirmed: false })
                  }
                />
                <div>
                  <Button
                    variant="bordered"
                    isDisabled={editing.host.trim() === ""}
                    onPress={() => void check()}
                  >
                    Check the server
                  </Button>
                </div>
                {editing.seen ? (
                  <Checkbox
                    label={`The server shows the fingerprint ${editing.seen}. This is my server: trust it.`}
                    checked={editing.confirmed}
                    onChange={(on) => setEditing({ ...editing, confirmed: on })}
                  />
                ) : editing.hostKey ? (
                  <small>
                    The saved fingerprint is <code>{editing.hostKey}</code>. Check the server again
                    if it was changed on purpose.
                  </small>
                ) : (
                  <small>
                    Check the server first. Its fingerprint is shown here, and you confirm it is
                    yours, so a different machine at the same address is never trusted.
                  </small>
                )}
                <TextField
                  label="User name"
                  autoComplete="off"
                  value={editing.username}
                  onChange={(next) => setEditing({ ...editing, username: next })}
                />
                <SelectField
                  native
                  placeholderOption={null}
                  label="Sign in with"
                  value={editing.auth}
                  onChange={(next) =>
                    setEditing({ ...editing, auth: String(next) as "password" | "key" })
                  }
                  options={[
                    { value: "password", label: "A password" },
                    { value: "key", label: "A private key" },
                  ]}
                />
                {editing.auth === "password" ? (
                  <TextField
                    type="password"
                    label="Password"
                    autoComplete="new-password"
                    placeholder={keep(editing.has.password)}
                    description={secretHint(
                      editing.has.password,
                      "It is saved sealed, and never shown again.",
                    )}
                    value={editing.password}
                    onChange={(next) => setEditing({ ...editing, password: next })}
                  />
                ) : (
                  <>
                    <TextAreaField
                      label="Private key"
                      rows={4}
                      placeholder={
                        editing.has.privateKey
                          ? "Leave empty to keep the saved one"
                          : "-----BEGIN OPENSSH PRIVATE KEY-----"
                      }
                      value={editing.privateKey}
                      onChange={(next) => setEditing({ ...editing, privateKey: next })}
                    />
                    <TextField
                      type="password"
                      label="Passphrase of the key (if it has one)"
                      autoComplete="new-password"
                      placeholder={keep(editing.has.passphrase)}
                      value={editing.passphrase}
                      onChange={(next) => setEditing({ ...editing, passphrase: next })}
                    />
                  </>
                )}
              </>
            ) : null}
            {editing.kind === "github" || editing.kind === "netlify" ? (
              <>
                {editing.kind === "github" ? (
                  <TextField
                    label="Branch"
                    description="The site is committed to this branch, which GitHub Pages serves (Settings, Pages in the repository)."
                    value={editing.branch}
                    onChange={(next) => setEditing({ ...editing, branch: next })}
                  />
                ) : null}
                <TextField
                  type="password"
                  label="Token"
                  autoComplete="new-password"
                  placeholder={keep(editing.has.token)}
                  description={secretHint(
                    editing.has.token,
                    editing.kind === "netlify"
                      ? "A personal access token from your Netlify account. It is saved sealed, and never shown again."
                      : "A fine-grained token that may write the contents of this repository. It is saved sealed, and never shown again.",
                  )}
                  value={editing.token}
                  onChange={(next) => setEditing({ ...editing, token: next })}
                />
              </>
            ) : null}
            <TextField
              label={kindName(editing.kind)}
              placeholder={
                editing.kind === "zip"
                  ? "site.zip"
                  : editing.kind === "sftp"
                    ? "/var/www/site or public_html"
                    : editing.kind === "github"
                      ? "ada/my-site"
                      : editing.kind === "netlify"
                        ? "my-site.netlify.app"
                        : "/var/www/site"
              }
              description={
                editing.kind === "zip"
                  ? `The zip file is written in ${state.zipFolder}.`
                  : editing.kind === "github"
                    ? "The site becomes one commit on the branch; visitors see the old site or the new one, never a mixture."
                    : editing.kind === "netlify"
                      ? "The site is deployed in one step; visitors see the old site or the new one, never a mixture."
                      : "Every file of the site is written here, and files that are no longer in the site are removed from it."
              }
              value={editing.path}
              onChange={(next) => setEditing({ ...editing, path: next })}
            />
            <div className="oks-row-actions">
              <Button type="submit" color="primary">
                Save this place
              </Button>
              <Button variant="bordered" onPress={() => setEditing(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </section>
      ) : null}
    </>
  );
}
