"use client";
// The window for one field of a content type (no board draws it): its name, the line under it, its kind with what the
// kind needs (choices, parts, the type it links to), and what it can be required, sorted or searched for.
import { Modal } from "@oks-page/admin";
import type { FieldDef, FieldPart } from "@oks-page/core";
import { Alert, Button, Checkbox, SelectField, TextAreaField, TextField } from "oks-ui";
import { useState } from "react";
import { KIND_WORDS, freeKey, mayFilterBy, maySortBy } from "./content-type-draft";

export const NEW_FIELD: FieldDef = {
  key: "",
  label: "",
  type: "text",
  required: false,
  sortable: false,
  filterable: false,
};

const lines = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

export function FieldWindow({
  field,
  taken,
  targets,
  onDone,
  onRemove,
  onClose,
}: {
  /** The field to change, or `NEW_FIELD`. */
  field: FieldDef;
  /** The keys the other fields of this type have. */
  taken: string[];
  /** The types a link may go to. */
  targets: { key: string; label: string }[];
  onDone: (field: FieldDef) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const isNew = field.key === "";
  const [form, setForm] = useState(field);
  const [choices, setChoices] = useState((field.choices ?? []).join("\n"));
  const [parts, setParts] = useState<FieldPart[]>(
    field.parts ?? [{ key: "", label: "", type: "text" }],
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const set = (change: Partial<FieldDef>) => setForm((now) => ({ ...now, ...change }));
  const setPart = (index: number, change: Partial<FieldPart>) =>
    setParts((now) => now.map((p, i) => (i === index ? { ...p, ...change } : p)));

  function done() {
    const label = form.label.trim();
    if (!label) return setProblem("Give the field a name.");
    if (form.type === "select" && lines(choices).length < 2)
      return setProblem("Write at least two choices, one per line.");
    const named = parts.filter((p) => p.label.trim() !== "");
    if (form.type === "group" && named.length === 0)
      return setProblem("Give the group at least one part with a name.");
    if (form.type === "relation" && !form.target)
      return setProblem("Choose the type this field links to.");
    const keys: string[] = named.map((p) => p.key).filter((key) => key !== "");
    const { help, target } = form;
    // What belongs to one kind only is put back below, if the kind is still that one.
    const rest: FieldDef = { ...form };
    delete rest.help;
    delete rest.target;
    delete rest.choices;
    delete rest.parts;
    onDone({
      ...rest,
      label,
      key: isNew ? freeKey(label, taken, "field") : form.key,
      sortable: maySortBy(form.type) && form.sortable,
      filterable: mayFilterBy(form.type) && form.filterable,
      ...(help?.trim() ? { help: help.trim() } : {}),
      ...(form.type === "relation" && target ? { target } : {}),
      ...(form.type === "select" ? { choices: [...new Set(lines(choices))] } : {}),
      ...(form.type === "group"
        ? {
            parts: named.map((p) => {
              if (p.key) return { ...p, label: p.label.trim() };
              const key = freeKey(p.label, keys, "part");
              keys.push(key);
              return { ...p, key, label: p.label.trim() };
            }),
          }
        : {}),
    });
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={isNew ? "New field" : "Change field"}
      actions={
        <>
          {isNew ? null : (
            <Button
              variant="bordered"
              color="danger"
              onPress={() => (removing ? onRemove() : setRemoving(true))}
            >
              {removing ? "Yes, remove it" : "Remove field"}
            </Button>
          )}
          <Button variant="bordered" onPress={onClose}>
            Cancel
          </Button>
          <Button color="primary" onPress={done}>
            Done
          </Button>
        </>
      }
    >
      <div className="oks-field-window">
        {problem ? <Alert color="danger" title="Not yet" description={problem} /> : null}
        {removing ? (
          <Alert
            color="warning"
            title="Remove this field?"
            description="Once the type is saved, a value saved in this field is removed from an entry the next time that entry is saved."
          />
        ) : null}
        <TextField label="Field name" value={form.label} onChange={(label) => set({ label })} />
        <TextField
          label="Help line"
          description="Shown under the field to whoever writes an entry."
          maxLength={200}
          value={form.help ?? ""}
          onChange={(help) => set({ help })}
        />
        <SelectField
          native
          placeholderOption={null}
          label="Kind"
          value={form.type}
          onChange={(type) => set({ type: String(type) as FieldDef["type"] })}
          options={Object.entries(KIND_WORDS).map(([value, label]) => ({ value, label }))}
        />
        {form.type === "select" ? (
          <TextAreaField
            label="Choices, one per line"
            rows={4}
            value={choices}
            onChange={setChoices}
          />
        ) : null}
        {form.type === "relation" ? (
          <SelectField
            native
            placeholderOption={null}
            label="Links to"
            value={form.target ?? ""}
            onChange={(target) => set({ target: String(target) })}
            options={[
              { value: "", label: "Choose a type…" },
              ...targets.map((t) => ({ value: t.key, label: t.label })),
            ]}
          />
        ) : null}
        {form.type === "group" ? (
          <div role="group" aria-label="Parts of each row" className="oks-field-parts">
            {parts.map((part, index) => (
              <div key={index} className="oks-field-part">
                <TextField
                  label={`Part ${index + 1} name`}
                  value={part.label}
                  onChange={(label) => setPart(index, { label })}
                />
                <SelectField
                  native
                  placeholderOption={null}
                  label={`Part ${index + 1} kind`}
                  value={part.type}
                  onChange={(type) => setPart(index, { type: String(type) as FieldPart["type"] })}
                  options={[
                    { value: "text", label: "Text" },
                    { value: "number", label: "Number" },
                  ]}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  isDisabled={parts.length === 1}
                  aria-label={`Remove part ${index + 1}`}
                  onPress={() => setParts((now) => now.filter((_, i) => i !== index))}
                >
                  Remove
                </Button>
              </div>
            ))}
            <div>
              <Button
                size="sm"
                variant="bordered"
                isDisabled={parts.length >= 8}
                onPress={() => setParts((now) => [...now, { key: "", label: "", type: "text" }])}
              >
                Add a part
              </Button>
            </div>
          </div>
        ) : null}
        <Checkbox
          label="Required"
          checked={form.required}
          onChange={(required) => set({ required })}
        />
        <Checkbox
          label="Sort by it"
          checked={maySortBy(form.type) && form.sortable}
          disabled={!maySortBy(form.type)}
          onChange={(sortable) => set({ sortable })}
        />
        <Checkbox
          label="Filter by it"
          checked={mayFilterBy(form.type) && form.filterable}
          disabled={!mayFilterBy(form.type)}
          onChange={(filterable) => set({ filterable })}
        />
      </div>
    </Modal>
  );
}
