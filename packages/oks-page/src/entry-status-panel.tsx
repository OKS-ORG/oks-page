"use client";
// The Publishing section of the editors' right panel (page-editor.html): the status, the day it went live, who can see
// it (Public or Private, the founder's choice of 30 November 2026) and, for a draft, when it goes live. The choices take
// effect with the buttons of the top bar.
import { Button, SegmentedControl, TextField } from "oks-ui";
import { PersonAvatar } from "./person-face";
import { useEffect, useState } from "react";
import { EditorIcon } from "./editor-icons";
import { statusWord, type EntryStatus, type Visibility } from "./editor-words";
import { useInBrowser } from "./time-format";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

export function EntryStatusPanel({
  saved,
  canPublish,
  liveEdit,
  visibility,
  onVisibility,
  publishAt,
  onPublishAt,
  timeZone,
  publishedAt,
  author,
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
  /** When it first went live (ISO time), or null. */
  publishedAt: string | null;
  /** Who wrote it, shown after Who can see it as the post board draws it. */
  author?: string | null;
}) {
  const [timed, setChoosing] = useState(saved === "scheduled");
  // After a save the box shows only for a page that is scheduled.
  useEffect(() => setChoosing(saved === "scheduled"), [saved]);
  const inBrowser = useInBrowser();
  // A page that is live (for everyone or for the team) cannot be scheduled.
  const canSchedule =
    canPublish && saved !== "published" && saved !== "private" && visibility === "public";
  const live = saved === "published" || saved === "private";
  // "6 Dec 2026", in the site's time zone (or, without one, once the browser knows its own).
  const day =
    publishedAt && live && (timeZone || inBrowser)
      ? new Intl.DateTimeFormat("en-GB", {
          dateStyle: "medium",
          ...(timeZone ? { timeZone } : {}),
        }).format(Date.parse(publishedAt))
      : "";
  return (
    <section className="oks-side-card" aria-labelledby="status-heading">
      <h2 id="status-heading">Publishing</h2>
      {liveEdit ? (
        <p className="oks-side-quiet-note">
          <strong>This page is live.</strong> When you save, your changes go live at once, and the
          people who look after the site are told. They can put the earlier version back.
        </p>
      ) : null}
      <dl className="oks-facts">
        <div>
          <dt>Status</dt>
          <dd>
            <span className="oks-side-dot" data-status={saved} aria-hidden="true" />
            {statusWord(saved)}
          </dd>
        </div>
        {day ? (
          <div>
            <dt>Published</dt>
            <dd>{day}</dd>
          </div>
        ) : null}
        {canSchedule ? (
          <div>
            <dt>Goes live</dt>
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
        ) : null}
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
      <span className="oks-side-label" id="who-can-see">
        Who can see it
      </span>
      {canPublish ? (
        <SegmentedControl
          className="oks-side-who"
          aria-label="Who can see it"
          fullWidth
          options={[
            { value: "public", label: "Public", icon: <EditorIcon name="world" /> },
            { value: "private", label: "Private", icon: <EditorIcon name="lock" /> },
          ]}
          value={visibility}
          onChange={(value) => onVisibility(value as Visibility)}
        />
      ) : (
        <p className="oks-side-value" aria-labelledby="who-can-see">
          {saved === "private" ? "Private: only signed-in people of your team" : "Public"}
        </p>
      )}
      {visibility === "private" && canPublish ? (
        <p className="oks-side-quiet-note">
          Only signed-in people whose role may read private pages can open it. It stays out of
          menus, search and the sitemap.
        </p>
      ) : null}
      {!canPublish && !liveEdit ? (
        <p className="oks-side-quiet-note">An editor looks at it and publishes it.</p>
      ) : null}
      {author ? (
        <dl className="oks-facts oks-facts-after">
          <div>
            <dt>Author</dt>
            <dd className="oks-side-author">
              <PersonAvatar size="sm" name={author} fallback={initials(author)} color="primary" />
              {author}
            </dd>
          </div>
        </dl>
      ) : null}
    </section>
  );
}
