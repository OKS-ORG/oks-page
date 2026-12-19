import { describe, expect, it } from "vitest";
import { checkBlocks } from "./index.js";
import { checkMotion, motionAttributes, MOTION_CSS, MOTION_START_SCRIPT } from "./motion.js";

/** Runs the start script as a browser would, against a small stand-in for the page (step 350). */
function start(opts: { calm?: boolean; matchMediaThrows?: boolean; builder?: boolean }) {
  const classes = new Set<string>();
  const attributes = new Set<string>();
  let timer: (() => void) | null = null;
  let wait = 0;
  let loaded: (() => void) | null = null;
  const doc = {
    documentElement: {
      classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) },
      hasAttribute: (a: string) => attributes.has(a),
    },
    addEventListener: (_: string, fn: () => void) => (loaded = fn),
    querySelector: (s: string) => (opts.builder && s === "[data-oks-builder-content]" ? {} : null),
  };
  const matchMedia = () => {
    if (opts.matchMediaThrows) throw new Error("old browser");
    return { matches: opts.calm ?? false };
  };
  const setTimeout = (fn: () => void, ms: number) => {
    timer = fn;
    wait = ms;
  };
  new Function("document", "matchMedia", "setTimeout", MOTION_START_SCRIPT)(
    doc,
    matchMedia,
    setTimeout,
  );
  return {
    marked: () => classes.has("oks-motion"),
    started: () => attributes.add("data-motion-on"),
    tick: () => timer?.(),
    load: () => loaded?.(),
    wait: () => wait,
  };
}

describe("motion start script (step 350)", () => {
  it("marks the page at once, before it is drawn, and keeps the mark once the page's script has started", () => {
    const page = start({});
    expect(page.marked()).toBe(true);
    page.started();
    page.tick();
    page.load();
    expect(page.marked()).toBe(true);
  });

  it("takes the mark away after 4 seconds when the page's script never starts, so nothing stays hidden", () => {
    const page = start({});
    expect(page.wait()).toBe(4000);
    page.tick();
    expect(page.marked()).toBe(false);
  });

  it("never marks the page when less motion is asked for, or the browser cannot tell", () => {
    expect(start({ calm: true }).marked()).toBe(false);
    expect(start({ matchMediaThrows: true }).marked()).toBe(false);
  });

  it("takes the mark away on the page builder's own page", () => {
    const page = start({ builder: true });
    page.started();
    page.load();
    expect(page.marked()).toBe(false);
  });

  it("can sit in the page as it is: nothing that would end the script tag or need building", () => {
    expect(MOTION_START_SCRIPT).not.toMatch(/\$\{|<\/|`/);
  });

  it("keeps a word-by-word block hidden until its words are split", () => {
    expect(MOTION_CSS).toContain(
      ".oks-motion [data-motion-in=by-word]:not([data-motion-ready]){opacity:0}",
    );
  });
});

describe("motion (step 334)", () => {
  it("keeps only the effects the editor offers, and stores no defaults", () => {
    expect(checkMotion({ in: "fade-up", speed: "slow", delay: 0.4, replay: true })).toEqual({
      in: "fade-up",
      speed: "slow",
      delay: 0.4,
      replay: true,
    });
    expect(checkMotion({ in: "fade-up", speed: "normal", delay: 0, replay: false })).toEqual({
      in: "fade-up",
    });
    expect(checkMotion({ in: "spin", speed: "slow", hover: "glow" })).toEqual({ hover: "glow" });
    expect(checkMotion({ scroll: "fade-out", delay: 9 })).toEqual({ scroll: "fade-out" });
    for (const nothing of [null, "fade-up", [], {}, { in: "<script>" }])
      expect(checkMotion(nothing)).toBeNull();
  });

  it("is checked with the block: a bad motion is dropped, a good one kept", () => {
    const block = (motion: unknown) => ({
      id: "a",
      type: "heading",
      props: { level: 2, motion },
      content: [{ type: "text", text: "Hi" }],
      children: [],
    });
    const kept = checkBlocks([block({ in: "zoom-in", onload: "alert(1)" })]);
    expect(kept.body.blocks[0]!.props["motion"]).toEqual({ in: "zoom-in" });
    const dropped = checkBlocks([block({ in: "javascript:x" })]);
    expect("motion" in dropped.body.blocks[0]!.props).toBe(false);
  });

  it("writes attributes the page's script reads, and CSS that hides nothing without the script or with less motion", () => {
    expect(
      motionAttributes({ in: "by-word", speed: "quick", delay: 0.2, replay: true, hover: "lift" }),
    ).toBe(
      ' data-motion-in="by-word" data-motion-speed="quick" data-motion-delay="0.2" data-motion-replay data-motion-hover="lift"',
    );
    expect(motionAttributes(null)).toBe("");
    expect(MOTION_CSS.startsWith("@media (prefers-reduced-motion:no-preference){")).toBe(true);
    // Every rule that hides a block waits for the page's mark.
    for (const rule of MOTION_CSS.match(/[^{}]+\{[^{}]*opacity:0[^{}]*\}/g) ?? [])
      expect(rule.trim().startsWith(".oks-motion ")).toBe(true);
  });
});
