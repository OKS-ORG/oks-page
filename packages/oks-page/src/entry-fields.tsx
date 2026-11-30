"use client";
// The fields of a content type of the site's own, in the editors' right panel (the boards do not draw them).
import type { FieldDef } from "@oks-page/core";
import { Checkbox, TextAreaField, TextField } from "oks-ui";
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
        if (d.type === "true / false")
          return (
            <Checkbox
              key={d.key}
              label={d.label}
              checked={values[d.key] === true}
              onChange={(on) => set(d.key, on)}
            />
          );
        if (d.type === "relation" || d.type === "picture")
          return (
            <div key={d.key} role="group" aria-label={d.label}>
              <p>{label}</p>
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
