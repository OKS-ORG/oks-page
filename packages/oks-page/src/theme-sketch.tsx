// A theme's small picture on the Themes screen (themes.html, approved 9 December 2026): a website drawn in the theme's
// colours and heading font, with the site's own name. It is a drawing, not a screenshot: themes carry no picture.
import type { ThemeLook } from "@oks-page/core";
import { fontByKey, fontStack } from "@oks-page/core/theme";
import { useId } from "react";

/** The built-in design's main colour (the same as Settings › Look). */
export const BUILT_IN_ACCENT = "#2563eb";
const BUILT_IN_INK = "#1f2328";
const BUILT_IN_GROUND = "#ffffff";

/** What a picture is drawn with, every value filled in. */
export interface Sketch {
  accent: string;
  ink: string;
  ground: string;
  headingFont: string;
  bodyFont: string;
}

/** The owner's choices on the Look screen that change a theme. */
export interface OwnerLook {
  mainColor: string | null;
  headingFont: string;
  bodyFont: string;
}

const SYSTEM_DEFAULT = "system-sans";

/** The look a visitor sees: the owner's colour and fonts over the theme's, the theme's over the built-in design. */
export function sketchOf(look: ThemeLook | null, owner?: OwnerLook): Sketch {
  const ownFonts =
    owner && (owner.headingFont !== SYSTEM_DEFAULT || owner.bodyFont !== SYSTEM_DEFAULT);
  return {
    accent: owner?.mainColor ?? look?.accent ?? BUILT_IN_ACCENT,
    ink: look?.ink ?? BUILT_IN_INK,
    ground: look?.ground ?? BUILT_IN_GROUND,
    headingFont: ownFonts ? owner.headingFont : (look?.headingFont ?? SYSTEM_DEFAULT),
    bodyFont: ownFonts ? owner.bodyFont : (look?.bodyFont ?? SYSTEM_DEFAULT),
  };
}

const SYSTEM_NAMES: Record<string, string> = {
  "system-sans": "System font",
  "system-serif": "System serif",
  "system-mono": "System mono",
};

/** A font choice in words: "Fraunces", "System font", "Your own font". */
export function fontName(choice: string): string {
  if (SYSTEM_NAMES[choice]) return SYSTEM_NAMES[choice];
  if (choice.startsWith("own-")) return "Your own font";
  return fontByKey(choice)?.name ?? choice;
}

/** "Fraunces and Inter", or one name when both are the same. */
export function fontsInWords(sketch: Sketch): string {
  const heading = fontName(sketch.headingFont);
  const body = fontName(sketch.bodyFont);
  return heading === body ? heading : `${heading} and ${body}`;
}

