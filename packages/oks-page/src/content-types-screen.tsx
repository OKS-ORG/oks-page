"use client";
// Settings > Content types (its board, "Tools: Content types"): the kinds of content at the left, and the chosen one at
// the right with its name, address and fields. Pages and posts are built in and only shown. A field opens in a window;
// the bar at the foot saves the type. A type with entries cannot be deleted or change its address.
import type { ContentTypeInfo, FieldDef } from "@oks-page/core";
import { Alert, Button, Chip, Table, TextField } from "oks-ui";
import type { TableColumn } from "oks-ui";
import { useState, type FormEvent } from "react";
import { FieldWindow, NEW_FIELD } from "./content-field-window";
import {
  EMPTY_DRAFT,
  KIND_WORDS,
  countChanges,
  draftOf,
  freeKey,
  type Draft,
} from "./content-type-draft";
import { ChangesBar, useLeaveWarning } from "./settings-rows";

type Row = FieldDef & Record<string, unknown>;

/** Stands for "this type" while a new type has no key yet. (No key may look like it.) */
const SELF = "*";

const byLabel = (a: ContentTypeInfo, b: ContentTypeInfo) => a.label.localeCompare(b.label);
/** Pages and posts first, then your own by name: the board's order. */
const inOrder = (types: ContentTypeInfo[]) => [
  ...types.filter((t) => t.builtIn).sort(byLabel),
  ...types.filter((t) => !t.builtIn).sort(byLabel),
];

const tick = (on: boolean) => (
  <>
    <span aria-hidden="true" data-on={on}>
      {on ? "✓" : "–"}
    </span>
    <span className="oks-sr-only">{on ? "Yes" : "No"}</span>
  </>
);

