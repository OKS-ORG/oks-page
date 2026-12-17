"use client";
// The Media screen (media-library.html, approved 9 Dec 2026): the title line with "New folder" and "Upload files", one
// white card with the search, the folders menu, the order and the view, the kinds as tabs and "No description", a bar
// while files go up, the files grouped by when they came (Today, This week, the month), and the panel on the right for
// the file you press (the founder's choice, 30 Nov). Files can be dropped anywhere on the card.
import { ScreenHead } from "@oks-page/admin";
import {
  Alert,
  Button,
  DropZone,
  EmptyState,
  Progress,
  SelectField,
  TextField,
  type MediaKind,
} from "oks-ui";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { folderWork, type MediaItem, type MediaSummary } from "./media-client";
import { MediaDetails } from "./media-details";
import { DeleteFolderDialog, FolderNameDialog, type Folder } from "./media-folder-dialogs";
import { MediaGrid } from "./media-grid";
import { MediaIcon } from "./media-icons";
import { MediaList } from "./media-list";
import { MediaMenu } from "./media-menu";
import { ACCEPT, groupFiles, summaryLine, viewChoices, type LibraryView } from "./media-words";
export { ACCEPT } from "./media-words";
import { UploadWindow } from "./upload-window";
import { useLibrary } from "./use-library";

const SHAPE_KEY = "oks.media.view";
/** The clock is read when the screen draws; nothing tells it to draw again. */
const noChanges = () => () => {};

const SORTS = [
  { key: "newest", label: "Newest first" },
  { key: "oldest", label: "Oldest first" },
  { key: "name", label: "Name A to Z" },
  { key: "largest", label: "Largest first" },
];

export interface MediaLibraryScreenProps {
  initial: { items: MediaItem[]; total: number; summary: MediaSummary };
  canUpload: boolean;
  canDelete: boolean;
  /** Whether folders can be renamed and deleted. */
  canManageFolders: boolean;
  /** The site's time zone for the dates of the list; undefined is the reader's own. */
  timeZone?: string | undefined;
  /** Settings › Media: the largest file, and whether photo details are kept. */
  limits: { maxMegabytes: number; keepMetadata: boolean };
}

type Asking = "" | "new" | "rename" | "delete";

/** Whether the screen is phone-narrow (the board's 2 per row and the bottom sheet). */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const check = () => setNarrow(query.matches);
    check();
    query.addEventListener("change", check);
    return () => query.removeEventListener("change", check);
  }, []);
  return narrow;
}

