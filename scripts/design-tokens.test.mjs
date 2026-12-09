// The admin's design tokens: the stylesheet matches its source, every colour has a light and a dark value, and every accent
// preset keeps text readable (WCAG AA: 4.5:1 for text, 3:1 for the focus ring).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { CSS_FILE, DESIGN_DIR, designCss } from "./design-tokens.mjs";

const tokens = JSON.parse(readFileSync(join(DESIGN_DIR, "tokens.json"), "utf8"));
const accents = JSON.parse(readFileSync(join(DESIGN_DIR, "accents.json"), "utf8"));
const { looks } = JSON.parse(readFileSync(join(DESIGN_DIR, "looks.json"), "utf8"));

const channel = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("the admin's design tokens", () => {
  test("tokens.css is up to date (run `node scripts/design-tokens.mjs` to rewrite it)", () => {
    expect(readFileSync(CSS_FILE, "utf8")).toBe(designCss());
  });

  test("every colour has a light and a dark value, and every alias names a colour that exists", () => {
    const names = new Set(tokens.color.tokens.map((t) => t.name));
    for (const t of tokens.color.tokens) {
      expect(t.value.light, t.name).toBeTruthy();
      expect(t.value.dark, t.name).toBeTruthy();
      for (const v of [t.value.light, t.value.dark]) {
        const alias = /^\{(.+)\}$/.exec(v);
        if (alias) expect(names.has(alias[1]), `${t.name} → ${alias[1]}`).toBe(true);
      }
    }
  });

  test.each(Object.entries(accents.presets))(
    "the %s accent keeps text readable in light and dark",
    (_, p) => {
      expect(contrast(p.light["on-primary"], p.light.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.light["primary-text"], "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.light["primary-text"], p.light["primary-soft"])).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(p.light.focus, "#FAFAFB")).toBeGreaterThanOrEqual(3);
      expect(contrast(p.dark["on-primary"], p.dark.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.dark["primary-text"], "#141418")).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.dark["primary-text"], p.dark["primary-soft"])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.dark.focus, "#0B0B0E")).toBeGreaterThanOrEqual(3);
    },
  );

  test.each(Object.entries(looks))(
    "the %s look keeps text readable in light and dark",
    (_, look) => {
      for (const theme of ["light", "dark"]) {
        const c = look[theme];
        for (const bg of [
          c["oks-color-surface-raised"],
          c["oks-color-canvas"],
          c["oks-color-surface-sunken"],
        ]) {
          expect(contrast(c["oks-color-fg"], bg), `${theme} fg`).toBeGreaterThanOrEqual(7);
          expect(contrast(c["oks-color-fg-muted"], bg), `${theme} muted`).toBeGreaterThanOrEqual(
            4.5,
          );
          expect(contrast(c["oks-color-fg-subtle"], bg), `${theme} subtle`).toBeGreaterThanOrEqual(
            4.5,
          );
        }
      }
    },
  );
});
