// Small pieces the sign-in and password reset screens share, drawn as the board shows them (Batch 9, step 297): a round
// picture on top, a grey note with an "i", and a link back to sign in with an arrow.
import type { ReactNode } from "react";

export const ICONS = {
  key: "M3 21v-3l7.6-7.6a5 5 0 1 1 3 3L12 15h-2v2H8v2H6l-1 2z M16.5 7.5h.01",
  mail: "M4 6h16v12H4z M4 7l8 6 8-6",
  check: "M5 12.5l4.5 4.5L19 7.5",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 11v5 M12 8h.01",
  back: "M19 12H5 M11 6l-6 6 6 6",
  forward: "M5 12h14 M13 6l6 6-6 6",
  fingerprint:
    "M12 11v3a8 8 0 0 1-1 4 M8 11a4 4 0 0 1 8 0v1a11 11 0 0 1-.6 3.6 M5 10a7 7 0 0 1 14 0v2 M17 19a12 12 0 0 0 1-3",
  linkMail: "M9 7h11v10H9z M9 8l5.5 4L20 8 M3 9h3 M4 12h2 M3 15h3",
  userAdd: "M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M3 21a7 7 0 0 1 12-5 M19 14v6 M16 17h6",
  sent: "M4 6h16v8 M4 6v12h9 M4 7l8 6 8-6 M16 19h6 M19 16l3 3-3 3",
  mailLine: "M4 6h16v12H4z M4 7l8 6 8-6",
  lockLine: "M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M5 21a7 7 0 0 1 14 0",
  ok: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M8.5 12.5l2.5 2.5 4.5-5",
  warn: "M12 3l9 16H3z M12 10v4 M12 17h.01",
  question:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5v.2 M12 17h.01",
  shieldAlert: "M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z M12 8v4 M12 15h.01",
  linkOff:
    "M9 15l6-6 M10.5 6.5l1-1a4 4 0 0 1 6 6l-1 1 M13.5 17.5l-1 1a4 4 0 0 1-6-6l1-1 M4 4l16 16",
} as const;

export function Icon({ d, size = 20 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

/** The round picture above a title: green for "done", the accent for "waiting". */
export function EntryHero({
  d,
  tone,
  big,
}: {
  d: string;
  tone: "ok" | "accent" | "warn";
  big?: boolean;
}) {
  return (
    <span className="oks-entry-hero" data-tone={tone} data-big={big ? "true" : undefined}>
      <Icon d={d} size={big ? 40 : 24} />
    </span>
  );
}

/** A grey box with an "i": a short bold line, then a quieter one. */
export function EntryNote({
  title,
  children,
  tone = "grey",
  d = ICONS.info,
}: {
  title: string;
  children: ReactNode;
  /** Grey for a tip, blue for the way forward, amber for "was this not you?". */
  tone?: "grey" | "blue" | "amber";
  d?: string;
}) {
  return (
    <div className="oks-entry-info" data-tone={tone}>
      <Icon d={d} size={18} />
      <div>
        <strong>{title}</strong>
        <span>{children}</span>
      </div>
    </div>
  );
}

/** "Back to sign in", centred, with an arrow. */
export function BackToSignIn() {
  return (
    <p className="oks-entry-back">
      <a href="/admin/login">
        <Icon d={ICONS.back} size={16} />
        Back to sign in
      </a>
    </p>
  );
}
