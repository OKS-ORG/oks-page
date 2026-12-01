// The two field kinds the "Content types" board adds, "Choose one" and "Repeating group", and the line under a field: what
// may be saved as a type, and which values an entry may then hold.
import { describe, expect, test } from "vitest";
import { cleanFieldValues, type FieldDef } from "./content-types.js";

const base = { required: false, sortable: false, filterable: false };
const level: FieldDef = {
  ...base,
  key: "level",
  label: "Difficulty",
  type: "select",
  choices: ["Easy", "Hard"],
};
const ingredients: FieldDef = {
  ...base,
  key: "ingredients",
  label: "Ingredients",
  type: "group",
  parts: [
    { key: "amount", label: "Amount", type: "number" },
    { key: "name", label: "Name", type: "text" },
  ],
};

describe("values of a choice and of a repeating group", () => {
  test("a choice must be one that is offered", () => {
    expect(cleanFieldValues([level], { level: "Easy" })).toEqual({
      ok: true,
      fields: { level: "Easy" },
    });
    expect(cleanFieldValues([level], { level: "Medium" })).toMatchObject({
      ok: false,
      field: "level",
      message: '"Difficulty" must be one of its choices.',
    });
    expect(cleanFieldValues([level], { level: "" })).toEqual({ ok: true, fields: {} });
  });

  test("a group keeps its rows, cleaned: empty rows and unknown parts are left out", () => {
    const given = [
      { amount: "200", name: "Flour", other: "x" },
      { amount: "", name: "" },
      { name: "Salt" },
    ];
    expect(cleanFieldValues([ingredients], { ingredients: given })).toEqual({
      ok: true,
      fields: { ingredients: [{ amount: 200, name: "Flour" }, { name: "Salt" }] },
    });
  });

  test("a part that must be a number, too many rows, and a required group with nothing in it are refused", () => {
    expect(cleanFieldValues([ingredients], { ingredients: [{ amount: "some" }] })).toMatchObject({
      ok: false,
      message: '"Ingredients": "Amount" must be a number.',
    });
    expect(
      cleanFieldValues([ingredients], {
        ingredients: Array.from({ length: 101 }, () => ({ name: "n" })),
      }),
    ).toMatchObject({ ok: false });
    const required = { ...ingredients, required: true };
    for (const value of [undefined, [], [{}], "not rows"])
      expect(cleanFieldValues([required], { ingredients: value })).toMatchObject({
        ok: false,
        message: 'Fill in "Ingredients".',
      });
  });
});
