// The first-time tour of the page builder (step 336, board builder-tour): four short steps, each pointing at one part of
// the screen. It is shown once per browser, never to an automated browser, and Search (Ctrl K) can start it again.
import { Button } from "oks-ui";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface TourStep {
  title: string;
  text: string;
  /** Where the part is on the screen now, or null when it cannot be found (the bubble then sits in the middle). */
  target: () => DOMRect | null;
}

const KEY = "oks-builder-tour";

/** Whether this browser should be shown the tour by itself. */
export function tourWanted(): boolean {
  if (typeof window === "undefined") return false;
  if (window.navigator.webdriver) return false;
  try {
    return window.localStorage.getItem(KEY) !== "done";
  } catch {
    return false;
  }
}

/** Remembers that the tour was seen (finished or skipped). */
export function tourSeen(): void {
  try {
    window.localStorage.setItem(KEY, "done");
  } catch {
    // A browser that keeps nothing shows the tour again next time; nothing else depends on it.
  }
}

const GAP = 14;
const WIDTH = 320;

export function BuilderTour({ steps, onDone }: { steps: TourStep[]; onDone: () => void }) {
  const [at, setAt] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [bubbleHeight, setBubbleHeight] = useState(170);
  const bubble = useRef<HTMLDivElement>(null);
  const spot = useRef<HTMLDivElement>(null);
  const step = steps[at]!;
  const last = at === steps.length - 1;
  useEffect(() => {
    const measure = () => setRect(step.target());
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [step]);
  useLayoutEffect(() => {
    if (bubble.current) setBubbleHeight(bubble.current.offsetHeight);
  }, [at, rect]);
  useEffect(() => {
    bubble.current?.querySelector<HTMLElement>("[data-tour-next]")?.focus();
  }, [at]);
  const finish = () => {
    tourSeen();
    onDone();
  };
  // Under the part when there is room, else over it; kept on the screen.
  const vw = typeof window === "undefined" ? 1440 : window.innerWidth;
  const vh = typeof window === "undefined" ? 900 : window.innerHeight;
  let top = vh / 2 - bubbleHeight / 2;
  let left = vw / 2 - WIDTH / 2;
  let side: "below" | "above" | "right" | "none" = "none";
  if (rect && rect.height > vh / 2 && rect.right + GAP + WIDTH < vw - 8) {
    // A tall part (the left panel): beside it.
    left = rect.right + GAP;
    top = Math.min(Math.max(8, rect.top + 40), vh - bubbleHeight - 12);
    side = "right";
  } else if (rect) {
    left = Math.min(Math.max(12, rect.left + rect.width / 2 - WIDTH / 2), vw - WIDTH - 12);
    if (rect.bottom + GAP + bubbleHeight < vh - 8) {
      top = rect.bottom + GAP;
      side = "below";
    } else if (rect.top - GAP - bubbleHeight > 8) {
      top = rect.top - GAP - bubbleHeight;
      side = "above";
    } else top = Math.max(8, vh - bubbleHeight - 12);
  }
  const arrow =
    side === "right"
      ? 0
      : rect
        ? Math.min(Math.max(20, rect.left + rect.width / 2 - left), WIDTH - 20)
        : 0;
  // Placed through the elements' own style, after each render (the admin draws no inline styles).
  useLayoutEffect(() => {
    const b = bubble.current;
    if (b) {
      b.style.top = `${top}px`;
      b.style.left = `${left}px`;
      b.style.width = `${WIDTH}px`;
      b.style.setProperty("--oks-tour-arrow", `${arrow}px`);
    }
    const s = spot.current;
    if (s && rect) {
      s.style.top = `${rect.top - 6}px`;
      s.style.left = `${rect.left - 6}px`;
      s.style.width = `${rect.width + 12}px`;
      s.style.height = `${rect.height + 12}px`;
    }
  });
  return (
    <div
      className="oks-tour"
      onKeyDown={(event) => {
        if (event.key === "Escape") finish();
      }}
    >
      {rect ? (
        <div ref={spot} className="oks-tour-spot" aria-hidden="true" />
      ) : (
        <div className="oks-tour-dim" aria-hidden="true" />
      )}
      <div
        ref={bubble}
        className="oks-tour-bubble"
        role="dialog"
        aria-label="Tour of the page builder"
        data-side={side}
      >
        <span className="oks-tour-step">{`Step ${at + 1} of ${steps.length}`}</span>
        <h2 className="oks-tour-title">{step.title}</h2>
        <p className="oks-tour-text">{step.text}</p>
        <div className="oks-tour-foot">
          <span className="oks-tour-dots" aria-hidden="true">
            {steps.map((s, i) => (
              <i key={s.title} data-on={i === at ? "true" : undefined} />
            ))}
          </span>
          {last ? null : (
            <Button variant="link" size="sm" className="oks-tour-skip" onPress={finish}>
              Skip the tour
            </Button>
          )}
          <Button
            color="primary"
            size="sm"
            data-tour-next=""
            onPress={() => (last ? finish() : setAt(at + 1))}
          >
            {last ? "Done" : "Next"}
          </Button>
        </div>
      </div>
    </div>
  );
}
