// Small pieces the sign-in and password reset screens share, drawn as the board shows them (Batch 9, step 297): a round
// picture on top, a grey note with an "i", and a link back to sign in with an arrow.
import type { ReactNode } from "react";

export const ICONS = {
  key: "M3 21v-3l7.6-7.6a5 5 0 1 1 3 3L12 15h-2v2H8v2H6l-1 2z M16.5 7.5h.01",
  mail: "M4 6h16v12H4z M4 7l8 6 8-6",
  check: "M5 12.5l4.5 4.5L19 7.5",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 11v5 M12 8h.01",
  back: "M19 12H5 M11 6l-6 6 6 6",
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
export function EntryHero({ d, tone, big }: { d: string; tone: "ok" | "accent"; big?: boolean }) {
  return (
    <span className="oks-entry-hero" data-tone={tone} data-big={big ? "true" : undefined}>
      <Icon d={d} size={big ? 40 : 24} />
    </span>
  );
}

/** A grey box with an "i": a short bold line, then a quieter one. */
export function EntryNote({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="oks-entry-info">
      <Icon d={ICONS.info} />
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
