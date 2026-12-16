import { describe, expect, it } from "vitest";
import { checkBlocks } from "./index.js";
import { checkMotion, motionAttributes, MOTION_CSS } from "./motion.js";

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
