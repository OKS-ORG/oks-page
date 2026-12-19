// The motion of a block (step 334, board builder-motion): an effect when it comes into view, one on hover and one while
// the page scrolls. `props.motion = { in, speed, delay, replay, hover, scroll }`; only chosen values are stored, and
// anything else is dropped. Visitors who ask their device for less motion get none (the page's script and its CSS both
// check), and a page without script shows everything at once.

export const MOTION_IN = ["fade-up", "fade-in", "zoom-in", "slide-in", "by-word"] as const;
export const MOTION_SPEEDS = ["quick", "normal", "slow"] as const;
export const MOTION_DELAYS = [0, 0.2, 0.4, 0.6] as const;
export const MOTION_HOVER = ["lift", "grow", "glow"] as const;
export const MOTION_SCROLL = ["slower", "fade-out"] as const;

export type MotionIn = (typeof MOTION_IN)[number];
export type MotionSpeed = (typeof MOTION_SPEEDS)[number];
export type MotionHover = (typeof MOTION_HOVER)[number];
export type MotionScroll = (typeof MOTION_SCROLL)[number];

export interface Motion {
  in?: MotionIn;
  /** "normal" is not stored. */
  speed?: Exclude<MotionSpeed, "normal">;
  /** Seconds before it starts; 0 is not stored. */
  delay?: 0.2 | 0.4 | 0.6;
  /** Play again each time it comes into view (the default plays only the first time). */
  replay?: true;
  hover?: MotionHover;
  scroll?: MotionScroll;
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);

/** The motion kept from untrusted input, or null when nothing is chosen. */
export function checkMotion(raw: unknown): Motion | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: Motion = {};
  if (isOneOf(MOTION_IN, r["in"])) {
    out.in = r["in"];
    if (r["speed"] === "quick" || r["speed"] === "slow") out.speed = r["speed"];
    if (r["delay"] === 0.2 || r["delay"] === 0.4 || r["delay"] === 0.6) out.delay = r["delay"];
    if (r["replay"] === true) out.replay = true;
  }
  if (isOneOf(MOTION_HOVER, r["hover"])) out.hover = r["hover"];
  if (isOneOf(MOTION_SCROLL, r["scroll"])) out.scroll = r["scroll"];
  return Object.keys(out).length > 0 ? out : null;
}

/** The attributes a page gives a block with motion; the page's script and CSS read them. */
export function motionAttributes(motion: Motion | null): string {
  if (!motion) return "";
  let out = "";
  if (motion.in) {
    out += ` data-motion-in="${motion.in}"`;
    if (motion.speed) out += ` data-motion-speed="${motion.speed}"`;
    if (motion.delay) out += ` data-motion-delay="${motion.delay}"`;
    if (motion.replay) out += " data-motion-replay";
  }
  if (motion.hover) out += ` data-motion-hover="${motion.hover}"`;
  if (motion.scroll) out += ` data-motion-scroll="${motion.scroll}"`;
  return out;
}

/** The words people see for each effect, in the editor and its notes. */
export const MOTION_NAMES: Record<MotionIn | MotionHover | MotionScroll, string> = {
  "fade-up": "Fade up",
  "fade-in": "Fade in",
  "zoom-in": "Zoom in",
  "slide-in": "Slide in",
  "by-word": "By word",
  lift: "Lift",
  grow: "Grow",
  glow: "Glow",
  slower: "Slower",
  "fade-out": "Fade out",
};

/**
 * Step 350: marks the page for motion before anything on it is drawn (it is written into the page above the content),
 * so a block in view at the start, like the big heading, really comes in instead of showing at once. A page without
 * script never gets the mark; with less motion asked for it gets none either. If the page's own script has not started
 * after 4 seconds (it says so with `data-motion-on`), the mark goes again, so nothing can stay hidden. The page
 * builder's own page (`data-oks-builder-content`) never keeps the mark: it plays an effect only when asked.
 */
export const MOTION_START_SCRIPT =
  "(function(){var d=document.documentElement;" +
  'try{if(matchMedia("(prefers-reduced-motion: reduce)").matches)return}catch(e){return}' +
  'd.classList.add("oks-motion");' +
  'setTimeout(function(){if(!d.hasAttribute("data-motion-on"))d.classList.remove("oks-motion")},4000);' +
  'document.addEventListener("DOMContentLoaded",function(){' +
  'if(document.querySelector("[data-oks-builder-content]"))d.classList.remove("oks-motion")})})()';

/**
 * The CSS of the effects. Hidden states apply only once the page is marked (`html.oks-motion`, by the start script
 * above), so a page without script shows everything; none of it applies when the visitor asked for less motion.
 */
export const MOTION_CSS =
  "@media (prefers-reduced-motion:no-preference){" +
  ".oks-motion [data-motion-in]{transition:opacity .6s ease,transform .6s ease}" +
  ".oks-motion [data-motion-speed=quick]{transition-duration:.35s}" +
  ".oks-motion [data-motion-speed=slow]{transition-duration:1s}" +
  '.oks-motion [data-motion-delay="0.2"]{transition-delay:.2s}' +
  '.oks-motion [data-motion-delay="0.4"]{transition-delay:.4s}' +
  '.oks-motion [data-motion-delay="0.6"]{transition-delay:.6s}' +
  ".oks-motion [data-motion-in]:not(.oks-shown):not([data-motion-in=by-word]){opacity:0}" +
  ".oks-motion [data-motion-in=fade-up]:not(.oks-shown){transform:translateY(1.5rem)}" +
  ".oks-motion [data-motion-in=zoom-in]:not(.oks-shown){transform:scale(.92)}" +
  ".oks-motion [data-motion-in=slide-in]:not(.oks-shown){transform:translateX(-2rem)}" +
  ".oks-motion [data-motion-in=slide-in]:not(.oks-shown):dir(rtl){transform:translateX(2rem)}" +
  ".oks-motion [data-motion-in=by-word]{transition:none}" +
  // Until its words are split it waits hidden too, so it does not show once and then hide.
  ".oks-motion [data-motion-in=by-word]:not([data-motion-ready]){opacity:0}" +
  ".oks-word{display:inline-block;transition:opacity .5s ease,transform .5s ease;transition-delay:calc(var(--oks-w,0) * 70ms)}" +
  ".oks-motion [data-motion-in=by-word]:not(.oks-shown) .oks-word{opacity:0;transform:translateY(.6em)}" +
  "[data-motion-hover]:not([data-motion-in]){transition:transform .2s ease,box-shadow .2s ease}" +
  "[data-motion-hover=lift]:hover{transform:translateY(-4px)}" +
  "[data-motion-hover=grow]:hover{transform:scale(1.03)}" +
  "[data-motion-hover=glow]:hover{box-shadow:0 10px 30px rgb(0 0 0/.18)}" +
  ".oks-motion [data-motion-scroll]{will-change:transform,opacity}" +
  "}";
