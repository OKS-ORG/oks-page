"use client";
// Settings › Advanced › Publish as plain files (settings-publish.html): the places the owner sends the exported site to, and a button to publish to each. The exported site is the
// folder `oks export` makes; this screen sends it (only what changed, in an order that never leaves a broken site).
import type { PublicPublishTarget, PublishLast } from "@oks-page/core";
import { Alert, Button, Checkbox, Chip, SelectField, TextAreaField, TextField } from "oks-ui";
import { useEffect, useState } from "react";
import { request } from "./admin-request";
import { SettingsFrame } from "./settings-links";
import { ListRow, MARKS, SettingsCard } from "./settings-rows";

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
    const answer = await request<PublishState>("/api/admin/publish");
    if (answer.ok && answer.body) setState(answer.body);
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
    const answer = await request<{ fingerprint?: string }>("/api/admin/publish", {
      json: body,
      fallback: "That did not work.",
    });
    if (!answer.ok) {
      setProblem(answer.message);
      return null;
    }
    return answer.body ?? {};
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
    const answer = await request(`/api/admin/publish?id=${encodeURIComponent(target.id)}`, {
      method: "DELETE",
    });
    setRemoving(null);
    if (!answer.ok)
      setProblem(answer.status === 0 ? answer.message : "The place could not be removed.");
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
  const MARK: Record<string, keyof typeof MARKS> = {
    folder: "folder",
    zip: "box",
    sftp: "server",
    github: "upload",
    netlify: "upload",
  };
  const status = state.running
    ? `Publishing to ${state.targets.find((t) => t.id === state.running!.targetId)?.label ?? "the place"}… ${state.running.steps} step${state.running.steps === 1 ? "" : "s"} done.`
    : note;
  const day = (at: number) => when(at).slice(0, 10);
  const done = state.targets.filter((t) => state.last[t.id]);
  return (
    <SettingsFrame current="publish">
      <div className="oks-set-form oks-publish">
        {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
        {state.exportReady ? (
          <Alert
            color="success"
            variant="soft"
            title="Your site files are ready."
            description="A publish that is cut off never leaves a broken site."
          />
        ) : (
          <Alert
            color="warning"
            variant="soft"
            title="Your site files are not made yet."
            description="Make them first (Technical details below says how), then come back."
          />
        )}
        <p className="oks-status-line" role="status">
          {status}
        </p>
        <SettingsCard
          title="Places to publish to"
          line="Where your site files go. Every file is written there, and old ones are removed."
        >
          {state.targets.length === 0 ? (
            <p className="oks-set-empty">
              There is no place to publish to yet. Choose Add a place to say where your site files
              go.
            </p>
          ) : (
            <div className="oks-set-list">
              <ul aria-label="Places to publish to">
                {state.targets.map((t) => (
                  <ListRow
                    key={t.id}
                    mark={MARKS[MARK[t.kind] ?? "folder"]}
                    name={t.label}
                    line={`${KIND[t.kind] ?? t.kind} · ${where(t, state.zipFolder)}`}
                    end={
                      <span className="oks-publish-actions">
                        <Chip
                          size="sm"
                          variant="soft"
                          color={
                            !state.last[t.id]
                              ? "default"
                              : state.last[t.id]!.ok
                                ? "success"
                                : "danger"
                          }
                        >
                          {state.last[t.id] ? `Last: ${day(state.last[t.id]!.at)}` : "Never"}
                        </Chip>
                        {removing === t.id ? (
                          <>
                            <span>Remove {t.label}?</span>
                            <Button size="sm" color="danger" onPress={() => void remove(t)}>
                              Yes, remove
                            </Button>
                            <Button size="sm" variant="bordered" onPress={() => setRemoving(null)}>
                              No
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              color="primary"
                              isDisabled={running || !state.exportReady}
                              onPress={() => void run(t)}
                            >
                              Publish now
                            </Button>
                            <Button
                              size="sm"
                              variant="bordered"
                              onPress={() => setEditing(draftOf(t))}
                            >
                              Change
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              color="danger"
                              onPress={() => setRemoving(t.id)}
                            >
                              Remove
                            </Button>
                          </>
                        )}
                      </span>
                    }
                  />
                ))}
              </ul>
            </div>
          )}
          <div>
            <Button variant="bordered" size="sm" onPress={() => setEditing(blank())}>
              + Add a place
            </Button>
          </div>
        </SettingsCard>
        {editing ? (
          <SettingsCard
            title={editing.id ? "Change this place" : "Add a place"}
            line="Passwords and keys are saved sealed and never shown again."
          >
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
                      The saved fingerprint is <code>{editing.hostKey}</code>. Check the server
                      again if it was changed on purpose.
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
          </SettingsCard>
        ) : null}
        <SettingsCard title="Last publish" line="What happened the last time, for each place.">
          {done.length === 0 ? (
            <p className="oks-set-empty">Nothing was published yet.</p>
          ) : (
            <div className="oks-set-list">
              <ul aria-label="Last publish">
                {done.map((t) => (
                  <ListRow
                    key={t.id}
                    mark={state.last[t.id]!.ok ? MARKS.ok : MARKS.warn}
                    tone={state.last[t.id]!.ok ? "success" : "danger"}
                    name={`${t.label}, ${when(state.last[t.id]!.at)}`}
                    line={state.last[t.id]!.message}
                  />
                ))}
              </ul>
            </div>
          )}
        </SettingsCard>
        <SettingsCard title="Coming later" line="Planned for a later release.">
          <div className="oks-set-later">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 6a8 3 0 1 0 16 0a8 3 0 1 0-16 0M4 6v6a8 3 0 0 0 16 0V6M4 12v6a8 3 0 0 0 16 0v-6" />
            </svg>
            <span className="oks-set-later-words">
              <b>A backup on every Publish</b>
              <span>The whole site saved first, and a copy kept in another place.</span>
            </span>
            <Chip size="sm" variant="soft">
              Later
            </Chip>
          </div>
        </SettingsCard>
        <SettingsCard title="Technical details" line="For the person who looks after the server.">
          <div className="oks-set-list">
            <ul aria-label="Technical details">
              <ListRow
                mark={MARKS.terminal}
                name="Make the site files by hand"
                line={
                  <>
                    Run <code>oks export</code> in the site&apos;s folder. The files are read from{" "}
                    <code>{state.exportFolder}</code>.
                  </>
                }
              />
            </ul>
          </div>
        </SettingsCard>
      </div>
    </SettingsFrame>
  );
}
