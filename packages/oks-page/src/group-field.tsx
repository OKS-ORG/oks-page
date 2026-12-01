"use client";
// A repeating group on the edit screen: one row after another (the ingredients of a recipe), each with the group's parts.
import type { FieldDef } from "@oks-page/core";
import { Button, TextField } from "oks-ui";

type Row = Record<string, unknown>;

const words = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

export function GroupField({
  def,
  label,
  value,
  onChange,
}: {
  def: FieldDef;
  label: string;
  value: unknown;
  onChange: (rows: Row[]) => void;
}) {
  const rows = Array.isArray(value) ? (value as Row[]) : [];
  const set = (index: number, key: string, next: string) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, [key]: next } : row)));
  return (
    <div role="group" aria-label={def.label} className="oks-entry-group">
      <p>{label}</p>
      {def.help ? <p>{def.help}</p> : null}
      {rows.map((row, index) => (
        <div
          key={index}
          role="group"
          aria-label={`${def.label} ${index + 1}`}
          className="oks-entry-row"
        >
          {(def.parts ?? []).map((part) => (
            <TextField
              key={part.key}
              label={part.label}
              type={part.type === "number" ? "number" : "text"}
              {...(part.type === "number" ? { step: "any" } : {})}
              value={words(row[part.key])}
              onChange={(next) => set(index, part.key, next)}
            />
          ))}
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Remove ${def.label} ${index + 1}`}
            onPress={() => onChange(rows.filter((_, i) => i !== index))}
          >
            Remove
          </Button>
        </div>
      ))}
      <div>
        <Button size="sm" variant="bordered" onPress={() => onChange([...rows, {}])}>
          Add a row
        </Button>
      </div>
    </div>
  );
}
