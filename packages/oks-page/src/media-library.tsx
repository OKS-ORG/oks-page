"use client";
// The Media screen (its boards): the title line with "New folder" and "Upload", the search, the kinds as pills, the
// grid and list views, the folders, and a panel on the right for the file you press. Files can also be dropped in.
import { ScreenHead } from "@oks-page/admin";
import {
  Alert,
  Button,
  DropZone,
  EmptyState,
  SelectField,
  TextField,
  type MediaKind,
} from "oks-ui";
import { useEffect, useRef, useState } from "react";
import { folderWork, type MediaItem, type MediaSummary } from "./media-client";
import { MediaDetails } from "./media-details";
import { DeleteFolderDialog, FolderNameDialog, type Folder } from "./media-folder-dialogs";
import { MediaGrid } from "./media-grid";
import { MediaList } from "./media-list";
import {
  FOLDERS_SHOWN,
  foldersShown,
  summaryLine,
  viewChoices,
  type LibraryView,
} from "./media-words";
import { useLibrary } from "./use-library";

export const ACCEPT =
  "image/jpeg,image/png,image/gif,image/webp,image/avif,image/svg+xml,application/pdf,video/mp4,audio/mpeg";
const SHAPE_KEY = "oks.media.view";

export interface MediaLibraryScreenProps {
  initial: { items: MediaItem[]; total: number; summary: MediaSummary };
  canUpload: boolean;
  canDelete: boolean;
  /** Whether folders can be renamed and deleted. */
  canManageFolders: boolean;
  /** The site's time zone for the dates of the list; undefined is the reader's own. */
  timeZone?: string | undefined;
}

type Asking = "" | "new" | "rename" | "delete";

