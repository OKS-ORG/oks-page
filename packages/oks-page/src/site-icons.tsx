// Small line icons for the website's header (step 341): search, the menu button, and the light or dark switch. Drawn
// in the text's own color, so every theme colors them with its links. Hidden from screen readers: the control around
// each one carries its name.
const BASE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  viewBox: "0 0 24 24",
  "aria-hidden": true,
  focusable: false,
};

export function SearchIcon() {
  return (
    <svg width="18" height="18" {...BASE}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function MenuIcon() {
  return (
    <svg width="22" height="22" {...BASE}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

export function MoonIcon() {
  return (
    <svg width="17" height="17" {...BASE}>
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  );
}

export function SunIcon() {
  return (
    <svg width="18" height="18" {...BASE}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}
