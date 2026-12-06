"use client";
// The panel on the right of the library, shown when a file is pressed (the founder chose a side panel, 30 November
// 2026): a preview, the description fields, its folder, where it is used, replace and delete.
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
import { useEffect, useState } from "react";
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
import { ACCEPT, isPicture, sizeWords, typeName } from "./media-words";

export interface MediaDetailsProps {
  id: string;
  canDelete: boolean;
  folders: MediaSummary["folders"];
  onClose: () => void;
  /** Called after a save, a move or a delete so the library can refresh. */
  onChanged: (deleted: boolean) => void;
}

export function MediaDetails({ id, canDelete, folders, onClose, onChanged }: MediaDetailsProps) {
  const [item, setItem] = useState<MediaItem | null>(null);
  const [usedIn, setUsedIn] = useState<UsedBy[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [alt, setAlt] = useState("");
  const [caption, setCaption] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [blockedBy, setBlockedBy] = useState<UsedBy[] | null>(null);
  // Goes up after a replacement: the file is loaded again, but what was typed stays.
  const [version, setVersion] = useState(0);

  // Load the file when another one is picked, and look again while its sizes are being made.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fill = (fresh: MediaItem) => {
      setAlt(fresh.alt);
      setCaption(fresh.caption);
      setTitle(fresh.title);
      setDescription(fresh.description);
    };
    const run = async (first: boolean) => {
      try {
        const got = await loadFile(id);
        if (cancelled) return;
        setItem(got.item);
        setUsedIn(got.usedIn);
        setCanEdit(got.canEdit);
        if (first) fill(got.item);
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
    }
    void run(version === 0);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [id, version]);

  // Another file was picked: start from the beginning.
  useEffect(() => setVersion(0), [id]);

  const close = (
    <Button variant="ghost" isIconOnly aria-label="Close" onPress={onClose}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="oks-tool-icon">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </Button>
  );
  if (problem || !item)
    return (
      <Card as="section" className="oks-library-panel" aria-label="File details">
        {problem ? (
          <Alert color="danger" title="Could not open the file" description={problem} />
        ) : (
          <p role="status">Loading…</p>
        )}
        {close}
      </Card>
    );

  const isImage = isPicture(item);

  async function save() {
    setNote("Saving…");
    try {
      await saveFile(id, { alt, caption, title, description });
      setNote("Saved.");
      onChanged(false);
    } catch (error) {
      setNote(`Could not save: ${(error as Error).message}`);
    }
  }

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

  return (
    <Card as="section" className="oks-library-panel" aria-label="File details">
      <div className="oks-library-panel-head">
        <h2>{item.fileName}</h2>
        {close}
      </div>
      {isImage ? (
        <img
          className="oks-library-preview"
          src={version > 0 ? `${item.url}?v=${version}` : item.url}
          alt={item.alt || `Preview of ${item.fileName}`}
          {...(item.width ? { width: item.width } : {})}
        />
      ) : null}
      <p className="oks-library-facts">
        {[
          typeName(item.mimeType),
          sizeWords(item.sizeBytes),
          item.width && item.height ? `${item.width} × ${item.height}` : "",
        ]
          .filter(Boolean)
          .join(" · ")}
        {" · "}
        <a href={item.url} target="_blank" rel="noreferrer">
          Open the file
        </a>
      </p>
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
          description="Read aloud to people who cannot see the picture. Leave it empty only if the picture is decoration."
          value={alt}
          onChange={setAlt}
          disabled={!canEdit}
        />
      ) : null}
      <h3>Used on</h3>
      {(blockedBy ?? usedIn).length === 0 ? (
        <p>Not used on any page yet.</p>
      ) : (
        <ul>
          {(blockedBy ?? usedIn).map((use) => (
            <li key={use.id}>
              <a href={editAddress(use)}>{use.title}</a> ({use.type})
            </li>
          ))}
        </ul>
      )}
      {canEdit ? (
        <>
          <div className="oks-library-panel-actions">
            <Button color="primary" onPress={() => void save()}>
              Save
            </Button>
            <FileButton
              variant="bordered"
              accept={ACCEPT}
              onFiles={(files) => files[0] && void replace(files[0])}
              onReject={(files) => files[0] && void replace(files[0])}
            >
              Replace file
            </FileButton>
            {canDelete ? (
              <Button variant="bordered" color="danger" onPress={() => setConfirming(true)}>
                Delete
              </Button>
            ) : null}
          </div>
          <p className="oks-library-facts">
            A new file keeps the address and the pages that use it. It must be the same kind.
          </p>
        </>
      ) : null}
      <p role="status">{note}</p>
      {blockedBy && blockedBy.length > 0 ? (
        <Alert
          color="warning"
          title="This file is in use"
          description="Take it out of these pages first, then delete it."
        />
      ) : null}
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
              name="title"
              label="Title"
              value={title}
              onChange={setTitle}
              disabled={!canEdit}
            />
            <TextField
              name="caption"
              label="Caption"
              value={caption}
              onChange={setCaption}
              disabled={!canEdit}
            />
            <TextField
              name="description"
              label="Long description"
              value={description}
              onChange={setDescription}
              disabled={!canEdit}
            />
          </div>
        </AccordionItem>
      </Accordion>
      <Modal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        role="alertdialog"
        title="Delete this file?"
        actions={
          <>
            <Button onPress={() => setConfirming(false)}>Cancel</Button>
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
