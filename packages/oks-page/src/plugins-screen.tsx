"use client";
// Plugins as the approved board (plugins.html, plugins-add.html), with only what the code has (founder, 12 Dec 2026: no
// store parts, no stars, prices or categories, until a plugin store exists). Installed: search, All / On / Off, a row per
// plugin with its switch, and a panel with what it may do, its settings and Delete. Add new: the plugins that come with
// the product, a plugin file, or a package on npm. Before anything is installed the owner reads what the plugin asks
// for in plain words and approves all of it or only some (spec 04, sections 4 and 10).
import { Modal, ScreenHead } from "@oks-page/admin";
import {
  Alert,
  Button,
  Checkbox,
  Chip,
  EmptyState,
  SegmentedControl,
  SwitchField,
  Tab,
  Tabs,
  TextField,
} from "oks-ui";
import { useRef, useState, useSyncExternalStore } from "react";
import { request } from "./admin-request";
import { EditorIcon } from "./editor-icons";
import { navIcon } from "./nav-icons";
import type { PluginInfo, PluginPreview } from "./plugin-admin";
import { PluginSettingsForm } from "./plugin-settings-form";

/** What the server offers to add: the plugin's description and its file. */
type Offered = { plugin?: PluginPreview; file?: string; source?: string };
type Filter = "all" | "on" | "off";

const RISK: Record<string, { word: string; color: "success" | "warning" | "danger" }> = {
  low: { word: "Low risk", color: "success" },
  medium: { word: "Medium risk", color: "warning" },
  high: { word: "High risk", color: "danger" },
};

const BUNDLED = [
  {
    id: "forms",
    name: "Forms",
    line: "Contact forms for your pages. Replies arrive in your Inbox.",
  },
  {
    id: "business",
    name: "Business",
    line: "Your details, opening hours and a payment link, ready to show on any page.",
  },
];

/** "every 5 minutes", "every hour", "every 3 days". */
function every(minutes: number): string {
  const unit = (n: number, word: string) => (n === 1 ? `every ${word}` : `every ${n} ${word}s`);
  if (minutes % 1440 === 0) return unit(minutes / 1440, "day");
  if (minutes % 60 === 0) return unit(minutes / 60, "hour");
  return unit(minutes, "minute");
}