export function MediaLibraryScreen({
  initial,
  canUpload,
  canDelete,
  canManageFolders,
  timeZone,
}: MediaLibraryScreenProps) {
  const lib = useLibrary(initial);
  const summary = lib.summary ?? initial.summary;
  const [selected, setSelected] = useState<string | null>(null);
  const [shape, setShape] = useState<"grid" | "list">("grid");
  const [allFolders, setAllFolders] = useState(false);
  const [asking, setAsking] = useState<Asking>("");
  const [ticked, setTicked] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  /** Set while the chooser is asked for one file for somebody else (a replacement). */
  const forOne = useRef<((file: File) => void) | null>(null);
  const openChooser = (take: ((file: File) => void) | null) => {
    const input = picker.current;
    if (!input) return;
    forOne.current = take;
    input.multiple = take === null;
    input.click();
  };

  // The view you used last is the view you get (kept in this browser only).
  useEffect(() => {
    try {
      if (window.localStorage.getItem(SHAPE_KEY) === "list") setShape("list");
    } catch {
      // A browser that keeps nothing still has the grid.
    }
  }, []);
  const choose = (next: "grid" | "list") => {
    setShape(next);
    setTicked([]);
    try {
      window.localStorage.setItem(SHAPE_KEY, next);
    } catch {
      // Not kept.
    }
  };

  const view: LibraryView = lib.noDescription ? "nodesc" : (lib.kind as LibraryView);
  const show = (next: LibraryView) => {
    setTicked([]);
    lib.setNoDescription(next === "nodesc");
    lib.setKind(next === "nodesc" ? "all" : (next as "all" | MediaKind));
  };
  const folder: Folder | undefined = summary.folders.find((f) => f.id === lib.folder);
  const openFolder = (id: string) => {
    setTicked([]);
    lib.setFolder(id);
  };

  const upload = (files: File[]) => {
    if (files.length > 0) void lib.upload(files).then((ids) => ids[0] && setSelected(ids[0]));
  };

  async function moveTicked(folderId: string) {
    setProblem("");
    try {
      await folderWork({ move: { ids: ticked, folderId: folderId || null } });
      setTicked([]);
      await lib.reload();
    } catch (error) {
      setProblem((error as Error).message);
    }
  }

  const filtered = Boolean(lib.search || view !== "all" || lib.folder);
  const press = (id: string) => setSelected((open) => (open === id ? null : id));

  return (
    <div className="oks-library">
      <ScreenHead
        title="Media"
        subtitle={summaryLine(summary, canUpload)}
        actions={
          canUpload ? (
            <>
              <Button variant="bordered" onPress={() => setAsking("new")}>
                New folder
              </Button>
              <Button color="primary" onPress={() => openChooser(null)}>
                Upload files
              </Button>
            </>
          ) : null
        }
      />
      {/* TEMPORARY, for oks-ui 1.6.0 (agreed by the founder; docs handoff/oks-ui-requests.md: "a Button that opens the
          file chooser"). It serves "Upload files" and a file's "Replace file". Remove when oks-ui does this itself. */}
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        accept={ACCEPT}
        onChange={(event) => {
          const input = event.currentTarget;
          const files = [...(input.files ?? [])];
          const take = forOne.current;
          forOne.current = null;
          if (take) {
            if (files[0]) take(files[0]);
          } else if (canUpload) upload(files);
          input.value = "";
        }}
      />

      <div className="oks-library-bar">
        <TextField
          type="search"
          className="oks-library-search"
          aria-label="Search media"
          placeholder="Search files"
          value={lib.search}
          onChange={lib.setSearch}
        />
        <div className="oks-library-pills" role="group" aria-label="Show files that are">
          {viewChoices(summary, view).map((c) => (
            <Button
              key={c.key}
              variant="bordered"
              aria-pressed={view === c.key}
              data-warn={c.key === "nodesc" ? "true" : undefined}
              onPress={() => show(c.key)}
            >
              {c.key === "nodesc" ? `${c.label} (${c.count})` : c.label}
            </Button>
          ))}
        </div>
        <div className="oks-library-shapes" role="group" aria-label="View">
          {(["grid", "list"] as const).map((s) => (
            <Button
              key={s}
              variant="bordered"
              isIconOnly
              aria-pressed={shape === s}
              aria-label={s === "grid" ? "Grid view" : "List view"}
              onPress={() => choose(s)}
            >
              <span aria-hidden="true">{s === "grid" ? "▦" : "☰"}</span>
            </Button>
          ))}
        </div>
      </div>

      {summary.folders.length > 0 ? (
        <div className="oks-library-folders" role="group" aria-label="Folders">
          {foldersShown(summary.folders, lib.folder, allFolders).map((f) => (
            <Button
              key={f.id}
              variant="bordered"
              aria-pressed={lib.folder === f.id}
              onPress={() => openFolder(lib.folder === f.id ? "" : f.id)}
            >
              {`${f.name} ${f.files}`}
            </Button>
          ))}
          {summary.folders.length > FOLDERS_SHOWN ? (
            <Button variant="link" color="primary" onPress={() => setAllFolders((all) => !all)}>
              {allFolders ? "Show fewer folders" : `All ${summary.folders.length} folders`}
            </Button>
          ) : null}
          {folder && canManageFolders ? (
            <>
              <Button variant="ghost" onPress={() => setAsking("rename")}>
                Rename folder
              </Button>
              <Button variant="ghost" color="danger" onPress={() => setAsking("delete")}>
                Delete folder
              </Button>
            </>
          ) : null}
        </div>
      ) : null}

      {lib.problem ? (
        <Alert color="danger" title="The library could not be loaded" description={lib.problem} />
      ) : null}
      {problem ? <Alert color="danger" title={problem} /> : null}
      <ul className="oks-library-uploads" aria-label="Uploads">
        {lib.uploads.map((u) => (
          <li key={u.key}>
            {u.state === "uploading" ? (
              <span role="status">
                Uploading {u.name}… {Math.round(u.progress * 100)}%
              </span>
            ) : null}
            {u.state === "done" ? <span role="status">Uploaded {u.name}.</span> : null}
            {u.state === "failed" ? (
              <span role="alert">
                {u.name} was not uploaded: {u.message}
              </span>
            ) : null}
            {u.state !== "uploading" ? (
              <Button size="sm" variant="ghost" onPress={() => lib.dismissUpload(u.key)}>
                Dismiss
              </Button>
            ) : null}
          </li>
        ))}
      </ul>

      {ticked.length > 0 ? (
        <div className="oks-library-ticked" role="group" aria-label="Chosen files">
          <p>{ticked.length === 1 ? "1 file chosen" : `${ticked.length} files chosen`}</p>
          {summary.folders.length > 0 ? (
            <SelectField
              native
              placeholderOption={null}
              aria-label="Move the chosen files to"
              value="-"
              onChange={(value) => value !== "-" && void moveTicked(String(value))}
              options={[
                { value: "-", label: "Move to…" },
                { value: "", label: "No folder" },
                ...summary.folders.map((f) => ({ value: f.id, label: f.name })),
              ]}
            />
          ) : (
            <p>Make a folder to move them into.</p>
          )}
          <Button variant="ghost" onPress={() => setTicked([])}>
            Clear
          </Button>
        </div>
      ) : null}

      <div className="oks-library-body" data-panel={selected ? "open" : undefined}>
        <DropZone
          className="oks-library-main"
          label="Drop files here to upload them"
          accept={ACCEPT}
          isDisabled={!canUpload}
          onDropFiles={upload}
        >
          {lib.items.length === 0 ? (
            lib.loading ? (
              <p role="status">Loading…</p>
            ) : (
              <EmptyState
                title={filtered ? "No files match" : "No files yet"}
                description={
                  filtered
                    ? "Try another search, kind or folder."
                    : canUpload
                      ? "Choose Upload, or drop files here."
                      : "Nothing has been uploaded."
                }
              />
            )
          ) : shape === "grid" ? (
            <MediaGrid items={lib.items} selected={selected} onPress={press} />
          ) : (
            <MediaList
              items={lib.items}
              ticked={ticked}
              onTick={setTicked}
              onPress={press}
              timeZone={timeZone}
            />
          )}
          {lib.hasMore ? (
            <Button
              variant="bordered"
              className="oks-library-more"
              isDisabled={lib.loading}
              onPress={() => void lib.loadMore()}
            >
              Load more
            </Button>
          ) : null}
        </DropZone>
        {selected ? (
          <MediaDetails
            key={selected}
            id={selected}
            canDelete={canDelete}
            folders={summary.folders}
            onClose={() => setSelected(null)}
            chooseFile={openChooser}
            onChanged={(deleted) => {
              if (deleted) setSelected(null);
              void lib.reload();
            }}
          />
        ) : null}
      </div>

      {asking === "new" || (asking === "rename" && folder) ? (
        <FolderNameDialog
          {...(asking === "rename" && folder ? { folder } : {})}
          onClose={() => setAsking("")}
          onDone={(id) => {
            setAsking("");
            // A new folder is opened, so what is uploaded next goes into it. Opening it loads the library again.
            if (asking === "new") openFolder(id);
            else void lib.reload();
          }}
        />
      ) : null}
      {asking === "delete" && folder ? (
        <DeleteFolderDialog
          folder={folder}
          onClose={() => setAsking("")}
          onDone={() => {
            setAsking("");
            // Leaving the folder loads the library again.
            openFolder("");
          }}
        />
      ) : null}
    </div>
  );
}
