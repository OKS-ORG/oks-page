import { describe, expect, it } from "vitest";
import { checkBlocks } from "./index.js";
import {
  checkSavedStyles,
  newSavedStyleId,
  readSavedStyles,
  SAVED_STYLE_ID,
  savedStyleClass,
  savedStylesCss,
} from "./saved-styles.js";
import { generateCss } from "./styles.js";

const soft = {
  id: "abcd1234",
  name: "  Soft   grey band ",
  kind: "section",
  style: {
    base: { "background-color": "var(--oks-c-soft)" },
    desktop: { "padding-block-start": "88px" },
  },
};

describe("saved styles (step 332)", () => {
  it("checks a list and tidies the names", () => {
    const checked = checkSavedStyles([soft]);
    expect(checked.error).toBeNull();
    expect(checked.list![0]!.name).toBe("Soft grey band");
  });

  it("names the first problem in plain words", () => {
    expect(checkSavedStyles([{ ...soft, name: " " }]).error).toBe("Give the saved style a name.");
    expect(checkSavedStyles([{ ...soft, name: "x".repeat(41) }]).error).toMatch(/40 letters/);
    expect(checkSavedStyles([soft, soft]).error).toMatch(/name tag/);
    expect(checkSavedStyles([{ ...soft, kind: "<b>" }]).error).toMatch(/kind of block/);
    expect(
      checkSavedStyles([{ ...soft, style: { base: { color: "expression(x)" } } }]).error,
    ).not.toBeNull();
    expect(checkSavedStyles("nope").error).toBe("The saved styles were not understood.");
    expect(checkSavedStyles(Array.from({ length: 61 }, () => soft)).error).toMatch(/at most 60/);
  });

  it("reads a stored list and leaves out what is wrong", () => {
    expect(readSavedStyles([soft, { id: "bad" }, "x"]).map((s) => s.id)).toEqual(["abcd1234"]);
    expect(readSavedStyles(null)).toEqual([]);
  });

  it("writes CSS below a block's own settings and above the theme", () => {
    const css = savedStylesCss(readSavedStyles([soft]));
    const cls = `.${savedStyleClass("abcd1234")}`;
    expect(css.split("\n")[0]).toBe(
      `${cls.repeat(3)}{background-color:var(--oks-c-soft)!important}`,
    );
    expect(css).toContain(`@media (min-width:`);
    // A block's own rule repeats its class four times, so it wins over the saved style.
    expect(generateCss([{ base: { color: "#fff" } }])).toMatch(/^(\.oks-s-[0-9a-f]{10}){4}\{/);
  });

  it("makes new ids that are not taken", () => {
    const id = newSavedStyleId(["abcd1234"]);
    expect(SAVED_STYLE_ID.test(id)).toBe(true);
    expect(id).not.toBe("abcd1234");
  });

  it("keeps a block's saved style only when it is a proper tag", () => {
    const block = (savedStyle: unknown) => ({
      id: "b1",
      type: "section",
      props: { savedStyle },
      content: null,
      children: [],
    });
    const kept = checkBlocks([block("abcd1234")]);
    expect(kept.body.blocks[0]!.props["savedStyle"]).toBe("abcd1234");
    const dropped = checkBlocks([block("../x")]);
    expect("savedStyle" in dropped.body.blocks[0]!.props).toBe(false);
  });
});
