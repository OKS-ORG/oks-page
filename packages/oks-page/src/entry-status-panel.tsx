"use client";
// The first rows of the editors' right panel, as the board words them: who may see it ("Visible to": Everyone or Your
// team) and when it goes live ("Publish": Right away or at a time). The choices take effect with the buttons of the top bar.
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, TextField } from "oks-ui";
import { useEffect, useState } from "react";
import { statusWord, type EntryStatus, type Visibility } from "./editor-words";

const VISIBILITY: { value: Visibility; label: string }[] = [
  { value: "public", label: "Everyone" },
  { value: "private", label: "Only your team" },
];

export function EntryStatusPanel({
  saved,
  canPublish,
  liveEdit,
  visibility,
  onVisibility,
  publishAt,
  onPublishAt,
  timeZone,
}: {
  saved: EntryStatus;
  canPublish: boolean;
  liveEdit: boolean;
  visibility: Visibility;
  onVisibility: (next: Visibility) => void;
  /** The chosen time as the value of a date-and-time box, or "" for now. */
  publishAt: string;
  onPublishAt: (next: string) => void;
  timeZone: string | null;
}) {
  const [timed, setChoosing] = useState(saved === "scheduled");
  // After a save the box shows only for a page that is scheduled.
  useEffect(() => setChoosing(saved === "scheduled"), [saved]);
  // The menu is drawn inside the admin, so the look's colours and font reach it.
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => setHost(document.querySelector(".oks-admin")), []);
  // A page that is live (for everyone or for the team) cannot be scheduled.
  const canSchedule =
    canPublish && saved !== "published" && saved !== "private" && visibility === "public";
  return (
    <section className="oks-side-card" aria-labelledby="status-heading">
      <h2 id="status-heading" className="oks-sr-only">
        Visibility and publishing
      </h2>
      {liveEdit ? (
        <p>
          <strong>This page is live.</strong> When you save, your changes go live at once, and the
          people who look after the site are told. They can put the earlier version back.
        </p>
      ) : null}
      <dl className="oks-facts">
        <div>
          <dt>Visible to</dt>
          <dd>
            {canPublish ? (
              <Dropdown placement="bottom-end" {...(host ? { portalContainer: host } : {})}>
                <DropdownTrigger>
                  <Button
                    variant="link"
                    aria-label={`Visible to: ${visibility === "private" ? "Only your team" : "Everyone"}`}
                  >
                    {visibility === "private" ? "Your team" : "Everyone"}
                  </Button>
                </DropdownTrigger>
                <DropdownMenu
                  aria-label="Visible to"
                  selectionMode="single"
                  selectedKeys={[visibility]}
                >
                  {VISIBILITY.map((v) => (
                    <DropdownItem key={v.value} onAction={() => onVisibility(v.value)}>
                      {v.label}
                    </DropdownItem>
                  ))}
                </DropdownMenu>
              </Dropdown>
            ) : saved === "private" ? (
              "Your team"
            ) : (
              "Everyone"
            )}
          </dd>
        </div>
        {canSchedule ? (
          <div>
            <dt>Publish</dt>
            <dd>
              <Button
                variant="link"
                aria-label={timed ? "Publish now instead" : "Publish: now. Choose a time"}
                onPress={() => {
                  setChoosing(!timed);
                  if (timed) onPublishAt("");
                }}
              >
                {timed ? "Right away instead" : "Right away"}
              </Button>
            </dd>
          </div>
        ) : (
          <div>
            <dt>Publish</dt>
            <dd>{statusWord(saved)}</dd>
          </div>
        )}
      </dl>
      {canSchedule && timed ? (
        <TextField
          id="scheduled-at"
          name="scheduledAt"
          type="datetime-local"
          label="Publish at"
          description={`${
            timeZone ? `The time in ${timeZone.replace(/_/g, " ")}.` : "The time on your own clock."
          } The page goes live then, with your permission.`}
          value={publishAt}
          onChange={onPublishAt}
        />
      ) : null}
      {!canPublish && !liveEdit ? <p>An editor looks at it and publishes it.</p> : null}
    </section>
  );
}