/** Mixes a colour with another, as CSS color-mix would: for the soft tints of the drawing. */
function mix(a: string, b: string, part: number): string {
  const rgb = (hex: string) => {
    const h = hex.replace("#", "");
    const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h.slice(0, 6);
    const n = Number.parseInt(full, 16);
    return Number.isNaN(n) ? [128, 128, 128] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const x = rgb(a);
  const y = rgb(b);
  return `#${x
    .map((v, i) =>
      Math.round(v * part + y[i]! * (1 - part))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** The four colours as the board's row of dots, drawn as a small picture (no inline style); read out as words. */
export function Swatches({ sketch }: { sketch: Sketch }) {
  const colours = [
    sketch.accent,
    sketch.ink,
    mix(sketch.accent, sketch.ground, 0.22),
    sketch.ground,
  ];
  return (
    <svg
      className="oks-theme-dots"
      viewBox="0 0 88 20"
      width="88"
      height="20"
      role="img"
      aria-label={`Main colour ${sketch.accent}, text ${sketch.ink}, background ${sketch.ground}`}
    >
      {colours.map((colour, i) => (
        <circle
          key={i}
          cx={10 + i * 22}
          cy={10}
          r={9}
          fill={colour}
          stroke="rgb(17 19 24 / 0.12)"
          strokeWidth="1"
        />
      ))}
    </svg>
  );
}

/**
 * The small website, drawn as a picture in the theme's colours (no inline style: the colours are data). It scales like a
 * picture; the wide one is 320 by 200, the phone one 180 by 320.
 */
export function ThemeSketch({
  sketch,
  siteName,
  headline,
  size = "small",
  shape = "wide",
}: {
  sketch: Sketch;
  siteName: string;
  /** The site's tagline, or a plain welcome. */
  headline?: string;
  size?: "small" | "middle" | "big";
  shape?: "wide" | "phone";
}) {
  const id = useId().replace(/:/g, "");
  const soft = mix(sketch.accent, sketch.ground, 0.18);
  const deep = mix(sketch.accent, sketch.ground, 0.55);
  const font = fontStack(sketch.headingFont);
  const words = (headline || "Hello and welcome").trim();
  // The headline on two lines at most, split near the middle.
  const cut = words.length > 14 ? words.lastIndexOf(" ", Math.ceil(words.length / 2) + 2) : -1;
  const lines = (cut > 0 ? [words.slice(0, cut), words.slice(cut + 1)] : [words]).map((line) =>
    line.length > 22 ? `${line.slice(0, 21)}…` : line,
  );
  const name = siteName.length > 24 ? `${siteName.slice(0, 23)}…` : siteName;
  const faint = { fill: sketch.ink, opacity: 0.25 };
  if (shape === "phone")
    return (
      <svg
        className="oks-sketch"
        data-size={size}
        data-shape="phone"
        viewBox="0 0 180 320"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={soft} />
            <stop offset="1" stopColor={deep} />
          </linearGradient>
        </defs>
        <rect width="180" height="320" rx="14" fill={sketch.ground} />
        <text x="16" y="30" fontFamily={font} fontSize="12" fontWeight="700" fill={sketch.ink}>
          {name.length > 14 ? `${name.slice(0, 13)}…` : name}
        </text>
        <rect x="128" y="19" width="36" height="14" rx="4" fill={sketch.accent} />
        {lines.map((line, i) => (
          <text
            key={i}
            x="16"
            y={72 + i * 22}
            fontFamily={font}
            fontSize="18"
            fontWeight="700"
            fill={sketch.ink}
          >
            {line.length > 14 ? `${line.slice(0, 13)}…` : line}
          </text>
        ))}
        <rect x="16" y={84 + lines.length * 22} width="120" height="4" rx="2" {...faint} />
        <rect x="16" y={94 + lines.length * 22} width="90" height="4" rx="2" {...faint} />
        <rect
          x="16"
          y={110 + lines.length * 22}
          width="64"
          height="16"
          rx="5"
          fill={sketch.accent}
        />
        <rect
          x="16"
          y={140 + lines.length * 22}
          width="148"
          height="96"
          rx="8"
          fill={`url(#g${id})`}
        />
        <rect x="16" y={244 + lines.length * 22} width="148" height="22" rx="5" fill={soft} />
      </svg>
    );
  return (
    <svg
      className="oks-sketch"
      data-size={size}
      data-shape="wide"
      viewBox="0 0 320 200"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={soft} />
          <stop offset="1" stopColor={deep} />
        </linearGradient>
      </defs>
      <rect width="320" height="200" rx="10" fill={sketch.ground} />
      <text x="22" y="28" fontFamily={font} fontSize="11" fontWeight="700" fill={sketch.ink}>
        {name}
      </text>
      {[0, 1, 2].map((n) => (
        <rect
          key={n}
          x={192 + n * 24}
          y="22"
          width="16"
          height="3"
          rx="1.5"
          fill={sketch.ink}
          opacity="0.35"
        />
      ))}
      <rect x="262" y="17" width="36" height="13" rx="4" fill={sketch.accent} />
      {lines.map((line, i) => (
        <text
          key={i}
          x="22"
          y={70 + i * 21}
          fontFamily={font}
          fontSize="18"
          fontWeight="700"
          fill={sketch.ink}
        >
          {line}
        </text>
      ))}
      <rect x="22" y={80 + lines.length * 21 - 21} width="120" height="4" rx="2" {...faint} />
      <rect x="22" y={90 + lines.length * 21 - 21} width="88" height="4" rx="2" {...faint} />
      <rect
        x="22"
        y={104 + lines.length * 21 - 21}
        width="54"
        height="14"
        rx="4"
        fill={sketch.accent}
      />
      <rect x="170" y="46" width="128" height="88" rx="8" fill={`url(#g${id})`} />
      {[0, 1, 2].map((n) => (
        <g key={n}>
          <rect x={22 + n * 94} y="150" width="82" height="22" rx="4" fill={soft} />
          <rect x={22 + n * 94} y="178" width="82" height="2.5" rx="1.25" {...faint} />
          <rect x={22 + n * 94} y="185" width="50" height="2.5" rx="1.25" {...faint} />
        </g>
      ))}
    </svg>
  );
}
