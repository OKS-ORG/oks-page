// The small icons of the admin menu: plain outlines on a 24 x 24 grid, drawn in the colour of the text, so light, dark and a brand
// colour all work. A menu entry without an icon here shows its first letter, as before.
import type { ReactNode } from "react";

const PATHS: Record<string, string> = {
  home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  pages: "M6 3h9l4 4v14H6z M14 3v5h5",
  posts: "M4 5h16M4 10h16M4 15h10M4 20h7",
  "posts-menu": "M4 5h16M4 10h16M4 15h10M4 20h7",
  content: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  comments: "M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5",
  taxonomies: "M3 12V4h8l10 10-8 8zM7.5 8.5h.01",
  menus: "M4 6h16M4 12h16M4 18h10",
  media: "M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6",
  users: "M16 19v-1a4 4 0 0 0-8 0v1 M12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  tools: "M4 7h10 M18 7h2 M4 17h2 M10 17h10 M14 5v4 M6 15v4",
  plugins: "M9 3v4M15 3v4 M6 7h12v5a6 6 0 0 1-12 0z M12 18v3",
  publish: "M12 19V5 M6 11l6-6 6 6",
  statistics: "M5 20V10M12 20V4M19 20v-7",
  handoff: "M9 6h11M9 12h11M9 18h11M4 6l1.2 1.2L7 5M4 12l1.2 1.2L7 11M4 18l1.2 1.2L7 17",
  collect: "M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5",
  backups: "M4 7h16v4H4zM6 11v9h12v-9M10 15h4",
  updates: "M20 12a8 8 0 1 0-3 6.2M20 5v5h-5",
  health: "M3 12h4l2-6 4 12 2-6h6",
  connector:
    "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  agency: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  "privacy-requests": "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  themes:
    "M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 0 0 3-3 9 9 0 0 0-8-11z M7.5 11.5h.01 M10.5 7.5h.01 M15.5 8.5h.01",
  design: "M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 0 0 3-3 9 9 0 0 0-8-11z",
  "tools-menu": "M14 6l4 4-9 9H5v-4z",
};

/** The icon of a menu entry, or undefined (the menu then shows the first letter). */
export function navIcon(key: string): ReactNode | undefined {
  const d = PATHS[key];
  if (!d) return undefined;
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
