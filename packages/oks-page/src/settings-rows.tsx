"use client";
// The rows of a settings screen, drawn as the boards show: a card with a title, one row for each setting (its name and help on
// the left, the control on the right), and a bar at the foot that says whether anything is unsaved.
import { Button, Chip } from "oks-ui";
import { useEffect, type ReactNode } from "react";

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
      {children}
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
        {help ? <p {...(helpId ? { id: helpId } : {})}>{help}</p> : null}
      </div>
      <div className="oks-set-control">{children}</div>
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
        {changes > 0 ? `You have ${changes} unsaved ${changes === 1 ? "change" : "changes"}` : note}
      </p>
      {unsaved ? (
        <div className="oks-save-actions">
          <Button variant="bordered" isDisabled={saving} onPress={onDiscard}>
            Discard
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

/** Leaving with changes that were not saved asks first. */
export function useLeaveWarning(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);
}
