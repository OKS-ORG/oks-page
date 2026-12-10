import { contrastRatio } from "./theme.js";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrast, parseColour, type Rgb } from "./accent.js";
import { fontByKey } from "./font-library.js";
import { DEFAULT_LOOK, isLook, LOOK_KEYS, LOOKS, lookVariables, looksCss } from "./looks.js";

const rgb = (hex: string): Rgb => parseColour(hex) as Rgb;
const MODES = ["light", "dark"] as const;
const CSS_FILE = fileURLToPath(new URL("../../admin/src/looks.css", import.meta.url));

describe("the looks of the admin (docs/18-new-look.md)", () => {
  it("are three, and Clear Sky is the default", () => {
    expect([...LOOK_KEYS]).toEqual(["clear-sky", "pine", "ember"]);
    expect(DEFAULT_LOOK).toBe("clear-sky");
    expect(isLook("pine")).toBe(true);
    expect(isLook("indigo")).toBe(false);
    expect(isLook(undefined)).toBe(false);
  });

  it("use only fonts of the built-in library, so the admin never calls another company", () => {
    for (const key of LOOK_KEYS) {
      expect(fontByKey(LOOKS[key].fonts.heading), key).toBeDefined();
      expect(fontByKey(LOOKS[key].fonts.text), key).toBeDefined();
    }
  });

  it("differ in their accent only: one corner, one font, the same grounds", () => {
    for (const key of LOOK_KEYS) {
      expect(LOOKS[key].radius, key).toBe(8);
      expect(LOOKS[key].fonts, key).toEqual({ heading: "inter", text: "inter" });
      const v = lookVariables(LOOKS[key], "light");
      expect(v["--adm-radius-card"], key).toBe("12px");
      for (const part of ["ground", "card", "text", "muted", "border", "edge", "line"] as const)
        expect(LOOKS[key].light[part], `${key} ${part}`).toBe(LOOKS[DEFAULT_LOOK].light[part]);
    }
  });

  for (const key of LOOK_KEYS) {
    for (const mode of MODES) {
      describe(`${key}, ${mode}`, () => {
        const c = LOOKS[key][mode];
        const pair = (name: string, fg: string, bg: string, min: number) =>
          it(`${name} reads at ${min}:1 or better`, () => {
            expect(contrast(rgb(fg), rgb(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(min);
          });
        pair("text on the card", c.text, c.card, 4.5);
        pair("text on the ground", c.text, c.ground, 4.5);
        pair("muted text on the card", c.muted, c.card, 4.5);
        pair("muted text on the ground", c.muted, c.ground, 4.5);
        pair("the label on the accent", c.on, c.accent, 4.5);
        pair("the accent as text on the card", c.selText, c.card, 4.5);
        pair("the accent text on the selected fill", c.selText, c.sel, 4.5);
        pair("the edge of a field against the card (3:1 for controls)", c.border, c.card, 3);
        pair("success", c.okFg, c.okBg, 4.5);
        pair("careful", c.warnFg, c.warnBg, 4.5);
        pair("problem", c.errFg, c.errBg, 4.5);
        pair("info", c.infoFg, c.infoBg, 4.5);
      });
    }
  }

  it("write the variables oks-ui and the admin read, in both modes", () => {
    const v = lookVariables(LOOKS["clear-sky"], "light");
    expect(v["--adm-a1"]).toBe("#1f5fd6");
    // oks-ui's button fill (step 700) reads under its words: white in light, black in dark.
    expect(contrastRatio(v["--oks-color-primary-700"]!, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    const dv = lookVariables(LOOKS["clear-sky"], "dark");
    expect(contrastRatio(dv["--oks-color-primary-700"]!, "#000000")).toBeGreaterThanOrEqual(4.5);
    expect(v["--adm-font-text"]).toContain("Inter");
    // One accent: no second colour for a gradient.
    expect(v["--adm-a2"]).toBe(v["--adm-a1"]);
    const d = lookVariables(LOOKS.ember, "dark");
    expect(d["--adm-card"]).toBe("#1c1f23");
    expect(d["--adm-radius"]).toBe("8px");
  });

  // looks.css was removed with the old design on 8 Dec 2026; the new design decides how looks reach the admin.
  it.skip("keep looks.css as the table says (run with UPDATE_LOOKS=1 to rewrite it)", () => {
    if (process.env["UPDATE_LOOKS"]) writeFileSync(CSS_FILE, looksCss());
    expect(readFileSync(CSS_FILE, "utf8")).toBe(looksCss());
  });
});
