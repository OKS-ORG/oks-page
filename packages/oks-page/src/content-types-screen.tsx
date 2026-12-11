"use client";
// Settings > Content types (settings-content-types.html, approved 10 Dec 2026): a card with every kind of content (pages
// and posts built in, the site's own with Edit), then a card for the one being changed: its name, address and fields, each
// field opened in a window by its pencil. The bar at the foot saves the type. A type with entries cannot be deleted or
// change its address.
import type { ContentTypeInfo, FieldDef } from "@oks-page/core";
import { Alert, Button, Chip, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { FieldWindow, NEW_FIELD } from "./content-field-window";
import {
  EMPTY_DRAFT,
  KIND_WORDS,
  countChanges,
  draftOf,
  freeKey,
  singularOf,
  type Draft,
} from "./content-type-draft";
import { ChangesBar, useLeaveWarning } from "./settings-rows";

/** The built-in types by the names of their menu lines (content types board). */
const BUILT_IN_NAMES: Record<string, string> = { page: "Pages", post: "Posts" };
const PAGE_MARK =
  "M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z";
const POST_MARK = "M4 20h4L18.5 9.5a2.83 2.83 0 0 0-4-4L4 16v4M13.5 6.5l4 4";
const OWN_MARK =
  "M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM7 3h10M8 11h8M8 15h5";
const PLUS = "M12 5v14M5 12h14";
const PEN = "M4 20h4L18.5 9.5a2.83 2.83 0 0 0-4-4L4 16v4M13.5 6.5l4 4";

const TypeIcon = ({ d }: { d: string }) => (
  <svg
    className="oks-types-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d={d} />
  </svg>
);

/** Stands for "this type" while a new type has no key yet. (No key may look like it.) */
const SELF = "*";

const byLabel = (a: ContentTypeInfo, b: ContentTypeInfo) => a.label.localeCompare(b.label);
/** Pages and posts first, then your own by name: the board's order. */
const inOrder = (types: ContentTypeInfo[]) => [
  ...types.filter((t) => t.builtIn).sort(byLabel),
  ...types.filter((t) => !t.builtIn).sort(byLabel),
];

export function ContentTypesScreen({
  initial,
  host,
}: {
  initial: ContentTypeInfo[];
  /** The site's address without https (rosasbakery.com), shown before a type's address. */
  host: string;
}) {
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
    const answer = await request<{ type?: ContentTypeInfo }>("/api/admin/content-types", {
      method: "PUT",
      json: {
        key,
        label: draft.label,
        urlPrefix: draft.urlPrefix,
        // A link to the type being made names it by the key it gets now.
        fields: draft.fields.map((f) => (f.target === SELF ? { ...f, target: key } : f)),
      },
      fallback: "The content type could not be saved.",
    });
    setSaving(false);
    const done = answer.body?.type;
    if (!answer.ok || !done) {
      setNote("");
      setProblem(answer.message);
      return;
    }
    setTypes((all) => inOrder([...all.filter((t) => t.key !== done.key), done]));
    setChosen(done.key);
    setDraft(draftOf(done));
    setNote(`"${done.label}" is saved.`);
  }

  async function remove(key: string) {
    setProblem(null);
    const answer = await request(`/api/admin/content-types?key=${encodeURIComponent(key)}`, {
      method: "DELETE",
      fallback: "The content type could not be deleted.",
    });
    if (!answer.ok) {
      setProblem(answer.message);
      return;
    }
    const left = types.filter((t) => t.key !== key);
    const next = left.find((t) => !t.builtIn) ?? left[0]!;
    setTypes(left);
    setChosen(next.key);
    setDraft(draftOf(next));
    setNote("The content type is deleted.");
  }

  const taken = draft.fields.filter((f) => f.key !== field?.key).map((f) => f.key);
  /** What a field row says under its name: its kind, and whether it is required, sorts or filters. */
  const fieldLine = (f: FieldDef) =>
    [
      KIND_WORDS[f.type],
      f.required ? "required" : "",
      f.sortable ? "sorts the list" : "",
      f.filterable ? "filters the list" : "",
    ]
      .filter(Boolean)
      .join(" · ");
  const editing = chosen === "" || (type !== undefined && !builtIn);
  const one = singularOf(draft.label || "entry");

  return (
    <div className="oks-set-form oks-types">
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <section className="oks-types-card" aria-labelledby="types-all">
        <div className="oks-types-intro">
          <h2 id="types-all">Your content types</h2>
          <p>Kinds of content your site has. Pages and posts are built in.</p>
        </div>
        <div className="oks-types-side">
          <ul className="oks-types-rows" aria-label="Content types">
            {types.map((t) => (
              <li key={t.key} data-current={t.key === chosen ? "" : undefined}>
                <span className="oks-types-mark" aria-hidden="true">
                  <TypeIcon
                    d={t.key === "page" ? PAGE_MARK : t.key === "post" ? POST_MARK : OWN_MARK}
                  />
                </span>
                <span className="oks-types-words">
                  <strong>{t.builtIn ? (BUILT_IN_NAMES[t.key] ?? t.label) : t.label}</strong>
                  <small>
                    {t.builtIn
                      ? `Address: /${t.urlPrefix}…`
                      : `${t.entryCount} ${t.entryCount === 1 ? "item" : "items"} · /${t.urlPrefix}…`}
                  </small>
                </span>
                {t.builtIn ? (
                  <Chip size="sm" variant="soft">
                    Built in
                  </Chip>
                ) : (
                  <Button
                    size="sm"
                    variant="bordered"
                    aria-label={`Edit ${t.label}`}
                    aria-pressed={t.key === chosen}
                    onPress={() => open(t.key)}
                  >
                    Edit
                  </Button>
                )}
              </li>
            ))}
            {chosen === "" ? (
              <li data-current="">
                <span className="oks-types-mark" aria-hidden="true">
                  <TypeIcon d={OWN_MARK} />
                </span>
                <span className="oks-types-words">
                  <strong>{draft.label || "New content type"}</strong>
                  <small>Not saved yet</small>
                </span>
              </li>
            ) : null}
          </ul>
          <div>
            <Button
              size="sm"
              variant="bordered"
              startContent={<TypeIcon d={PLUS} />}
              onPress={() => open("")}
            >
              New content type
            </Button>
          </div>
        </div>
      </section>
      {editing ? (
        <section className="oks-types-card" aria-labelledby="types-chosen">
          <div className="oks-types-intro">
            <h2 id="types-chosen">{draft.label || "New content type"}</h2>
            <p>{`Each ${one} has these fields, filled in when you add one.`}</p>
          </div>
          <div className="oks-types-side">
            <div className="oks-types-basics">
              <TextField
                label="Name"
                maxLength={80}
                value={draft.label}
                onChange={(label) => change({ label })}
              />
              <TextField
                label="Address"
                placeholder="shop/"
                prefix={`${host}/`}
                readOnly={(type?.entryCount ?? 0) > 0}
                value={draft.urlPrefix}
                {...((type?.entryCount ?? 0) > 0
                  ? { description: "It cannot change while the type has entries." }
                  : {})}
                onChange={(urlPrefix) => change({ urlPrefix })}
              />
            </div>
            <h3 className="oks-types-label">Fields</h3>
            {draft.fields.length === 0 ? (
              <p className="oks-types-note">No fields yet.</p>
            ) : (
              <ul className="oks-types-rows" aria-label="Fields">
                {draft.fields.map((f) => (
                  <li key={f.key}>
                    <span className="oks-types-words">
                      <strong>{f.label}</strong>
                      <small>{fieldLine(f)}</small>
                    </span>
                    <Button
                      size="sm"
                      variant="bordered"
                      isIconOnly
                      aria-label={`Change field ${f.label}`}
                      onPress={() => setField(f)}
                    >
                      <TypeIcon d={PEN} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div>
              <Button
                size="sm"
                variant="bordered"
                startContent={<TypeIcon d={PLUS} />}
                onPress={() => setField(NEW_FIELD)}
              >
                Add a field
              </Button>
            </div>
            <p className="oks-types-note">
              {`Field types: ${Object.values(KIND_WORDS)
                .map((w) => w.toLowerCase())
                .join(", ")
                .replace(/, ([^,]+)$/, " and $1")}.`}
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
          </div>
        </section>
      ) : null}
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
