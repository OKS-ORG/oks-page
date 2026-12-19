// The Motion tab of the page builder (step 334, board builder-motion): an effect when the block comes into view, its
// speed and wait, one on hover and one while the page scrolls. The same on every screen size.
import {
  MOTION_HOVER,
  MOTION_IN,
  MOTION_NAMES,
  MOTION_SCROLL,
  type Motion,
  type MotionIn,
} from "@oks-page/content-safety";
import { Button, Checkbox, SegmentedControl } from "oks-ui";
import { useEffect, useState } from "react";

/** Whether this computer asks for less motion (step 350): then the owner's own website does not move for them. */
function useCalmComputer(): boolean {
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    setCalm(query.matches);
    const change = () => setCalm(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return calm;
}

const GLYPHS: Record<MotionIn | "none", string> = {
  none: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M5.6 18.4L18.4 5.6",
  "fade-up": "M12 19V5M6 11l6-6 6 6",
  "fade-in": "M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2",
  "zoom-in": "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  "slide-in": "M4 12h15M13 6l6 6-6 6",
  "by-word": "M4 7h6M4 12h10M4 17h15",
};

const SCROLL_HINT: Record<string, string> = {
  slower: "Slower: it moves more slowly than the page, for depth.",
  "fade-out": "Fade out: it fades away as it leaves the top of the screen.",
};

export interface MotionPanelProps {
  motion: Motion | null;
  onChange: (next: Motion | null) => void;
  /** Plays the effect on the page in the editor, when there is one to play. */
  onPlay?: (() => void) | undefined;
}

export function MotionPanel(props: MotionPanelProps) {
  const m = props.motion ?? {};
  const change = (next: Motion) => {
    const clean: Motion = { ...next };
    if (!clean.in) {
      delete clean.in;
      delete clean.speed;
      delete clean.delay;
      delete clean.replay;
    }
    for (const k of Object.keys(clean) as (keyof Motion)[])
      if (clean[k] === undefined) delete clean[k];
    props.onChange(Object.keys(clean).length > 0 ? clean : null);
  };
  const chosenIn = m.in ?? "none";
  const calm = useCalmComputer();
  return (
    <div className="oks-mo">
      <section className="oks-sty-group" aria-label="When it comes into view">
        <h3 className="oks-sty-head">When it comes into view</h3>
        <div className="oks-mo-tiles" role="group" aria-label="Effect when it comes into view">
          {(["none", ...MOTION_IN] as const).map((key) => (
            <Button
              key={key}
              size="sm"
              variant="bordered"
              className="oks-mo-tile"
              data-on={chosenIn === key ? "" : undefined}
              aria-pressed={chosenIn === key}
              onPress={() => {
                const next: Motion = { ...m };
                if (key === "none") delete next.in;
                else next.in = key;
                change(next);
              }}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d={GLYPHS[key]} />
              </svg>
              {key === "none" ? "None" : MOTION_NAMES[key]}
            </Button>
          ))}
        </div>
        {m.in ? (
          <>
            <p className="oks-mo-label">Speed</p>
            <SegmentedControl
              aria-label="Speed"
              size="sm"
              fullWidth
              value={m.speed ?? "normal"}
              onChange={(value) => {
                const next: Motion = { ...m };
                if (value === "quick" || value === "slow") next.speed = value;
                else delete next.speed;
                change(next);
              }}
              options={[
                { value: "quick", label: "Quick" },
                { value: "normal", label: "Normal" },
                { value: "slow", label: "Slow" },
              ]}
            />
            <p className="oks-mo-label">Wait before starting</p>
            <SegmentedControl
              aria-label="Wait before starting"
              size="sm"
              fullWidth
              value={String(m.delay ?? 0)}
              onChange={(value) => {
                const next: Motion = { ...m };
                const wait = Number(value);
                if (wait === 0.2 || wait === 0.4 || wait === 0.6) next.delay = wait;
                else delete next.delay;
                change(next);
              }}
              options={["0", "0.2", "0.4", "0.6"].map((v) => ({ value: v, label: `${v} s` }))}
            />
            <div className="oks-mo-row">
              <Checkbox
                size="sm"
                isSelected={!m.replay}
                onChange={(once) => {
                  const next: Motion = { ...m };
                  if (once) delete next.replay;
                  else next.replay = true;
                  change(next);
                }}
              >
                Play only the first time
              </Checkbox>
            </div>
            {props.onPlay ? (
              <Button size="sm" variant="bordered" className="oks-mo-play" onPress={props.onPlay}>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M7 4v16l13-8z" />
                </svg>
                Play it on the page
              </Button>
            ) : null}
          </>
        ) : null}
      </section>
      <section className="oks-sty-group" aria-label="On hover">
        <h3 className="oks-sty-head">On hover</h3>
        <SegmentedControl
          aria-label="On hover"
          size="sm"
          fullWidth
          value={m.hover ?? "none"}
          onChange={(value) => {
            const next: Motion = { ...m };
            const hover = MOTION_HOVER.find((h) => h === value);
            if (hover) next.hover = hover;
            else delete next.hover;
            change(next);
          }}
          options={[
            { value: "none", label: "None" },
            ...MOTION_HOVER.map((h) => ({ value: h, label: MOTION_NAMES[h] })),
          ]}
        />
      </section>
      <section className="oks-sty-group" aria-label="While scrolling">
        <h3 className="oks-sty-head">While scrolling</h3>
        <SegmentedControl
          aria-label="While scrolling"
          size="sm"
          fullWidth
          value={m.scroll ?? "none"}
          onChange={(value) => {
            const next: Motion = { ...m };
            const scroll = MOTION_SCROLL.find((x) => x === value);
            if (scroll) next.scroll = scroll;
            else delete next.scroll;
            change(next);
          }}
          options={[
            { value: "none", label: "None" },
            ...MOTION_SCROLL.map((x) => ({ value: x, label: MOTION_NAMES[x] })),
          ]}
        />
        {m.scroll ? <p className="oks-sty-hint">{SCROLL_HINT[m.scroll]}</p> : null}
      </section>
      {calm ? (
        <p className="oks-mo-calm" data-calm="">
          Your computer has animations turned off, so your website will not move for you. Visitors
          who allow animations see the effects; Play shows them here.
        </p>
      ) : (
        <p className="oks-mo-calm">
          Visitors who turn off motion on their phone or computer see no effects.
        </p>
      )}
      <p className="oks-sty-foot">Editing for all screen sizes.</p>
    </div>
  );
}

/** The keyframes that play an effect once on the editor's page (the page itself never hides anything there). */
export function playKeyframes(motion: Motion): { frames: Keyframe[]; ms: number; wait: number } {
  const ms = motion.speed === "quick" ? 350 : motion.speed === "slow" ? 1000 : 600;
  const wait = (motion.delay ?? 0) * 1000;
  const from: Record<MotionIn, Keyframe> = {
    "fade-up": { opacity: 0, transform: "translateY(1.5rem)" },
    "fade-in": { opacity: 0 },
    "zoom-in": { opacity: 0, transform: "scale(.92)" },
    "slide-in": { opacity: 0, transform: "translateX(-2rem)" },
    "by-word": { clipPath: "inset(0 100% 0 0)" },
  };
  const to: Keyframe =
    motion.in === "by-word" ? { clipPath: "inset(0 0 0 0)" } : { opacity: 1, transform: "none" };
  return { frames: [from[motion.in ?? "fade-in"], to], ms, wait };
}
