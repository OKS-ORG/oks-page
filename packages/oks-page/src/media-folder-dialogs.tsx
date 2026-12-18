"use client";
// The two questions about folders: what a folder is called (to make one or rename one), and whether to delete one.
import { Alert, Button, TextField } from "oks-ui";
import { Modal } from "@oks-page/admin";
import { useState, type FormEvent } from "react";
import { folderWork } from "./media-client";

export interface Folder {
  id: string;
  name: string;
  files: number;
}

/** Makes a folder, or renames the one given. */
export function FolderNameDialog({
  folder,
  onClose,
  onDone,
}: {
  /** The folder to rename; none to make a new one. */
  folder?: Folder;
  onClose: () => void;
  onDone: (id: string) => void;
}) {
  const [name, setName] = useState(folder?.name ?? "");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setProblem("");
    try {
      const made = await folderWork({ folder: { ...(folder ? { id: folder.id } : {}), name } });
      onDone(made.id ?? folder?.id ?? "");
    } catch (error) {
      setProblem((error as Error).message);
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={folder ? "Rename the folder" : "New folder"}
      actions={
        <>
          <Button variant="bordered" onPress={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="oks-folder-form" color="primary" isDisabled={saving}>
            {folder ? "Save the name" : "Make the folder"}
          </Button>
        </>
      }
    >
      <form id="oks-folder-form" onSubmit={(e) => void send(e)}>
        {problem ? <Alert color="danger" title={problem} /> : null}
        <TextField name="folder" label="Folder name" value={name} onChange={setName} required />
      </form>
    </Modal>
  );
}

export function DeleteFolderDialog({
  folder,
  onClose,
  onDone,
}: {
  folder: Folder;
  onClose: () => void;
  onDone: () => void;
}) {
  const [problem, setProblem] = useState("");

  async function remove() {
    try {
      await folderWork({ deleteFolder: folder.id });
      onDone();
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      role="alertdialog"
      title={`Delete the folder ${folder.name}?`}
      actions={
        <>
          <Button variant="bordered" onPress={onClose}>
            Cancel
          </Button>
          <Button color="danger" onPress={() => void remove()}>
            Delete folder
          </Button>
        </>
      }
    >
      {problem ? <Alert color="danger" title={problem} /> : null}
      <p>Only the folder goes. The files in it stay in the library.</p>
    </Modal>
  );
}
