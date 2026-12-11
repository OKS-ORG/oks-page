"use client";
// The Upload files window (media-upload.html, approved 10 Dec 2026): the folder the files go into, a place to drop them
// or choose them, one row for each file (uploaded, a bar while it goes up, waiting, or not uploaded and why), what
// happens to photo details, and a foot that counts them. On a phone the admin's windows are sheets from the bottom.
import { Modal } from "@oks-page/admin";
import { Button, DropZone, FileButton, Progress, SelectField } from "oks-ui";
import { MediaIcon, type MediaIconName } from "./media-icons";
import { ACCEPT, sizeWords } from "./media-words";
import type { UploadNote } from "./use-library";

/** The kinds the library takes, as people know them (the same list as ACCEPT). */
const KINDS_LINE = "JPG, PNG, GIF, WebP, AVIF, SVG, PDF, MP4 and MP3";
/** The same, short enough for one line on a phone. */
const KINDS_SHORT = "Pictures, PDF, MP4 and MP3";

/** The mark of a row, from the file's name. */
function markOf(name: string): MediaIconName {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (["jpg", "jpeg", "png", "gif", "webp", "avif", "svg"].includes(ext)) return "image";
  if (["mp4", "mov", "webm", "m4v"].includes(ext)) return "film";
  if (["mp3", "wav", "m4a", "ogg"].includes(ext)) return "sound";
  return "document";
}

/** "1 of 3 uploaded · 1 not uploaded". */
export function uploadCount(uploads: Pick<UploadNote, "state">[]): string {
  const failed = uploads.filter((u) => u.state === "failed").length;
  const done = uploads.filter((u) => u.state === "done").length;
  const line = `${done} of ${uploads.length - failed} uploaded`;
  return failed > 0 ? `${line} · ${failed} not uploaded` : line;
}

export interface UploadWindowProps {
  isOpen: boolean;
  onClose: () => void;
  folders: { id: string; name: string }[];
  /** The folder the files go into ("" for none). */
  folder: string;
  onFolder: (id: string) => void;
  uploads: UploadNote[];
  onFiles: (files: File[]) => void;
  /** Stops one file: the one going up, or a waiting one. */
  onStop: (key: number) => void;
  /** Takes a finished row off the list. */
  onDismiss: (key: number) => void;
  /** The site's limit (Settings › Media). */
  maxMegabytes: number;
  /** Whether photo details (where it was taken, the camera) are kept (Settings › Media). */
  keepMetadata: boolean;
  phone?: boolean;
}

export function UploadWindow({
  isOpen,
  onClose,
  folders,
  folder,
  onFolder,
  uploads,
  onFiles,
  onStop,
  onDismiss,
  maxMegabytes,
  keepMetadata,
  phone = false,
}: UploadWindowProps) {
  const choose = (
    <FileButton
      variant={phone ? "solid" : "link"}
      color="primary"
      className="oks-up-choose"
      {...(phone ? { startContent: <MediaIcon name="image" /> } : {})}
      multiple
      accept={ACCEPT}
      onFiles={onFiles}
      onReject={onFiles}
    >
      {phone ? "Choose files or take a photo" : "choose files"}
    </FileButton>
  );
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Upload files"
      className="oks-up"
      actions={
        <>
          <p className="oks-up-count" role="status">
            {uploads.length > 0 ? uploadCount(uploads) : ""}
          </p>
          <Button color="primary" onPress={onClose}>
            Done
          </Button>
        </>
      }
    >
      <p className="oks-up-lead">Add pictures, documents, videos and sound.</p>
      {folders.length > 0 ? (
        <SelectField
          native
          placeholderOption={null}
          label="Put them in"
          className="oks-up-folder"
          value={folder}
          onChange={(value) => onFolder(String(value))}
          options={[
            { value: "", label: "No folder" },
            ...folders.map((f) => ({ value: f.id, label: f.name })),
          ]}
        />
      ) : null}
      <DropZone
        className="oks-up-drop"
        label="Drop files here to upload them"
        accept={ACCEPT}
        onDropFiles={onFiles}
      >
        <span className="oks-up-drop-mark">
          <MediaIcon name="cloud" />
        </span>
        <p className="oks-up-drop-words">{phone ? choose : <>Drop files here, or {choose}</>}</p>
        <p className="oks-up-drop-hint">{`${phone ? KINDS_SHORT : KINDS_LINE} · up to ${maxMegabytes} MB each`}</p>
      </DropZone>
      {uploads.length > 0 ? (
        <ul className="oks-up-list" aria-label="Uploads">
          {uploads.map((u) => {
            const percent = Math.round(u.progress * 100);
            return (
              <li key={u.key} data-state={u.state}>
                <span className="oks-up-mark">
                  <MediaIcon name={markOf(u.name)} />
                </span>
                <span className="oks-up-words">
                  <span className="oks-up-name">
                    <b>{u.name}</b>
                    <span className="oks-up-size">{sizeWords(u.size)}</span>
                  </span>
                  {u.state === "uploading" ? (
                    <Progress
                      size="sm"
                      className="oks-up-bar"
                      aria-label={`Uploading ${u.name}`}
                      value={percent}
                      maxValue={100}
                    />
                  ) : (
                    <span className="oks-up-state">
                      {u.state === "done"
                        ? "Uploaded"
                        : u.state === "waiting"
                          ? "Waiting"
                          : `Not uploaded: ${u.message ?? "it did not work."}`}
                    </span>
                  )}
                </span>
                {u.state === "uploading" ? (
                  <span className="oks-up-percent">{`${percent}%`}</span>
                ) : null}
                {u.state === "done" ? (
                  <span className="oks-up-done" title="Uploaded">
                    <MediaIcon name="check" />
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    isIconOnly
                    aria-label={
                      u.state === "failed"
                        ? `Take ${u.name} off the list`
                        : `Stop uploading ${u.name}`
                    }
                    onPress={() => (u.state === "failed" ? onDismiss(u.key) : onStop(u.key))}
                  >
                    <MediaIcon name="close" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className="oks-up-privacy">
        <MediaIcon name="shield" />
        <span>
          {phone
            ? keepMetadata
              ? "Photo location and camera details are kept."
              : "Photo location and camera details are removed."
            : keepMetadata
              ? "Photo details, such as where it was taken and the camera, are kept."
              : "Where a photo was taken and camera details are removed before saving."}{" "}
          <a href="/admin/settings/media">{phone ? "Settings" : "Media settings"}</a>
        </span>
      </p>
    </Modal>
  );
}
