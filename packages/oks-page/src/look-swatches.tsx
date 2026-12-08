// The colours of a look, and one colour as a dot: drawn as small pictures, so the colours are data and no inline style
// is needed (HARD UI rule). Used by the setup wizard's Look step and the Appearance screen.
import type { LookColours } from "@oks-page/core/looks";

/** Four overlapping circles: the ground, the card and the accent of the light look, then the dark ground. */
export function LookSwatches({ light, dark }: { light: LookColours; dark: LookColours }) {
  const colours = [light.ground, light.card, light.accent, dark.ground];
  return (
    <svg
      className="oks-look-swatches"
      viewBox="0 0 106 34"
      width="106"
      height="34"
      aria-hidden="true"
    >
      {colours.map((colour, i) => (
        <g key={i}>
          <circle className="oks-look-swatch-ring" cx={17 + i * 24} cy={17} r={17} />
          <circle className="oks-look-swatch" cx={17 + i * 24} cy={17} r={15} fill={colour} />
        </g>
      ))}
    </svg>
  );
}

/** One colour filling a round choice (the Colour choices). */
export function ColourDot({ colour }: { colour: string }) {
  return (
    <svg className="oks-colour-dot" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx={16} cy={16} r={16} fill={colour} />
    </svg>
  );
}
