// The small icons of the admin menu, in the shapes of the approved design: plain outlines on a 24 x 24 grid, drawn in the colour of the text, so light, dark and a brand
// colour all work. A menu entry without an icon here shows its first letter, as before.
import type { ReactNode } from "react";

const PATHS: Record<string, string> = {
  home: "M5 4h4a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M5 16h4a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1M15 12h4a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1M15 4h4a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1",
  pages:
    "M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 9h1M9 13h6M9 17h6",
  posts: "M4 20h4L18.5 9.5a2.83 2.83 0 0 0-4-4L4 16v4M13.5 6.5l4 4",
  "posts-menu": "M4 5h16M4 10h16M4 15h10M4 20h7",
  content: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5",
  comments:
    "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 13h3l3 3h4l3-3h3",
  taxonomies: "M3 12V4h8l10 10-8 8zM7.5 8.5h.01",
  menus: "M4 6h16M4 12h16M4 18h10",
  media:
    "M15 8h.01M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 16l5-5c.93-.9 2.07-.9 3 0l5 5M14 14l1-1c.93-.9 2.07-.9 3 0l3 3",
  users:
    "M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.1a4 4 0 0 1 0 7.8M21 21v-2a4 4 0 0 0-3-3.9",
  tools: "M4 7h10 M18 7h2 M4 17h2 M10 17h10 M14 5v4 M6 15v4",
  plugins:
    "M9.8 6l8.2 8.2l-2 2.1a5.8 5.8 0 1 1-8.2-8.2l2-2.1zM4 20l3.5-3.5M15 4l-3.5 3.5M20 9l-3.5 3.5",
  publish: "M12 19V5 M6 11l6-6 6 6",
  statistics:
    "M3 13a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM15 9a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM9 5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM4 20h14",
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
    "M10.3 4.3c.4-1.8 2.9-1.8 3.4 0a1.7 1.7 0 0 0 2.5 1.1c1.6-.9 3.3.8 2.4 2.4a1.7 1.7 0 0 0 1.1 2.5c1.8.4 1.8 2.9 0 3.4a1.7 1.7 0 0 0-1.1 2.5c.9 1.6-.8 3.3-2.4 2.4a1.7 1.7 0 0 0-2.5 1.1c-.4 1.8-2.9 1.8-3.4 0a1.7 1.7 0 0 0-2.5-1.1c-1.6.9-3.3-.8-2.4-2.4a1.7 1.7 0 0 0-1.1-2.5c-1.8-.4-1.8-2.9 0-3.4a1.7 1.7 0 0 0 1.1-2.5c-.9-1.6.8-3.3 2.4-2.4c1 .6 2.3.1 2.5-1.1zM9 12a3 3 0 1 0 6 0a3 3 0 0 0-6 0",
  themes:
    "M12 21a9 9 0 0 1 0-18c4.97 0 9 3.58 9 8a5 5 0 0 1-5 5h-2.5a1.5 1.5 0 0 0-1 2.6a1.3 1.3 0 0 1-.5 2.4M8.5 10.5h.01M12.5 7.5h.01M16.5 10.5h.01",
  design:
    "M12 21a9 9 0 0 1 0-18c4.97 0 9 3.58 9 8a5 5 0 0 1-5 5h-2.5a1.5 1.5 0 0 0-1 2.6a1.3 1.3 0 0 1-.5 2.4M8.5 10.5h.01M12.5 7.5h.01M16.5 10.5h.01",
  "tools-menu": "M14 6l4 4-9 9H5v-4z",
};

/** The icon of a menu entry, or undefined (the menu then shows the first letter). */
/** A content type the site made: a stack of cards (one shape for every type; the board's cake is only Rosa's example). */
const TYPE_PATH =
  "M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM7 3h10M8 11h8M8 15h5";

export function navIcon(key: string): ReactNode | undefined {
  const d = key.startsWith("type:") ? TYPE_PATH : PATHS[key];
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
