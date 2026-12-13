"use client";
// The rows of a settings screen, drawn as the boards show (settings-general.html): a card with its title and line on the left
// and its settings on the right, each one its name, the control and a help line under it, and a bar at the foot that says
// whether anything is unsaved.
import { Button, Chip } from "oks-ui";
import type { ReactNode } from "react";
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
  return (
    <div className="oks-set-card">
      <div className="oks-set-head">
        <h2 {...(titleId ? { id: titleId } : {})}>{title}</h2>
        {line ? <p>{line}</p> : null}
      </div>
      {children ? <div className="oks-set-rows">{children}</div> : null}
    </div>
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