export function ContentTypesScreen({ initial }: { initial: ContentTypeInfo[] }) {
  const [types, setTypes] = useState(() => inOrder(initial));
  const first = types.find((t) => !t.builtIn) ?? types[0]!;
  const [chosen, setChosen] = useState<string>(first.key);
  const [draft, setDraft] = useState<Draft>(() => draftOf(first));
  const [field, setField] = useState<FieldDef | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const type = types.find((t) => t.key === chosen);
  const saved = type ? draftOf(type) : null;
  const builtIn = type?.builtIn === true;
  const changes = builtIn ? 0 : countChanges(draft, saved);
  const unsaved = saved ? changes > 0 : draft.label !== "" || draft.fields.length > 0;
  useLeaveWarning(unsaved);
  const change = (next: Partial<Draft>) => {
    setNote("");
    setDraft((now) => ({ ...now, ...next }));
  };

  const open = (key: string) => {
    setProblem(null);
    if (key === chosen) return;
    if (unsaved) return setProblem("Save or discard your changes first.");
    const next = types.find((t) => t.key === key);
    setNote("");
    setChosen(key);
    setDraft(next ? draftOf(next) : EMPTY_DRAFT);
  };

  async function save(event?: FormEvent) {
    event?.preventDefault();
    setProblem(null);
    setNote("Saving…");
    setSaving(true);
    const key =
      draft.key ||
      freeKey(
        draft.label,
        types.map((t) => t.key),
        "type",
      );
    const response = await fetch("/api/admin/content-types", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        key,
        label: draft.label,
        urlPrefix: draft.urlPrefix,
        // A link to the type being made names it by the key it gets now.
        fields: draft.fields.map((f) => (f.target === SELF ? { ...f, target: key } : f)),
      }),
    });
    const body = (await response.json().catch(() => null)) as {
      type?: ContentTypeInfo;
      error?: { message?: string };
    } | null;
    setSaving(false);
    if (!response.ok || !body?.type) {
      setNote("");
      setProblem(body?.error?.message ?? "The content type could not be saved.");
      return;
    }
    const done = body.type;
    setTypes((all) => inOrder([...all.filter((t) => t.key !== done.key), done]));
    setChosen(done.key);
    setDraft(draftOf(done));
    setNote(`"${done.label}" is saved.`);
  }

  async function remove(key: string) {
    setProblem(null);
    const response = await fetch(`/api/admin/content-types?key=${encodeURIComponent(key)}`, {
      method: "DELETE",
    });
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    if (!response.ok) {
      setProblem(body?.error?.message ?? "The content type could not be deleted.");
      return;
    }
    const left = types.filter((t) => t.key !== key);
    const next = left.find((t) => !t.builtIn) ?? left[0]!;
    setTypes(left);
    setChosen(next.key);
    setDraft(draftOf(next));
    setNote("The content type is deleted.");
  }

  const columns: TableColumn<Row>[] = [
    {
      key: "label",
      header: "Field",
      render: (f) => (
        <Button
          variant="ghost"
          className="oks-type-field"
          aria-label={`Change field ${f.label}`}
          onPress={() => setField(f)}
        >
          <span>
            <strong>{f.label}</strong>
            {f.help ? <small>{f.help}</small> : null}
          </span>
        </Button>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (f) => (
        <Chip size="sm" variant="soft">
          {KIND_WORDS[f.type]}
        </Chip>
      ),
    },
    { key: "required", header: "Required", render: (f) => tick(f.required) },
    { key: "sortable", header: "Sort by it", render: (f) => tick(f.sortable) },
    { key: "filterable", header: "Filter by it", render: (f) => tick(f.filterable) },
  ];

  const taken = draft.fields.filter((f) => f.key !== field?.key).map((f) => f.key);

  return (
    <div className="oks-set-form">
      <div className="oks-types-top">
        <Button color="primary" onPress={() => open("")}>
          New content type
        </Button>
      </div>
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <div className="oks-types">
        <nav className="oks-types-card" aria-label="Content types">
          <ul>
            {types.map((t) => (
              <li key={t.key}>
                <Button
                  variant={t.key === chosen ? "soft" : "ghost"}
                  color="primary"
                  aria-current={t.key === chosen}
                  onPress={() => open(t.key)}
                >
                  <span>
                    <strong>{t.label}</strong>
                    <small>
                      {t.builtIn ? "Built in" : "Yours"} · {t.entryCount}
                    </small>
                  </span>
                </Button>
              </li>
            ))}
            {chosen === "" ? (
              <li>
                <Button variant="soft" color="primary" aria-current={true}>
                  <span>
                    <strong>{draft.label || "New content type"}</strong>
                    <small>Not saved yet</small>
                  </span>
                </Button>
              </li>
            ) : null}
          </ul>
        </nav>
        <section
          className="oks-types-card oks-types-chosen"
          aria-label={type ? type.label : "New content type"}
        >
          <div className="oks-types-basics">
            <TextField
              label="Name"
              maxLength={80}
              readOnly={builtIn}
              value={draft.label}
              onChange={(label) => change({ label })}
            />
            <TextField
              label="Address"
              placeholder="shop/"
              readOnly={builtIn || (type?.entryCount ?? 0) > 0}
              value={draft.urlPrefix}
              description={
                (type?.entryCount ?? 0) > 0 && !builtIn
                  ? `Its entries are at /${draft.urlPrefix}name-of-the-entry. The address cannot change while the type has entries.`
                  : `Its entries are at /${draft.urlPrefix}name-of-the-entry.`
              }
              onChange={(urlPrefix) => change({ urlPrefix })}
            />
          </div>
          {builtIn ? (
            <p className="oks-types-note">
              Pages and posts are built in: their name, address and fields cannot be changed.
            </p>
          ) : (
            <>
              <div className="oks-types-fields">
                <h2>Fields</h2>
                <Button variant="bordered" onPress={() => setField(NEW_FIELD)}>
                  Add a field
                </Button>
              </div>
              {draft.fields.length === 0 ? (
                <p className="oks-types-note">No fields yet.</p>
              ) : (
                <div className="oks-list oks-list-scroll">
                  <Table
                    aria-label="Fields"
                    removeWrapper
                    columns={columns}
                    rows={draft.fields as Row[]}
                    getRowKey={(f) => f.key}
                  />
                </div>
              )}
              <p className="oks-types-note">
                A field that sorts or filters gets a fast index by itself. Removing a field never
                deletes saved values without asking.
              </p>
              {type ? (
                <div className="oks-set-actions">
                  <Button
                    variant="bordered"
                    color="danger"
                    isDisabled={type.entryCount > 0}
                    onPress={() => void remove(type.key)}
                  >
                    Delete this type
                  </Button>
                  {type.entryCount > 0 ? (
                    <p>
                      A type with entries cannot be deleted. Move its entries to the trash and empty
                      it first.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>
      <ChangesBar
        changes={unsaved ? changes : 0}
        note={note}
        saving={saving}
        onSave={() => void save()}
        onDiscard={() => {
          const back = type ?? types.find((t) => !t.builtIn) ?? types[0]!;
          setProblem(null);
          setChosen(back.key);
          setDraft(draftOf(back));
        }}
      />
      {field ? (
        <FieldWindow
          field={field}
          taken={taken}
          targets={[
            ...types.map((t) => ({ key: t.key, label: t.label })),
            // The type being made can link to itself; it has no key yet, which saving fills in.
            ...(chosen === "" ? [{ key: SELF, label: "This type" }] : []),
          ]}
          onClose={() => setField(null)}
          onRemove={() => {
            change({ fields: draft.fields.filter((f) => f.key !== field.key) });
            setField(null);
          }}
          onDone={(done) => {
            change({
              fields:
                field.key === ""
                  ? [...draft.fields, done]
                  : draft.fields.map((f) => (f.key === field.key ? done : f)),
            });
            setField(null);
          }}
        />
      ) : null}
    </div>
  );
}
