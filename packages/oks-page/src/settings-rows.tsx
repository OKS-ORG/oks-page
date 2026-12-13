"use client";
// The rows of a settings screen, drawn as the boards show (settings-general.html): a card with its title and line on the left
// and its settings on the right, each one its name, the control and a help line under it, and a bar at the foot that says
// whether anything is unsaved.
import { Button, Chip } from "oks-ui";
import { useState, type ReactNode } from "react";
import { useLeaveGuard } from "./admin-navigation";

export function SettingsCard({
  title,
  titleId,
  line,
  children,
}: {
  title: string;
  titleId?: string;
  line?: string;
  /** The rows; a card may say something with its heading line alone. */
  children?: ReactNode;
}) {
  const inside = (
    <>
      <div className="oks-set-head">
        <h2 {...(titleId ? { id: titleId } : {})}>{title}</h2>
        {line ? <p>{line}</p> : null}
      </div>
      {children ? <div className="oks-set-rows">{children}</div> : null}
    </>
  );
  // With a title id the card is a named region (Your account's cards), so a screen reader can jump to it.
  return titleId ? (
    <section className="oks-set-card" aria-labelledby={titleId}>
      {inside}
    </section>
  ) : (
    <div className="oks-set-card">{inside}</div>
  );
}

export function SettingRow({
  label,
  htmlFor,
  help,
  helpId,
  changed,
  read,
  group,
  children,
}: {
  /** A name for the row as a whole, for a row of a list that is acted on (a licence key). */
  group?: string;
  /** The name is something to read (a cookie, a value that is only shown), not the name of a group. */
  read?: boolean;
  /** The setting differs from what is saved: it is marked "Changed". */
  changed?: boolean;
  label: string;
  /** The control the name belongs to; leave out for a group, which names itself. */
  htmlFor?: string;
  help?: ReactNode;
  helpId?: string;
  children: ReactNode;
}) {
  return (
    <div className="oks-set-row" {...(group ? { role: "group", "aria-label": group } : {})}>
      <div className="oks-set-label">
        {htmlFor ? (
          <label htmlFor={htmlFor}>{label}</label>
        ) : (
          <span {...(read ? {} : { "aria-hidden": true })}>{label}</span>
        )}
        {changed ? (
          <Chip size="sm" variant="soft" color="warning" className="oks-set-changed">
            Changed
          </Chip>
        ) : null}
      </div>
      <div className="oks-set-control">{children}</div>
      {help ? (
        <p className="oks-set-help" {...(helpId ? { id: helpId } : {})}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The foot of a settings screen (the approved design): a dark bar that comes up while something is unsaved, with how much it
 * is and the buttons that save it or throw it away. After a save it says what happened; with nothing to say it takes no room.
 */
export function ChangesBar({
  changes,
  note,
  saving,
  onSave,
  onDiscard,
}: {
  /** What saves, on a screen that is not one form; without it the button submits the form around it. */
  onSave?: () => void;
  changes: number;
  /** What the last save said; shown while nothing is unsaved. */
  note: string;
  saving: boolean;
  onDiscard: () => void;
}) {
  const unsaved = changes > 0 || saving;
  return (
    <div className="oks-save-bar" data-state={unsaved ? "unsaved" : note ? "said" : "clean"}>
      <p role="status">
        {changes > 0 ? `${changes} ${changes === 1 ? "change" : "changes"} not saved` : note}
      </p>
      {unsaved ? (
        <div className="oks-save-actions">
          <Button variant="bordered" isDisabled={saving} onPress={onDiscard}>
            Undo changes
          </Button>
          <Button
            color="primary"
            type={onSave ? "button" : "submit"}
            {...(onSave ? { onPress: onSave } : {})}
            isDisabled={saving}
          >
            Save changes
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** An on/off setting as the boards draw it: a bordered box with its name and line, and the switch at the right. */
export function SwitchRow({
  label,
  htmlFor,
  help,
  helpId,
  changed,
  children,
}: {
  label: string;
  htmlFor: string;
  help?: ReactNode;
  helpId?: string;
  changed?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="oks-set-switch">
      <div className="oks-set-switch-words">
        <label htmlFor={htmlFor}>{label}</label>
        {changed ? (
          <Chip size="sm" variant="soft" color="warning" className="oks-set-changed">
            Changed
          </Chip>
        ) : null}
        {help ? <p {...(helpId ? { id: helpId } : {})}>{help}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** A choice drawn as the boards draw it: its name, and a short line under it. */
export function choice(name: ReactNode, line: string): ReactNode {
  return (
    <span className="oks-set-choice">
      <b>{name}</b>
      <span>{line}</span>
    </span>
  );
}

/** Leaving with changes that were not saved asks first. */
export function useLeaveWarning(unsaved: boolean) {
  useLeaveGuard(unsaved);
}

/**
 * A short list in a card, a page at a time (the boards): "‹ Previous · Page 1 of 3 · Next ›" under it, at every width.
 * `children` draws the rows of the page it is given.
 */
export function PagedList<T>({
  items,
  per = 5,
  label,
  children,
}: {
  items: T[];
  per?: number;
  /** The name of the list, for people who hear the screen. */
  label: string;
  children: (shown: T[]) => ReactNode;
}) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / per));
  const at = Math.min(page, pages);
  return (
    <div className="oks-set-list">
      <ul aria-label={label}>{children(items.slice((at - 1) * per, at * per))}</ul>
      {pages > 1 ? (
        <nav className="oks-set-pages" aria-label={`Pages of ${label.toLowerCase()}`}>
          <Button variant="ghost" size="sm" isDisabled={at === 1} onPress={() => setPage(at - 1)}>
            ‹ Previous
          </Button>
          <span>{`Page ${at} of ${pages}`}</span>
          <Button
            variant="ghost"
            size="sm"
            isDisabled={at === pages}
            onPress={() => setPage(at + 1)}
          >
            Next ›
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

/** One row of a `PagedList`: a round mark, its name and line, and what is at its end. */
export function ListRow({
  mark,
  tone,
  name,
  line,
  end,
  data,
}: {
  mark?: ReactNode;
  tone?: "success" | "warning" | "danger" | "neutral";
  name: ReactNode;
  line?: ReactNode;
  end?: ReactNode;
  /** Data attributes for the row, such as data-health (named without the data- part). */
  data?: Record<string, string>;
}) {
  const attrs = Object.fromEntries(
    Object.entries(data ?? {}).map(([key, value]) => [`data-${key}`, value]),
  );
  return (
    <li className="oks-set-item" {...attrs}>
      {mark ? (
        <span className="oks-set-mark" data-tone={tone ?? "neutral"} aria-hidden="true">
          {mark}
        </span>
      ) : null}
      <span className="oks-set-item-words">
        <b>{name}</b>
        {line ? <span>{line}</span> : null}
      </span>
      {end ? <span className="oks-set-item-end">{end}</span> : null}
    </li>
  );
}

/** The marks of the boards' rows, drawn as the admin's icons are (24 × 24, a 2 px line). */
export const MARKS = {
  pencil: (
    <svg viewBox="0 0 24 24">
      <path d="M4 20h4L18.5 9.5a2.8 2.8 0 0 0-4-4L4 16v4M13.5 6.5l4 4" />
    </svg>
  ),
  lock: (
    <svg viewBox="0 0 24 24">
      <path d="M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM8 11V7a4 4 0 0 1 8 0v4M12 16v1" />
    </svg>
  ),
  plug: (
    <svg viewBox="0 0 24 24">
      <path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" />
    </svg>
  ),
  people: (
    <svg viewBox="0 0 24 24">
      <path d="M9 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.1a4 4 0 0 1 0 7.8M21 21v-2a4 4 0 0 0-3-3.9" />
    </svg>
  ),
  data: (
    <svg viewBox="0 0 24 24">
      <path d="M4 6c0 1.7 3.6 3 8 3s8-1.3 8-3s-3.6-3-8-3s-8 1.3-8 3M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
    </svg>
  ),
  history: (
    <svg viewBox="0 0 24 24">
      <path d="M12 8v4l2 2M3.05 11a9 9 0 1 1 .5 4M3 20v-5h5" />
    </svg>
  ),
  chevron: (
    <svg viewBox="0 0 24 24">
      <path d="M9 6l6 6l-6 6" />
    </svg>
  ),
  ok: (
    <svg viewBox="0 0 24 24">
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9 12l2 2l4-4" />
    </svg>
  ),
  warn: (
    <svg viewBox="0 0 24 24">
      <path d="M12 9v4M10.4 3.9L2.6 17.5a1.8 1.8 0 0 0 1.6 2.6h15.6a1.8 1.8 0 0 0 1.6-2.6L13.6 3.9a1.8 1.8 0 0 0-3.2 0zM12 16.5v.01" />
    </svg>
  ),
  no: (
    <svg viewBox="0 0 24 24">
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M10 10l4 4m0-4l-4 4" />
    </svg>
  ),
  wait: (
    <svg viewBox="0 0 24 24">
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 3" />
    </svg>
  ),
  cookie: (
    <svg viewBox="0 0 24 24">
      <path d="M12 3a9 9 0 1 0 9 9a3 3 0 0 1-3.5-3A3 3 0 0 1 14 5.5A3 3 0 0 1 12 3zM8.5 13.5v.01M15 15v.01M11 17v.01M9 9.5v.01" />
    </svg>
  ),
  world: (
    <svg viewBox="0 0 24 24">
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18" />
    </svg>
  ),
  clock: (
    <svg viewBox="0 0 24 24">
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 3" />
    </svg>
  ),
  form: (
    <svg viewBox="0 0 24 24">
      <path d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 9h8M8 13h8M8 17h5" />
    </svg>
  ),
  trash: (
    <svg viewBox="0 0 24 24">
      <path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
    </svg>
  ),
  chat: (
    <svg viewBox="0 0 24 24">
      <path d="M3 20l1.3-3.9A8 8 0 1 1 7.7 19L3 20" />
    </svg>
  ),
  card: (
    <svg viewBox="0 0 24 24">
      <path d="M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 9h4v4H7zM14 9h3M14 13h3M7 16h10" />
    </svg>
  ),
  person: (
    <svg viewBox="0 0 24 24">
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7.5v.01M8 10l4 1l4-1M12 11v3l-2 3m2-3l2 3" />
    </svg>
  ),
  inbox: (
    <svg viewBox="0 0 24 24">
      <path d="M4 4h16v16H4zM4 13h4l2 3h4l2-3h4" />
    </svg>
  ),
  mail: (
    <svg viewBox="0 0 24 24">
      <path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l9 6l9-6" />
    </svg>
  ),
  key: (
    <svg viewBox="0 0 24 24">
      <path d="M8 15a4 4 0 1 0 0-8a4 4 0 0 0 0 8M11 11h10M17 11v3M20 11v2" />
    </svg>
  ),
  mailCheck: (
    <svg viewBox="0 0 24 24">
      <path d="M12 19H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 7l9 6l9-6M15 19l2 2l4-4" />
    </svg>
  ),
  download: (
    <svg viewBox="0 0 24 24">
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M7 11l5 5l5-5M12 4v12" />
    </svg>
  ),
  upload: (
    <svg viewBox="0 0 24 24">
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2M7 9l5-5l5 5M12 4v12" />
    </svg>
  ),
  box: (
    <svg viewBox="0 0 24 24">
      <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3M12 12l8-4.5M12 12v9M12 12L4 7.5" />
    </svg>
  ),
  file: (
    <svg viewBox="0 0 24 24">
      <path d="M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h6" />
    </svg>
  ),
  server: (
    <svg viewBox="0 0 24 24">
      <path d="M3 7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 15a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM7 8v.01M7 16v.01" />
    </svg>
  ),
  folder: (
    <svg viewBox="0 0 24 24">
      <path d="M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2" />
    </svg>
  ),
  terminal: (
    <svg viewBox="0 0 24 24">
      <path d="M5 7l5 5l-5 5M12 19h7" />
    </svg>
  ),
  link: (
    <svg viewBox="0 0 24 24">
      <path d="M9 15l6-6M11 6l.5-.5a5 5 0 0 1 7 7l-.5.5M13 18l-.4.5a5 5 0 0 1-7.1-7l.5-.5" />
    </svg>
  ),
  list: (
    <svg viewBox="0 0 24 24">
      <path d="M9 6h11M9 12h11M9 18h11M4 6l1.2 1.2L7 5M4 12l1.2 1.2L7 11M4 18l1.2 1.2L7 17" />
    </svg>
  ),
  arrow: (
    <svg viewBox="0 0 24 24">
      <path d="M9 6l6 6l-6 6" />
    </svg>
  ),
  image: (
    <svg viewBox="0 0 24 24">
      <path d="M15 8h.01M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 16l5-5c.9-.9 2.1-.9 3 0l5 5M14 14l1-1c.9-.9 2.1-.9 3 0l3 3" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 24 24">
      <path d="M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0M21 21l-6-6" />
    </svg>
  ),
  redirect: (
    <svg viewBox="0 0 24 24">
      <path d="M3 7h11a4 4 0 0 1 0 8H6M10 11l-4 4l4 4" />
    </svg>
  ),
  screen: (
    <svg viewBox="0 0 24 24">
      <path d="M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM7 20h10M9 16v4M15 16v4" />
    </svg>
  ),
  brand: (
    <svg viewBox="0 0 24 24">
      <path d="M3 21v-4a4 4 0 1 1 4 4zM21 3A16 16 0 0 0 8.2 13.2M21 3a16 16 0 0 1-10.2 12.8M10.6 9a9 9 0 0 1 4.4 4.4" />
    </svg>
  ),
  pause: (
    <svg viewBox="0 0 24 24">
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M10 9v6M14 9v6" />
    </svg>
  ),
};
