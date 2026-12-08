"use client";
// One choice drawn as a card; the real radio button inside it is what the keyboard and screen readers use. Used by the setup
// wizard and the Appearance screen.
import type { CSSProperties, ReactNode } from "react";

export function ChoiceCard({
  name,
  value,
  checked,
  onChange,
  children,
  className,
  label,
  style,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  children?: ReactNode;
  /** Another look than the card, such as a colour dot. */
  className?: string;
  /** The name read out when the card shows no words. */
  label?: string;
  style?: CSSProperties;
}) {
  return (
    <label className={className ?? "oks-choice"} data-checked={checked} style={style}>
      <input
        type="radio"
        name={name}
        value={value}
        aria-label={label}
        checked={checked}
        onChange={() => onChange(value)}
      />
      {children}
    </label>
  );
}
