"use client";
// The state of a library list in the browser: the search and filters, the open folder, paging, and uploads with their
// messages. The library screen and the picker in the editor both use it.
import { useCallback, useEffect, useRef, useState } from "react";
import { announce } from "./admin-notes";
import {
  loadLibrary,
  uploadFile,
  type LibraryKind,
  type LibraryQuery,
  type MediaItem,
  type MediaSummary,
} from "./media-client";

export interface UploadNote {
  key: number;
  name: string;
  /** "waiting" until its turn: files go up one after the other. */
  state: "waiting" | "uploading" | "done" | "failed";
  /** The file's size, for the Upload files window. */
  size: number;
  progress: number;
  message?: string;
}

/** Files in one page of the list (the server's own number when none is asked for). */
export const LIBRARY_PAGE = 60;

export function useLibrary(initial?: {
  items: MediaItem[];
  total: number;
  /** The library screen also wants the counts, the folders and where each file is used; the picker does not. */
  summary?: MediaSummary;
}) {
  const [items, setItems] = useState<MediaItem[]>(initial?.items ?? []);
  const [total, setTotal] = useState(initial?.total ?? 0);
  const [summary, setSummary] = useState(initial?.summary);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<LibraryKind>("all");
  const [noDescription, setNoDescription] = useState(false);
  const [folder, setFolder] = useState("");
  const [sort, setSort] = useState("newest");
  const [loading, setLoading] = useState(!initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [uploads, setUploads] = useState<UploadNote[]>([]);
  // Where the shown files start, for a phone's "Page 2 of 5" (a computer adds pages below with Load more).
  const [offset, setOffset] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const first = useRef(Boolean(initial));
  const counter = useRef(0);
  // One stop for each file not yet up: Cancel stops them all, a row's × stops one.
  const stops = useRef(new Map<number, AbortController>());
  const full = Boolean(initial?.summary);

  const reload = useCallback(
    async (query: LibraryQuery) => {
      controller.current?.abort();
      const mine = new AbortController();
      controller.current = mine;
      setLoading(true);
      setProblem(null);
      try {
        const page = await loadLibrary({ ...query, full, signal: mine.signal });
        setItems(page.items);
        setTotal(page.total);
        setOffset(0);
        if (page.summary) setSummary(page.summary);
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
        setProblem((error as Error).message);
      }
      setLoading(false);
    },
    [full],
  );

  // A new search or filter loads the first page again (not on the first draw when the server sent the list).
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(
      () => void reload({ search, kind, noDescription, folder, sort }),
      search ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [search, kind, noDescription, folder, sort, reload]);

  const loadMore = useCallback(async () => {
    setLoading(true);
    try {
      const page = await loadLibrary({
        search,
        kind,
        noDescription,
        folder,
        sort,
        full,
        offset: items.length,
      });
      setItems((current) => [
        ...current,
        ...page.items.filter((i) => !current.some((c) => c.id === i.id)),
      ]);
      setTotal(page.total);
    } catch (error) {
      setProblem((error as Error).message);
    }
    setLoading(false);
  }, [search, kind, noDescription, folder, sort, full, items.length]);

  /** Shows one page of the list in place of the files shown (a phone's Previous and Next). */
  const goToPage = useCallback(
    async (page: number) => {
      setLoading(true);
      try {
        const start = (Math.max(1, page) - 1) * LIBRARY_PAGE;
        const read = await loadLibrary({
          search,
          kind,
          noDescription,
          folder,
          sort,
          full,
          ...(start > 0 ? { offset: start } : {}),
        });
        setItems(read.items);
        setTotal(read.total);
        setOffset(start);
      } catch (error) {
        setProblem((error as Error).message);
      }
      setLoading(false);
    },
    [search, kind, noDescription, folder, sort, full],
  );

  /** Uploads the files one after the other. Resolves with the ids of the files that were stored. */
  const upload = useCallback(
    async (files: File[], into?: string): Promise<string[]> => {
      const made: string[] = [];
      const names: string[] = [];
      const keys = files.map(() => ++counter.current);
      for (const key of keys) stops.current.set(key, new AbortController());
      setUploads((all) => [
        ...all,
        ...files.map((file, i) => ({
          key: keys[i]!,
          name: file.name,
          size: file.size,
          state: "waiting" as const,
          progress: 0,
        })),
      ]);
      for (const [i, file] of files.entries()) {
        const key = keys[i]!;
        const patch = (change: Partial<UploadNote>) =>
          setUploads((all) => all.map((n) => (n.key === key ? { ...n, ...change } : n)));
        const stop = stops.current.get(key)!;
        if (stop.signal.aborted) {
          stops.current.delete(key);
          patch({ state: "failed", message: "Cancelled." });
          continue;
        }
        patch({ state: "uploading" });
        try {
          const result = await uploadFile(file, {
            onProgress: (progress) => patch({ progress }),
            folder: into ?? folder,
            signal: stop.signal,
          });
          stops.current.delete(key);
          patch({ state: "done", progress: 1 });
          made.push(result.id);
          names.push(file.name);
        } catch (error) {
          patch({
            state: "failed",
            message: stop.signal.aborted ? "Cancelled." : (error as Error).message,
          });
        }
      }
      // Said once for the whole batch (each line under the upload button shows its own progress; a failure is an alert there).
      if (made.length > 0)
        announce(
          made.length === 1 ? `${names[0]} is uploaded.` : `${made.length} files are uploaded.`,
        );
      // The new files are shown: the search and the filters are cleared, the open folder stays.
      if (made.length > 0)
        await reload({ folder, sort }).then(() => {
          setSearch("");
          setKind("all");
          setNoDescription(false);
        });
      return made;
    },
    [reload, folder, sort],
  );

  const dismissUpload = (key: number) => setUploads((all) => all.filter((n) => n.key !== key));
  /** Stops the uploads under way: the file going up is stopped, the waiting ones are not sent. */
  const cancelUploads = () => stops.current.forEach((stop) => stop.abort());
  const cancelUpload = (key: number) => stops.current.get(key)?.abort();
  /** Clears the finished notes (the Upload files window's Done). */
  const clearUploads = () =>
    setUploads((all) => all.filter((n) => n.state === "uploading" || n.state === "waiting"));

  return {
    items,
    total,
    search,
    setSearch,
    kind,
    setKind,
    noDescription,
    setNoDescription,
    folder,
    setFolder,
    sort,
    setSort,
    summary,
    loading,
    problem,
    uploads,
    cancelUploads,
    cancelUpload,
    clearUploads,
    dismissUpload,
    loadMore,
    upload,
    reload: () => reload({ search, kind, noDescription, folder, sort }),
    hasMore: items.length < total,
    page: Math.floor(offset / LIBRARY_PAGE) + 1,
    pages: Math.max(1, Math.ceil(total / LIBRARY_PAGE)),
    goToPage,
  };
}
