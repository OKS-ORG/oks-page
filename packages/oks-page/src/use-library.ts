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
  state: "uploading" | "done" | "failed";
  progress: number;
  message?: string;
}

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
  const [loading, setLoading] = useState(!initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [uploads, setUploads] = useState<UploadNote[]>([]);
  const controller = useRef<AbortController | null>(null);
  const first = useRef(Boolean(initial));
  const counter = useRef(0);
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
      () => void reload({ search, kind, noDescription, folder }),
      search ? 250 : 0,
    );
    return () => clearTimeout(timer);
  }, [search, kind, noDescription, folder, reload]);

  const loadMore = useCallback(async () => {
    setLoading(true);
    try {
      const page = await loadLibrary({
        search,
        kind,
        noDescription,
        folder,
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
  }, [search, kind, noDescription, folder, full, items.length]);

  /** Uploads the files one after the other. Resolves with the ids of the files that were stored. */
  const upload = useCallback(
    async (files: File[]): Promise<string[]> => {
      const made: string[] = [];
      const names: string[] = [];
      for (const file of files) {
        const key = ++counter.current;
        const patch = (change: Partial<UploadNote>) =>
          setUploads((all) => all.map((n) => (n.key === key ? { ...n, ...change } : n)));
        setUploads((all) => [...all, { key, name: file.name, state: "uploading", progress: 0 }]);
        try {
          const result = await uploadFile(file, {
            onProgress: (progress) => patch({ progress }),
            folder,
          });
          patch({ state: "done", progress: 1 });
          made.push(result.id);
          names.push(file.name);
        } catch (error) {
          patch({ state: "failed", message: (error as Error).message });
        }
      }
      // Said once for the whole batch (each line under the upload button shows its own progress; a failure is an alert there).
      if (made.length > 0)
        announce(
          made.length === 1 ? `${names[0]} is uploaded.` : `${made.length} files are uploaded.`,
        );
      // The new files are shown: the search and the filters are cleared, the open folder stays.
      if (made.length > 0)
        await reload({ folder }).then(() => {
          setSearch("");
          setKind("all");
          setNoDescription(false);
        });
      return made;
    },
    [reload, folder],
  );

  const dismissUpload = (key: number) => setUploads((all) => all.filter((n) => n.key !== key));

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
    summary,
    loading,
    problem,
    uploads,
    dismissUpload,
    loadMore,
    upload,
    reload: () => reload({ search, kind, noDescription, folder }),
    hasMore: items.length < total,
  };
}
