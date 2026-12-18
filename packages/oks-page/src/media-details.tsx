"use client";
// The File details panel on the right of the library (media-library.html; the founder chose a side panel, 30 Nov
// 2026): arrows to the file before and after, the picture with Focus point and Replace on it, its name and facts, the
// description, title and folder (they save by themselves), where it is used, its address with Copy, Download and Delete.
import {
  Accordion,
  AccordionItem,
  Alert,
  Button,
  Card,
  FileButton,
  SelectField,
  TextAreaField,
  TextField,
} from "oks-ui";
import { Modal } from "@oks-page/admin";
import { useEffect, useRef, useState } from "react";
import { announce } from "./admin-notes";
import {
  deleteFile,
  editAddress,
  folderWork,
  loadFile,
  replaceFile,
  saveFile,
  type MediaItem,
  type MediaSummary,
  type UsedBy,
} from "./media-client";
import { MediaIcon } from "./media-icons";
import { ACCEPT, isPicture, kindWord, sizeWords, typeName } from "./media-words";

export interface MediaDetailsProps {
  id: string;
  canDelete: boolean;
  folders: MediaSummary["folders"];
  onClose: () => void;
  /** The file before and after this one in the library, when there is one. */
  onPrevious?: () => void;
  onNext?: () => void;
  /** Called after a save, a move or a delete so the library can refresh. */
  onChanged: (deleted: boolean) => void;
}

type Fields = { alt: string; caption: string; title: string; description: string };

const placeWord = (use: UsedBy): string =>
  use.type === "post" ? "Post" : use.type === "page" ? "Page" : use.type;