export function MediaLibraryScreen({
  initial,
  canUpload,
  canDelete,
  canManageFolders,
  timeZone,
  limits,
}: MediaLibraryScreenProps) {
  // A new page of files starts at the top of the list.
  const toTop = () => window.scrollTo({ top: 0 });
  const lib = useLibrary(initial);
  const summary = lib.summary ?? initial.summary;
  const phone = useNarrow();
  const [selected, setSelected] = useState<string | null>(null);
  const [shape, setShape] = useState<"grid" | "list">("grid");
  const [asking, setAsking] = useState<Asking>("");
  const [ticked, setTicked] = useState<string[]>([]);
  const [problem, setProblem] = useState("");
  const [windowOpen, setWindowOpen] = useState(false);
  const [into, setInto] = useState("");
  // "Today" is worked out in the browser (to the minute), in the site's time zone; the server draws one list.
  const now = useSyncExternalStore(
    noChanges,
    () => Math.floor(Date.now() / 60_000) * 60_000,
    () => null,
  );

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

  const upload = (files: File[], to = lib.folder) => {
    if (files.length > 0)
      void lib.upload(files, to).then((ids) => !windowOpen && ids[0] && setSelected(ids[0]));
  };
  const openWindow = () => {
    setInto(lib.folder);
    setWindowOpen(true);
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
  const going = lib.uploads.filter((u) => u.state === "uploading" || u.state === "waiting");
  const failed = lib.uploads.filter((u) => u.state === "failed");
  const sent = lib.uploads.filter((u) => u.state === "done").length;
  const share = going.reduce((sum, u) => sum + u.progress, 0) + sent;
  const kinds = viewChoices(summary, view).filter((c) => c.key !== "nodesc");
  const noDesc = viewChoices(summary, view).find((c) => c.key === "nodesc");
  const groups = useMemo(
    () => (now === null || lib.sort !== "newest" ? null : groupFiles(lib.items, now, timeZone)),
    [lib.items, lib.sort, now, timeZone],
  );
  // The arrows in the panel go through the files in the order they are shown.
  const at = selected ? lib.items.findIndex((i) => i.id === selected) : -1;

  const folderChoices = [
    // A menu choice needs a key of its own: an empty one is dropped.
    { key: "all", label: "All folders" },
    ...summary.folders.map((f) => ({ key: f.id, label: `${f.name} (${f.files})` })),
    ...(folder && canManageFolders
      ? [
          { key: "rename", label: "Rename this folder", action: true },
          { key: "delete", label: "Delete this folder", action: true, danger: true },
        ]
      : []),
  ];

  return (
    <div className="oks-library">
      <ScreenHead
        title="Media"
        subtitle={summaryLine(summary)}
        actions={
          canUpload ? (
            <>
              <Button
                variant="bordered"
                startContent={<MediaIcon name="folderPlus" />}
                onPress={() => setAsking("new")}
              >
                New folder
              </Button>
              <Button
                color="primary"
                startContent={<MediaIcon name="upload" />}
                onPress={openWindow}
              >
                Upload files
              </Button>
            </>
          ) : null
        }
      />

      <div className="oks-library-body" data-panel={selected ? "open" : undefined}>
        <DropZone
          className="oks-library-main"
          label="Drop files here to upload them"
          accept={ACCEPT}
          isDisabled={!canUpload}
          onDropFiles={(files) => upload(files)}
        >
          <div className="oks-library-bar">
            <TextField
              type="search"
              className="oks-library-search"
              aria-label="Search media"
              placeholder="Search files"
              startIcon={<MediaIcon name="search" />}
              value={lib.search}
              onChange={lib.setSearch}
            />
            {summary.folders.length > 0 ? (
              <MediaMenu
                label="Folder"
                words={folder ? folder.name : "All folders"}
                icon="folder"
                choices={folderChoices}
                chosen={lib.folder || "all"}
                onChoose={(key) =>
                  key === "rename" || key === "delete"
                    ? setAsking(key)
                    : openFolder(key === "all" ? "" : key)
                }
              />
            ) : null}
            <MediaMenu
              label="Order"
              words={SORTS.find((s) => s.key === lib.sort)?.label ?? "Newest first"}
              icon="sort"
              choices={SORTS}
              chosen={lib.sort}
              onChoose={lib.setSort}
            />
            <div className="oks-library-shapes" role="group" aria-label="View">
              {(["grid", "list"] as const).map((s) => (
                <Button
                  key={s}
                  variant="ghost"
                  isIconOnly
                  aria-pressed={shape === s}
                  aria-label={s === "grid" ? "Grid view" : "List view"}
                  onPress={() => choose(s)}
                >
                  <MediaIcon name={s} />
                </Button>
              ))}
            </div>
          </div>
          <div className="oks-library-kinds">
            <div className="oks-library-pills" role="group" aria-label="Show files that are">
              {kinds.map((c) => (
                <Button
                  key={c.key}
                  variant="ghost"
                  aria-pressed={view === c.key}
                  onPress={() => show(c.key)}
                >
                  {c.label} <span className="oks-library-count">{c.count}</span>
                </Button>
              ))}
            </div>
            {noDesc ? (
              <Button
                variant="bordered"
                className="oks-library-nodesc"
                aria-pressed={view === "nodesc"}
                startContent={<MediaIcon name="warn" />}
                onPress={() => show(view === "nodesc" ? "all" : "nodesc")}
              >
                No description <span className="oks-library-count">{noDesc.count}</span>
              </Button>
            ) : null}
          </div>

          {going.length > 0 ? (
            <div className="oks-library-upbar" role="status">
              <span className="oks-library-upbar-mark">
                <MediaIcon name="cloud" />
              </span>
              <span className="oks-library-upbar-words">
                <b>{`Uploading ${sent + 1} of ${sent + going.length} ${going.length + sent === 1 ? "file" : "files"}`}</b>
                <Progress
                  size="sm"
                  aria-label="Uploading"
                  value={Math.round((share / (sent + going.length)) * 100)}
                  maxValue={100}
                />
              </span>
              <Button size="sm" variant="bordered" onPress={lib.cancelUploads}>
                Cancel
              </Button>
            </div>
          ) : null}
          {!windowOpen && failed.length > 0 ? (
            <ul className="oks-library-failed" aria-label="Not uploaded">
              {failed.map((u) => (
                <li key={u.key} role="alert">
                  <span>{`${u.name} was not uploaded: ${u.message ?? "it did not work."}`}</span>
                  <Button size="sm" variant="ghost" onPress={() => lib.dismissUpload(u.key)}>
                    Dismiss
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {lib.problem ? (
            <Alert
              color="danger"
              title="The library could not be loaded"
              description={lib.problem}
            />
          ) : null}
          {problem ? <Alert color="danger" title={problem} /> : null}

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
                      ? "Choose Upload files, or drop files here."
                      : "Nothing has been uploaded."
                }
              />
            )
          ) : shape === "grid" || phone ? (
            groups ? (
              groups.map((g) => (
                <section key={g.title} className="oks-library-group" aria-label={g.title}>
                  <h2>{g.title}</h2>
                  <MediaGrid items={g.items} selected={selected} onPress={press} />
                </section>
              ))
            ) : (
              <MediaGrid items={lib.items} selected={selected} onPress={press} />
            )
          ) : (
            <MediaList
              items={lib.items}
              ticked={ticked}
              onTick={setTicked}
              onPress={press}
              timeZone={timeZone}
            />
          )}
          {phone ? (
            lib.pages > 1 ? (
              // On a phone the list ends with one row (CLAUDE.md rule): "‹ Previous · Page 1 of 6 · Next ›".
              <nav className="oks-library-pager" aria-label="Pages of files">
                <Button
                  size="sm"
                  variant="ghost"
                  isDisabled={lib.loading || lib.page <= 1}
                  onPress={() => void lib.goToPage(lib.page - 1).then(toTop)}
                >
                  ‹ Previous
                </Button>
                <span role="status">{`Page ${lib.page} of ${lib.pages}`}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  isDisabled={lib.loading || lib.page >= lib.pages}
                  onPress={() => void lib.goToPage(lib.page + 1).then(toTop)}
                >
                  Next ›
                </Button>
              </nav>
            ) : null
          ) : lib.hasMore ? (
            <Button
              variant="bordered"
              className="oks-library-more"
              isDisabled={lib.loading}
              onPress={() => void lib.loadMore()}
            >
              Load more
            </Button>
          ) : null}
          {canUpload ? (
            <div className="oks-library-dropnote">
              <MediaIcon name="cloud" />
              <b>Drop files anywhere on this page to upload</b>
              <span>{`Photos, videos, PDFs and sound · up to ${limits.maxMegabytes} MB each · photos are made smaller and faster automatically`}</span>
            </div>
          ) : null}
        </DropZone>
        {selected ? (
          <MediaDetails
            key={selected}
            id={selected}
            canDelete={canDelete}
            folders={summary.folders}
            onClose={() => setSelected(null)}
            {...(at > 0 ? { onPrevious: () => setSelected(lib.items[at - 1]!.id) } : {})}
            {...(at >= 0 && at < lib.items.length - 1
              ? { onNext: () => setSelected(lib.items[at + 1]!.id) }
              : {})}
            onChanged={(deleted) => {
              if (deleted) setSelected(null);
              void lib.reload();
            }}
          />
        ) : null}
      </div>

      <UploadWindow
        isOpen={windowOpen}
        onClose={() => {
          setWindowOpen(false);
          lib.clearUploads();
        }}
        folders={summary.folders}
        folder={into}
        onFolder={setInto}
        uploads={lib.uploads}
        onFiles={(files) => upload(files, into)}
        onStop={lib.cancelUpload}
        onDismiss={lib.dismissUpload}
        maxMegabytes={limits.maxMegabytes}
        keepMetadata={limits.keepMetadata}
        phone={phone}
      />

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
