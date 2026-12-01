"use client";
// The fields of a content type of the site's own, in the editors' right panel (the boards do not draw them).
import type { FieldDef } from "@oks-page/core";
import { Checkbox, SelectField, TextAreaField, TextField } from "oks-ui";
import { GroupField } from "./group-field";
import { PictureField } from "./picture-field";
import { ClosedSection } from "./panel-section";
import { RelationField } from "./relation-field";

const words = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

export function EntryFields({
  defs,
  values,
  onChange,
}: {
  defs: FieldDef[];
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
}) {
  if (defs.length === 0) return null;
  const set = (key: string, value: unknown) => onChange({ ...values, [key]: value });
  return (
    // Open when something has to be filled in, so a refused save never points at a hidden box.
    <ClosedSection title="Details" startsOpen={defs.some((d) => d.required)}>
      {defs.map((d) => {
        const label = d.required ? `${d.label} (required)` : d.label;
        const help = d.help ? { description: d.help } : {};
        if (d.type === "true / false")
          return (
            <div key={d.key}>
              <Checkbox
                label={d.label}
                checked={values[d.key] === true}
                onChange={(on) => set(d.key, on)}
              />
              {d.help ? <p>{d.help}</p> : null}
            </div>
          );
        if (d.type === "group")
          return (
            <GroupField
              key={d.key}
              label={label}
              def={d}
              value={values[d.key]}
              onChange={(rows) => set(d.key, rows)}
            />
          );
        if (d.type === "select") {
          const chosen = words(values[d.key]);
          const choices = d.choices ?? [];
          return (
            <SelectField
              key={d.key}
              native
              placeholderOption={null}
              name={d.key}
              label={label}
              {...help}
              value={chosen}
              onChange={(value) => set(d.key, String(value))}
              options={[
                { value: "", label: "Choose…" },
                // A saved value that is no longer offered stays visible, so it is not changed without being seen.
                ...(chosen && !choices.includes(chosen)
                  ? [{ value: chosen, label: `${chosen} (no longer a choice)` }]
                  : []),
                ...choices.map((c) => ({ value: c, label: c })),
              ]}
            />
          );
        }
        if (d.type === "relation" || d.type === "picture")
          return (
            <div key={d.key} role="group" aria-label={d.label}>
              <p>{label}</p>
              {d.help ? <p>{d.help}</p> : null}
              {d.type === "relation" ? (
                <RelationField
                  label={d.label}
                  target={d.target ?? ""}
                  value={words(values[d.key])}
                  onChange={(id) => set(d.key, id)}
                />
              ) : (
                <PictureField
                  label={d.label}
                  value={words(values[d.key])}
                  onChange={(id) => set(d.key, id)}
                />
              )}
            </div>
          );
        if (d.type === "long text")
          return (
            <TextAreaField
              key={d.key}
              name={d.key}
              label={label}
              {...help}
              rows={4}
              value={words(values[d.key])}
              onChange={(value) => set(d.key, value)}
            />
          );
        return (
          <TextField
            key={d.key}
            name={d.key}
            label={label}
            {...help}
            type={d.type === "number" ? "number" : d.type === "date" ? "date" : "text"}
            {...(d.type === "number" ? { step: "any" } : {})}
            value={words(values[d.key])}
            onChange={(value) => set(d.key, value)}
          />
        );
      })}
    </ClosedSection>
  );
}