const when = (ms: number): string =>
  `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** A colour for a plugin's tile, the same every time for the same plugin. */
const toneOf = (id: string) => String([...id].reduce((n, c) => n + c.charCodeAt(0), 0) % 6);

const isLimited = (p: PluginInfo) =>
  p.status === "enabled" && p.permissions.some((x) => !x.approved);

const WIDE = "(min-width: 1280px)";
const onWideChange = (change: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};
const isWide = () => window.matchMedia(WIDE).matches;

function Tile({ id, name }: { id: string; name: string }) {
  return (
    <span className="oks-pl-tile" data-tone={toneOf(id)} aria-hidden="true">
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

export function PluginsScreen({
  initial,
  limitsNote,
  notices: firstNotices,
  product,
}: {
  initial: PluginInfo[];
  limitsNote: string | null;
  notices: string[];
  /** The product's name, for the plugins that come with it. */
  product: string;
}) {
  const [tab, setTab] = useState<"installed" | "add">("installed");
  const [plugins, setPlugins] = useState(initial);
  const [notices, setNotices] = useState<string[]>(firstNotices);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // undefined: nothing chosen yet (a wide screen shows the first plugin); null: the panel was closed.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const wide = useSyncExternalStore(onWideChange, isWide, () => false);
  const [adding, setAdding] = useState<{
    text: string;
    preview: PluginPreview;
    source: string;
  } | null>(null);
  const [addProblem, setAddProblem] = useState<string | null>(null);
  const [npmName, setNpmName] = useState("");
  const [npmVersion, setNpmVersion] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [approved, setApproved] = useState<string[]>([]);
  const [removing, setRemoving] = useState<PluginInfo | null>(null);
  const [editing, setEditing] = useState<PluginInfo | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const shownId = chosen === undefined ? (wide ? (plugins[0]?.id ?? null) : null) : chosen;
  const shown = plugins.find((p) => p.id === shownId) ?? null;

  async function refresh() {
    const body = (
      await request<{ plugins?: PluginInfo[]; notices?: string[] }>("/api/admin/plugins")
    ).body;
    if (body?.plugins) setPlugins(body.plugins);
    setNotices(body?.notices ?? []);
  }

  const offer = (body: Offered | null | undefined, message: string, ok: boolean) => {
    if (!ok || !body?.plugin || !body.file) {
      setAdding(null);
      setAddProblem(message);
      return;
    }
    setAddProblem(null);
    setApproved(body.plugin.permissions.map((p) => p.permission));
    setAdding({ text: body.file, preview: body.plugin, source: body.source ?? "file" });
  };

  async function choose(file: File | undefined) {
    setAddProblem(null);
    setNote("");
    if (!file) return;
    const text = await file.text();
    const answer = await request<{ plugin?: PluginPreview }>("/api/admin/plugins", {
      json: { action: "preview", file: text },
      fallback: "This file could not be read.",
    });
    offer({ ...answer.body, file: text, source: "file" }, answer.message, answer.ok);
  }

  async function lookUp() {
    setAddProblem(null);
    setLookingUp(true);
    const answer = await request<Offered>("/api/admin/plugins", {
      json: { action: "npm", name: npmName, version: npmVersion },
      fallback: "The package could not be looked up.",
    });
    setLookingUp(false);
    offer(answer.body, answer.message, answer.ok);
  }

  async function addBundled(name: string, title: string) {
    setAddProblem(null);
    const answer = await request<Offered>("/api/admin/plugins", {
      json: { action: "bundled", name },
      fallback: `${title} could not be read.`,
    });
    offer(answer.body, answer.message, answer.ok);
  }

  async function install() {
    if (!adding) return;
    setAddProblem(null);
    const answer = await request<{ running?: boolean }>("/api/admin/plugins", {
      json: { action: "install", file: adding.text, approved, source: adding.source },
      fallback: "The plugin could not be added.",
    });
    if (!answer.ok) {
      setAddProblem(answer.message);
      return;
    }
    setNote(
      answer.body?.running === false
        ? `${adding.preview.name} is added, but the plugin sandbox could not start on this computer, so it is not running.`
        : `${adding.preview.name} is added and switched on.`,
    );
    setChosen(adding.preview.id);
    setAdding(null);
    setTab("installed");
    await refresh();
  }

  async function toggle(p: PluginInfo, on: boolean) {
    setProblem(null);
    const answer = await request("/api/admin/plugins", {
      method: "PATCH",
      json: { id: p.id, enabled: on },
    });
    if (!answer.ok)
      setProblem(answer.status === 0 ? answer.message : "The plugin could not be changed.");
    else setNote(`${p.name} is ${on ? "on" : "off"}.`);
    await refresh();
  }

  async function remove(p: PluginInfo) {
    setProblem(null);
    const answer = await request(`/api/admin/plugins?id=${encodeURIComponent(p.id)}`, {
      method: "DELETE",
    });
    setRemoving(null);
    if (!answer.ok)
      setProblem(answer.status === 0 ? answer.message : "The plugin could not be deleted.");
    else {
      setNote(`${p.name} is deleted, with its data.`);
      setChosen(null);
    }
    await refresh();
  }

  const counts = {
    all: plugins.length,
    on: plugins.filter((p) => p.status === "enabled").length,
    off: plugins.filter((p) => p.status !== "enabled").length,
  };
  const query = search.trim().toLowerCase();
  const listed = plugins.filter(
    (p) =>
      (filter === "all" || (filter === "on") === (p.status === "enabled")) &&
      (!query || `${p.name} ${p.description} ${p.author}`.toLowerCase().includes(query)),
  );
  const attention = [
    ...notices,
    ...plugins
      .filter(isLimited)
      .map((p) => `${p.name} is missing a permission, so a part of it does not work.`),
  ];
  const preview = adding?.preview ?? null;

  const switchOf = (p: PluginInfo) => (
    <SwitchField
      label={<span className="oks-sr-only">{`${p.name} is switched on`}</span>}
      checked={p.status === "enabled"}
      onChange={(on) => void toggle(p, on)}
    />
  );

  return (
    <div className="oks-pl">
      <ScreenHead
        title="Plugins"
        subtitle="Add features to your website. Turn them on or off at any time; nothing on your site is lost."
      />
      <Tabs
        aria-label="Plugins"
        variant="underlined"
        color="primary"
        selectedKey={tab}
        onSelectionChange={(key) => setTab(String(key) === "add" ? "add" : "installed")}
        className="oks-themes-tabs"
      >
        <Tab
          key="installed"
          titleValue="Installed"
          title={
            <span className="oks-themes-tab">
              {navIcon("plugins")}
              Installed
              <span className="oks-pl-tab-count">{plugins.length}</span>
            </span>
          }
        />
        <Tab
          key="add"
          titleValue="Add new"
          title={
            <span className="oks-themes-tab">
              <EditorIcon name="plus" />
              Add new
            </span>
          }
        />
      </Tabs>

      {limitsNote ? <Alert color="warning" title="Limits" description={limitsNote} /> : null}
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <p className="oks-status-line" role="status">
        {note}
      </p>

      {tab === "installed" ? (
        <>
          {attention.length > 0 ? (
            <div
              className="oks-pl-attention"
              role="region"
              aria-label="Plugins that need your attention"
            >
              <EditorIcon name="warn" />
              <div>
                <strong>A plugin needs attention</strong>
                <ul>
                  {attention.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
          <div className="oks-pl-body" data-panel={shown ? "open" : undefined}>
            <section className="oks-pl-card" aria-label="Installed plugins">
              {plugins.length === 0 ? (
                <EmptyState
                  title="No plugins are installed."
                  description="Choose Add new to install the first one."
                />
              ) : (
                <>
                  <div className="oks-pl-tools">
                    <TextField
                      aria-label="Search plugins"
                      placeholder="Search plugins…"
                      startIcon={<EditorIcon name="search" />}
                      value={search}
                      onChange={setSearch}
                    />
                    <SegmentedControl
                      aria-label="Show"
                      className="oks-pl-filter"
                      options={(["all", "on", "off"] as const).map((key) => ({
                        value: key,
                        label: (
                          <span className="oks-pl-filter-word">
                            {key === "all" ? "All" : key === "on" ? "On" : "Off"}
                            <span className="oks-pl-tab-count">{counts[key]}</span>
                          </span>
                        ),
                      }))}
                      value={filter}
                      onChange={(value) => setFilter(value as Filter)}
                    />
                  </div>
                  {listed.length === 0 ? (
                    <p className="oks-pl-none">No plugin matches.</p>
                  ) : (
                    <ul className="oks-pl-list">
                      {listed.map((p) => (
                        <li
                          key={p.id}
                          className={`oks-pl-row${shown?.id === p.id ? " is-shown" : ""}${p.status === "enabled" ? "" : " is-off"}`}
                        >
                          <Tile id={p.id} name={p.name} />
                          <div className="oks-pl-text">
                            <span className="oks-pl-name-line">
                              <Button
                                variant="link"
                                className="oks-pl-name"
                                onPress={() => setChosen(p.id)}
                              >
                                {p.name}
                              </Button>
                              {isLimited(p) ? (
                                <Chip size="sm" variant="soft" color="warning">
                                  Limited
                                </Chip>
                              ) : null}
                              {p.status === "switched_off" ? (
                                <Chip size="sm" variant="soft" color="danger">
                                  Switched off after problems
                                </Chip>
                              ) : null}
                            </span>
                            <span className="oks-pl-line">{p.description}</span>
                            <span className="oks-pl-by">
                              {p.author ? `by ${p.author} · ` : ""}version {p.version}
                            </span>
                          </div>
                          <span className="oks-pl-row-end">
                            <Chip
                              size="sm"
                              variant="soft"
                              color={p.status === "enabled" ? "success" : "default"}
                              className="oks-pl-state"
                            >
                              {p.status === "enabled" ? "On" : "Off"}
                            </Chip>
                            {switchOf(p)}
                            <Button
                              isIconOnly
                              size="sm"
                              variant="ghost"
                              className="oks-pl-more"
                              aria-label={`Details of ${p.name}`}
                              aria-expanded={shown?.id === p.id}
                              onPress={() => setChosen(p.id)}
                            >
                              <EditorIcon name="dots" />
                            </Button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </section>

            {shown ? (
              <aside className="oks-pl-side" aria-labelledby="pl-side-name">
                <div className="oks-pl-side-head">
                  <Tile id={shown.id} name={shown.name} />
                  <div>
                    <h2 id="pl-side-name">{shown.name}</h2>
                    <span className="oks-pl-by">
                      {shown.author ? `by ${shown.author} · ` : ""}version {shown.version}
                    </span>
                  </div>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="bordered"
                    aria-label="Close"
                    onPress={() => setChosen(null)}
                  >
                    <EditorIcon name="close" />
                  </Button>
                </div>
                <div
                  className="oks-pl-status"
                  data-on={shown.status === "enabled" ? "" : undefined}
                >
                  <div>
                    <strong>{shown.status === "enabled" ? "On" : "Off"}</strong>
                    <span>
                      {shown.status === "enabled"
                        ? isLimited(shown)
                          ? "Working on your site, with some parts left off"
                          : "Working on your site"
                        : shown.status === "switched_off"
                          ? "Switched off after problems"
                          : "Not running. Nothing on your site is lost."}
                    </span>
                  </div>
                  {switchOf(shown)}
                </div>
                {shown.description ? <p className="oks-pl-side-text">{shown.description}</p> : null}
                {shown.hasSettings || shown.pages.length > 0 ? (
                  <div className="oks-pl-side-actions">
                    {shown.hasSettings ? (
                      <Button
                        color="primary"
                        startContent={<EditorIcon name="settings" />}
                        onPress={() => setEditing(shown)}
                      >
                        Settings
                      </Button>
                    ) : null}
                    {shown.pages.map((page) => (
                      <Button
                        key={page.id}
                        variant="bordered"
                        href={`/admin/tools/plugins/${shown.id}/${page.id}`}
                      >
                        {page.title}
                      </Button>
                    ))}
                  </div>
                ) : null}
                <div className="oks-pl-can">
                  <h3>What it can do</h3>
                  <ul>
                    {shown.permissions.map((x) => (
                      <li key={x.permission} data-yes={x.approved ? "" : undefined}>
                        <EditorIcon name={x.approved ? "ok" : "close"} />
                        <span>{x.approved ? x.words : `${x.words} (not approved)`}</span>
                      </li>
                    ))}
                    {shown.permissions.length === 0 ? (
                      <li data-yes="">
                        <EditorIcon name="ok" />
                        <span>It asks for nothing on your site.</span>
                      </li>
                    ) : null}
                    <li>
                      <EditorIcon name="close" />
                      <span>Cannot reach your files, your database or other plugins</span>
                    </li>
                  </ul>
                </div>
                {shown.jobs.length > 0 ? (
                  <div className="oks-pl-can">
                    <h3>Runs by itself</h3>
                    <ul>
                      {shown.jobs.map((j) => (
                        <li key={j.name}>
                          <EditorIcon name="undo" />
                          <span>
                            {`${j.name}, ${every(j.everyMinutes)}` +
                              (j.last
                                ? `; last ${when(j.last.at)}${j.last.ok ? " (worked)" : ` (did not work${j.last.error ? `: ${j.last.error}` : ""})`}`
                                : "; not run yet") +
                              (j.next ? `; next ${when(j.next)}` : "")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <dl className="oks-pl-facts">
                  <div>
                    <dt>Version</dt>
                    <dd>{shown.version}</dd>
                  </div>
                  <div>
                    <dt>Made by</dt>
                    <dd>{shown.author || "Not given"}</dd>
                  </div>
                  <div>
                    <dt>Permissions</dt>
                    <dd>
                      {shown.permissions.length === 0
                        ? "None asked"
                        : `${shown.permissions.filter((x) => x.approved).length} of ${shown.permissions.length} approved`}
                    </dd>
                  </div>
                </dl>
                <Button
                  variant="ghost"
                  color="danger"
                  startContent={<EditorIcon name="trash" />}
                  onPress={() => setRemoving(shown)}
                >
                  Delete plugin
                </Button>
              </aside>
            ) : null}
          </div>
        </>
      ) : (
        <div className="oks-pl-add">
          <div className="oks-pl-add-top">
            <form
              aria-label="Add a plugin from npm"
              className="oks-pl-npm"
              onSubmit={(event) => {
                event.preventDefault();
                void lookUp();
              }}
            >
              <TextField
                label="npm package name"
                placeholder="For example oks-plugin-shop"
                value={npmName}
                onChange={setNpmName}
              />
              <TextField
                label="Version (empty: the latest)"
                value={npmVersion}
                onChange={setNpmVersion}
              />
              <Button
                type="submit"
                variant="bordered"
                isDisabled={npmName.trim() === "" || lookingUp}
                startContent={<EditorIcon name="search" />}
              >
                Look up on npm
              </Button>
            </form>
            <div className="oks-pl-upload">
              <input
                ref={fileInput}
                type="file"
                aria-label="Plugin file"
                className="oks-sr-only"
                accept=".oksplugin,application/json"
                onChange={(event) => {
                  void choose(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <Button
                variant="bordered"
                startContent={<EditorIcon name="upload" />}
                onPress={() => fileInput.current?.click()}
              >
                Upload a plugin
              </Button>
            </div>
          </div>
          {addProblem && !adding ? (
            <Alert color="danger" title="Not done" description={addProblem} />
          ) : null}

          <h2 className="oks-pl-add-title">{`Comes with ${product}`}</h2>
          <div className="oks-pl-cards">
            {BUNDLED.map((b) => {
              const installed = plugins.some((p) => p.id === b.id);
              return (
                <article key={b.id} className="oks-pl-offer" aria-labelledby={`pl-offer-${b.id}`}>
                  <div className="oks-pl-offer-head">
                    <Tile id={b.id} name={b.name} />
                    <div>
                      <h3 id={`pl-offer-${b.id}`}>{b.name}</h3>
                      <span className="oks-pl-by">{`by ${product}`}</span>
                    </div>
                  </div>
                  <p>{b.line}</p>
                  <div className="oks-pl-offer-foot">
                    <Chip size="sm" variant="soft" color="success">
                      Free
                    </Chip>
                    {installed ? (
                      <span className="oks-pl-installed">
                        <EditorIcon name="ok" />
                        Installed
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="bordered"
                        aria-label={`Install ${b.name}`}
                        onPress={() => void addBundled(b.id, b.name)}
                      >
                        Install
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <p className="oks-pl-safe">
            <EditorIcon name="lock" />
            <span>
              <strong>You choose what a plugin may do.</strong> Before it is installed you see what
              it asks for in plain words, and you can leave any of it off. Plugins run in a sandbox:
              they cannot reach your files, your database or other plugins.
            </span>
          </p>
        </div>
      )}

      <Modal
        isOpen={adding !== null}
        onClose={() => setAdding(null)}
        title={preview ? `Add ${preview.name}` : "Add a plugin"}
        actions={
          adding && preview ? (
            <>
              {preview.permissions.length > 0 ? (
                <Button
                  size="sm"
                  variant="link"
                  className="oks-foot-start"
                  onPress={() => setApproved(preview.permissions.map((p) => p.permission))}
                >
                  Select all
                </Button>
              ) : null}
              <Button variant="bordered" onPress={() => setAdding(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="oks-plugin-approve"
                color="primary"
                isDisabled={preview.installed}
              >
                {preview.permissions.length === 0
                  ? "Install"
                  : `Approve ${approved.length} of ${preview.permissions.length} and install`}
              </Button>
            </>
          ) : null
        }
      >
        {adding && preview ? (
          <form
            id="oks-plugin-approve"
            aria-label="Add this plugin"
            className="oks-pl-approve"
            onSubmit={(event) => {
              event.preventDefault();
              void install();
            }}
          >
            {addProblem ? <Alert color="danger" title="Not done" description={addProblem} /> : null}
            <p className="oks-pl-side-text">
              Version {preview.version}, by {preview.author}. {preview.description}
              {adding.source === "file" ? "" : ` From ${adding.source.slice(4)}.`}
            </p>
            {preview.installed ? (
              <Alert
                color="warning"
                title="Already installed"
                description="This plugin is already installed. Delete it first to add this file."
              />
            ) : null}
            {preview.permissions.length === 0 ? (
              <p>It asks for no permissions.</p>
            ) : (
              <fieldset className="oks-pl-asks">
                <legend>
                  {`${preview.name} asks for ${preview.permissions.length} ${preview.permissions.length === 1 ? "permission" : "permissions"}. Approve all of them, or only the ones you are comfortable with.`}
                </legend>
                {preview.permissions.map((p) => (
                  <div key={p.permission} className="oks-pl-ask">
                    <Checkbox
                      label={p.words}
                      checked={approved.includes(p.permission)}
                      onChange={(on) =>
                        setApproved((all) =>
                          on ? [...all, p.permission] : all.filter((x) => x !== p.permission),
                        )
                      }
                    />
                    <code>{p.permission}</code>
                    <Chip size="sm" variant="soft" color={RISK[p.risk]?.color ?? "default"}>
                      {RISK[p.risk]?.word}
                    </Chip>
                  </div>
                ))}
              </fieldset>
            )}
            <p className="oks-pl-safe">
              <EditorIcon name="info" />
              <span>
                <strong>If you leave one off, the plugin still installs.</strong> The parts that
                need it will not work, and you will see a note on the Plugins page.
              </span>
            </p>
          </form>
        ) : null}
      </Modal>

      <Modal
        isOpen={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? `Settings of ${editing.name}` : "Settings"}
      >
        {editing ? (
          <div className="oks-pl-settings">
            <PluginSettingsForm
              key={editing.id}
              id={editing.id}
              name={editing.name}
              onClose={() => setEditing(null)}
            />
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={removing !== null}
        onClose={() => setRemoving(null)}
        role="alertdialog"
        title={removing ? `Delete ${removing.name}?` : "Delete this plugin?"}
        actions={
          <>
            <Button variant="bordered" onPress={() => setRemoving(null)}>
              Keep it
            </Button>
            <Button color="danger" onPress={() => removing && void remove(removing)}>
              Delete plugin
            </Button>
          </>
        }
      >
        <p>{`${removing?.name ?? "The plugin"} and its data are deleted. This cannot be undone.`}</p>
      </Modal>
    </div>
  );
}