export function MediaDetails({
  id,
  canDelete,
  folders,
  onClose,
  onPrevious,
  onNext,
  onChanged,
}: MediaDetailsProps) {
  const [item, setItem] = useState<MediaItem | null>(null);
  const [usedIn, setUsedIn] = useState<UsedBy[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({
    alt: "",
    caption: "",
    title: "",
    description: "",
  });
  const saved = useRef<Fields | null>(null);
  const [note, setNote] = useState("");
  const [focusing, setFocusing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [blockedBy, setBlockedBy] = useState<UsedBy[] | null>(null);
  // Goes up after a replacement: the file is loaded again, but what was typed stays.
  const [version, setVersion] = useState(0);

  // Load the file when another one is picked, and look again while its sizes are being made.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async (first: boolean) => {
      try {
        const got = await loadFile(id);
        if (cancelled) return;
        setItem(got.item);
        setUsedIn(got.usedIn);
        setCanEdit(got.canEdit);
        if (first) {
          const start = {
            alt: got.item.alt,
            caption: got.item.caption,
            title: got.item.title,
            description: got.item.description,
          };
          saved.current = start;
          setFields(start);
        }
        if (got.item.status === "processing") timer = setTimeout(() => void run(false), 1500);
      } catch (error) {
        if (!cancelled) setProblem((error as Error).message);
      }
    };
    if (version === 0) {
      setItem(null);
      setProblem(null);
      setNote("");
      setBlockedBy(null);
      setConfirming(false);
      setFocusing(false);
    }
    void run(version === 0);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [id, version]);

  // Changes save by themselves a moment after the typing stops.
  useEffect(() => {
    const last = saved.current;
    if (!canEdit || !last) return;
    const changed = (Object.keys(fields) as (keyof Fields)[]).some((k) => fields[k] !== last[k]);
    if (!changed) return;
    const timer = setTimeout(() => {
      setNote("Saving…");
      saveFile(id, fields)
        .then(() => {
          saved.current = fields;
          setNote("Saved.");
          onChanged(false);
        })
        .catch((error: Error) => setNote(`Could not save: ${error.message}`));
    }, 700);
    return () => clearTimeout(timer);
  }, [fields, id, canEdit, onChanged]);

  const set = (key: keyof Fields) => (value: string) =>
    setFields((now) => ({ ...now, [key]: value }));

  const icon = (
    name: "left" | "right" | "close",
    label: string,
    press: (() => void) | undefined,
  ) => (
    <Button
      variant="ghost"
      isIconOnly
      size="sm"
      aria-label={label}
      isDisabled={!press}
      {...(press ? { onPress: press } : {})}
    >
      <MediaIcon name={name} />
    </Button>
  );
  const head = (
    <div className="oks-library-panel-head">
      <h2>File details</h2>
      {icon("left", "Previous file", onPrevious)}
      {icon("right", "Next file", onNext)}
      {icon("close", "Close", onClose)}
    </div>
  );
  if (problem || !item)
    return (
      <Card as="section" className="oks-library-panel" aria-label="File details">
        {head}
        {problem ? (
          <Alert color="danger" title="Could not open the file" description={problem} />
        ) : (
          <p role="status">Loading…</p>
        )}
      </Card>
    );

  const isImage = isPicture(item);
  const places = blockedBy ?? usedIn;

  async function move(folderId: string) {
    setNote("Moving…");
    try {
      await folderWork({ move: { ids: [id], folderId: folderId || null } });
      setItem((now) => (now ? { ...now, folderId: folderId || null } : now));
      setNote(folderId ? "Moved to the folder." : "Taken out of its folder.");
      onChanged(false);
    } catch (error) {
      setNote(`Could not move the file: ${(error as Error).message}`);
    }
  }

  async function replace(file: File | undefined) {
    if (!file) return;
    setNote("Replacing the file…");
    try {
      await replaceFile(id, file);
      setNote("The file was replaced. Pages that use it show the new one.");
      setVersion((v) => v + 1);
      onChanged(false);
    } catch (error) {
      setNote(`Could not replace the file: ${(error as Error).message}`);
    }
  }

  /** The spot of the picture that always shows when it is cut to fit (a fraction of the width and the height). */
  async function focusAt(x: number, y: number) {
    const focalX = Math.min(1, Math.max(0, Math.round(x * 100) / 100));
    const focalY = Math.min(1, Math.max(0, Math.round(y * 100) / 100));
    setFocusing(false);
    setNote("Saving…");
    try {
      await saveFile(id, { focalX, focalY });
      setItem((now) => (now ? { ...now, focalX, focalY } : now));
      setNote("The focus point is saved.");
      onChanged(false);
    } catch (error) {
      setNote(`Could not save: ${(error as Error).message}`);
    }
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(new URL(item!.url, window.location.href).href);
      announce("The address is copied.");
      setNote("The address is copied.");
    } catch {
      setNote("The address could not be copied. Select it and copy it yourself.");
    }
  }

  async function remove() {
    setConfirming(false);
    const result = await deleteFile(id);
    if (result.ok) {
      announce(`${item?.fileName ?? "The file"} is deleted.`);
      onChanged(true);
      return;
    }
    setBlockedBy(result.usedIn);
    setNote(result.message);
  }

  const facts = [
    isImage ? typeName(item.mimeType) : kindWord(item.mimeType),
    item.width && item.height ? `${item.width} × ${item.height}` : "",
    sizeWords(item.sizeBytes),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Card as="section" className="oks-library-panel" aria-label="File details">
      {head}
      <div className="oks-library-preview" data-focusing={focusing ? "true" : undefined}>
        {isImage ? (
          <img
            src={version > 0 ? `${item.url}?v=${version}` : item.url}
            alt={item.alt || `Preview of ${item.fileName}`}
            {...(item.width ? { width: item.width } : {})}
          />
        ) : (
          <span className="oks-tile-kind">
            <MediaIcon
              name={
                item.mimeType.startsWith("video/")
                  ? "film"
                  : item.mimeType.startsWith("audio/")
                    ? "sound"
                    : "document"
              }
            />
            <b>{typeName(item.mimeType)}</b>
          </span>
        )}
        {isImage && item.focalX !== null && item.focalY !== null && !focusing ? (
          <span
            className="oks-library-focal"
            aria-hidden="true"
            data-x={Math.round(item.focalX * 10)}
            data-y={Math.round(item.focalY * 10)}
          />
        ) : null}
        {focusing ? (
          <Button
            variant="ghost"
            className="oks-library-focus-area"
            aria-label="Press the spot that must always show"
            onPress={(event) => {
              // A pointer says where; a key press takes the middle.
              const box = event.currentTarget.getBoundingClientRect();
              const at = "clientX" in event && box.width && box.height;
              void focusAt(
                at ? (event.clientX - box.left) / box.width : 0.5,
                at ? (event.clientY - box.top) / box.height : 0.5,
              );
            }}
          >
            Press the spot that must always show
          </Button>
        ) : null}
        {canEdit ? (
          <div className="oks-library-preview-tools">
            {isImage ? (
              <Button
                size="sm"
                variant="bordered"
                startContent={<MediaIcon name="focus" />}
                aria-pressed={focusing}
                onPress={() => setFocusing((on) => !on)}
              >
                Focus point
              </Button>
            ) : null}
            <FileButton
              size="sm"
              variant="bordered"
              startContent={<MediaIcon name="replace" />}
              accept={ACCEPT}
              onFiles={(files) => files[0] && void replace(files[0])}
              onReject={(files) => files[0] && void replace(files[0])}
            >
              Replace
            </FileButton>
          </div>
        ) : null}
      </div>
      <div className="oks-library-name">
        <h3>{item.fileName}</h3>
        <p>{facts}</p>
      </div>
      {item.status === "processing" ? <p role="status">Making the smaller sizes…</p> : null}
      {item.status === "failed" ? (
        <Alert
          color="warning"
          title="The smaller sizes could not be made"
          description="The original file still works. Upload it again if the problem stays."
        />
      ) : null}
      {isImage ? (
        <TextAreaField
          name="alt"
          label="Description"
          description="Helps people who can't see the picture, and Google. Leave it empty only if the picture is decoration."
          value={fields.alt}
          onChange={set("alt")}
          disabled={!canEdit}
        />
      ) : null}
      <TextField
        name="title"
        label="Title"
        value={fields.title}
        onChange={set("title")}
        disabled={!canEdit}
      />
      {canEdit && folders.length > 0 ? (
        <SelectField
          native
          placeholderOption={null}
          id="media-folder"
          label="Folder"
          value={item.folderId ?? ""}
          onChange={(value) => void move(String(value))}
          options={[
            { value: "", label: "No folder" },
            ...folders.map((f) => ({ value: f.id, label: f.name })),
          ]}
        />
      ) : null}
      <Accordion selectionMode="single">
        <AccordionItem itemKey="more" title="More details">
          <div className="oks-stack">
            <TextField
              name="caption"
              label="Caption"
              value={fields.caption}
              onChange={set("caption")}
              disabled={!canEdit}
            />
            <TextField
              name="description"
              label="Long description"
              value={fields.description}
              onChange={set("description")}
              disabled={!canEdit}
            />
          </div>
        </AccordionItem>
      </Accordion>
      <div className="oks-library-used">
        <h3>
          {places.length === 0
            ? "Not used yet"
            : `Used in ${places.length} ${places.length === 1 ? "place" : "places"}`}
        </h3>
        {places.length > 0 ? (
          <ul>
            {places.map((use) => (
              <li key={use.id}>
                <MediaIcon name={use.type === "post" ? "pen" : "page"} />
                <a href={editAddress(use)}>{use.title}</a>
                <span>{placeWord(use)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {blockedBy && blockedBy.length > 0 ? (
        <Alert
          color="warning"
          title="This file is in use"
          description="Take it out of these pages first, then delete it."
        />
      ) : null}
      <div className="oks-library-address">
        <span title={item.url}>{item.url}</span>
        <Button
          size="sm"
          variant="bordered"
          startContent={<MediaIcon name="copy" />}
          onPress={() => void copyAddress()}
        >
          Copy
        </Button>
      </div>
      <div className="oks-library-panel-actions">
        <Button
          size="sm"
          variant="bordered"
          className="oks-library-download"
          href={item.url}
          download={item.fileName}
          startContent={<MediaIcon name="download" />}
        >
          Download
        </Button>
        {canEdit && canDelete ? (
          <Button
            size="sm"
            variant="bordered"
            color="danger"
            startContent={<MediaIcon name="trash" />}
            onPress={() => setConfirming(true)}
          >
            Delete
          </Button>
        ) : null}
      </div>
      <p className="oks-library-saving" role="status">
        <MediaIcon name="saved" />
        {note || (canEdit ? "Changes save by themselves" : "")}
      </p>
      <Modal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        role="alertdialog"
        title="Delete this file?"
        actions={
          <>
            <Button variant="bordered" onPress={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button color="danger" onPress={() => void remove()}>
              Delete file
            </Button>
          </>
        }
      >
        <p>{item.fileName} and its smaller sizes will be removed. This cannot be undone.</p>
      </Modal>
    </Card>
  );
}
