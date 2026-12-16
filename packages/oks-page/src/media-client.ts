"use client";
// What the browser side of the library uses: uploading with progress, loading a page of the list, and the shape of a
// file as the screens show it. The server rules (who may, what is allowed) live in the core; this only calls the API.
import type { MediaItem, MediaSummary } from "@oks-page/core";
import type { MediaItem as LibraryItem, MediaKind } from "oks-ui";
import { failure, OFFLINE, request, requestOrThrow } from "./admin-request";

export type { MediaItem, MediaSummary };

/** Uploads one file to the library and says how far it is. Resolves with the new file. */
export function uploadFile(
  file: File,
  options: {
    onProgress?: (fraction: number) => void;
    signal?: AbortSignal;
    /** The folder it goes into. */
    folder?: string;
  } = {},
): Promise<{ id: string; status: string; url: string; fileName: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/admin/media");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) options.onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // Not JSON: the fallback message is used.
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body as { id: string; status: string; url: string; fileName: string });
      } else {
        reject(new Error(failure(body, "The upload did not work. Try again.")));
      }
    };
    xhr.onerror = () => reject(new Error(OFFLINE));
    options.signal?.addEventListener("abort", () => {
      xhr.abort();
      reject(new DOMException("The upload was cancelled.", "AbortError"));
    });
    const form = new FormData();
    form.set("file", file);
    if (options.folder) form.set("folder", options.folder);
    xhr.send(form);
  });
}

/** For the editor's image, file and video blocks: uploads the file and returns the address to put in the block. */
export const uploadForEditor = (
  file: File,
  { onProgress, signal }: { onProgress: (fraction: number) => void; signal: AbortSignal },
): Promise<string> => uploadFile(file, { onProgress, signal }).then((made) => made.url);

export type LibraryKind = "all" | MediaKind;

/** The library's type filter names a document; the API calls it a pdf. */
const API_KIND: Record<MediaKind, string> = {
  image: "image",
  video: "video",
  audio: "audio",
  document: "pdf",
};

export interface LibraryQuery {
  search?: string;
  kind?: LibraryKind;
  /** Only pictures without a description. */
  noDescription?: boolean;
  folder?: string;
  /** "newest" (the default), "oldest", "name" or "largest". */
  sort?: string;
}

export async function loadLibrary(
  options: LibraryQuery & {
    offset?: number;
    limit?: number;
    signal?: AbortSignal;
    /** Also the pages that use each file, and the library's counts and folders. */
    full?: boolean;
  },
): Promise<{ items: MediaItem[]; total: number; summary?: MediaSummary }> {
  const q = new URLSearchParams();
  if (options.search?.trim()) q.set("search", options.search.trim());
  if (options.kind && options.kind !== "all") q.set("kind", API_KIND[options.kind]);
  if (options.noDescription) q.set("nodesc", "1");
  if (options.folder) q.set("folder", options.folder);
  if (options.sort && options.sort !== "newest") q.set("sort", options.sort);
  if (options.full) {
    q.set("uses", "1");
    q.set("summary", "1");
  }
  if (options.offset) q.set("offset", String(options.offset));
  q.set("limit", String(options.limit ?? 40));
  const body =
    (await requestOrThrow<{ items?: MediaItem[]; total?: number; summary?: MediaSummary }>(
      `/api/admin/media?${q}`,
      {
        ...(options.signal ? { signal: options.signal } : {}),
        fallback: "The library could not be loaded.",
      },
    )) ?? {};
  return {
    items: body.items ?? [],
    total: body.total ?? 0,
    ...(body.summary ? { summary: body.summary } : {}),
  };
}

/** Folder work: make or rename one, delete one, or move files. Returns the new folder's id when one was made. */
export async function folderWork(
  work:
    | { folder: { id?: string; name: string } }
    | { deleteFolder: string }
    | { move: { ids: string[]; folderId: string | null } },
): Promise<{ id?: string }> {
  const body = await requestOrThrow<{ id?: string } | null>("/api/admin/media", {
    json: work,
    fallback: "It could not be done. Try again.",
  });
  return body?.id ? { id: body.id } : {};
}

export interface UsedBy {
  id: string;
  title: string;
  type: string;
}

export async function loadFile(
  id: string,
): Promise<{ item: MediaItem; usedIn: UsedBy[]; canEdit: boolean }> {
  const body = await requestOrThrow<{ item?: MediaItem; usedIn?: UsedBy[]; canEdit?: boolean }>(
    `/api/admin/media/${id}`,
    { fallback: "The file could not be loaded." },
  );
  if (!body?.item) throw new Error("The file could not be loaded.");
  return { item: body.item, usedIn: body.usedIn ?? [], canEdit: Boolean(body.canEdit) };
}

export async function saveFile(
  id: string,
  patch: Partial<{
    alt: string;
    caption: string;
    title: string;
    description: string;
    focalX: number | null;
    focalY: number | null;
  }>,
): Promise<void> {
  await requestOrThrow(`/api/admin/media/${id}`, {
    method: "PATCH",
    json: patch,
    fallback: "It could not be saved.",
  });
}

/** Puts a new file in place of this one. The address, the descriptions and the pages that use it stay. */
export async function replaceFile(id: string, file: File): Promise<void> {
  const form = new FormData();
  form.set("file", file);
  await requestOrThrow(`/api/admin/media/${id}`, {
    body: form,
    fallback: "The file could not be replaced. Try again.",
  });
}

export async function deleteFile(
  id: string,
): Promise<{ ok: true } | { ok: false; message: string; usedIn: UsedBy[] }> {
  const answer = await request<{ usedIn?: UsedBy[] }>(`/api/admin/media/${id}`, {
    method: "DELETE",
    fallback: "It could not be deleted.",
  });
  if (answer.ok) return { ok: true };
  return { ok: false, message: answer.message, usedIn: answer.body?.usedIn ?? [] };
}

/** A file as the library grid wants it. */
export function toLibraryItem(item: MediaItem): LibraryItem {
  const small = item.variants.find((v) => v.width === 320 && v.format === "webp");
  const isImage = item.mimeType.startsWith("image/");
  const size = item.width && item.height ? `${item.width} × ${item.height}` : undefined;
  return {
    id: item.id,
    name: item.fileName,
    type: item.mimeType,
    size: item.sizeBytes,
    ...(isImage ? { thumbnail: small?.url ?? item.url } : {}),
    ...(size ? { description: size } : {}),
  };
}

/** The address of a page or post's edit screen. */
export const editAddress = (use: UsedBy): string =>
  `/admin/${use.type === "post" ? "posts" : "pages"}/${use.id}`;

/** The library file behind an address in a page (step 335): found by its name, then matched by address. */
export async function findByAddress(url: string): Promise<MediaItem | null> {
  const name = decodeURIComponent(url.split("?")[0]!.split("/").pop() ?? "");
  if (!name) return null;
  // A stored file's address starts with its id ("/uploads/2026/12/<id>-name.jpg").
  const id = /^([0-9A-HJKMNP-TV-Z]{26})-/.exec(name)?.[1];
  if (id) {
    const answer = await request<{ item?: MediaItem }>(`/api/admin/media/${id}`);
    if (answer.ok && answer.body?.item) return answer.body.item;
  }
  const search = name
    .replace(/\.[^.]+$/, "")
    .replace(/-\d+$/, "")
    .slice(0, 80);
  const answer = await request<{ items?: MediaItem[] }>(
    `/api/admin/media?search=${encodeURIComponent(search)}&kind=image&limit=60`,
  );
  const items = answer.ok ? (answer.body?.items ?? []) : [];
  return items.find((i) => i.url === url) ?? null;
}

/** Makes a cropped copy of a library file; the original stays. Resolves with the new file. */
export async function cropFile(
  id: string,
  crop: { x: number; y: number; width: number; height: number },
): Promise<{ id: string; url: string; fileName: string }> {
  const body = await requestOrThrow<{ id: string; url: string; fileName: string }>(
    `/api/admin/media/${id}`,
    { method: "POST", json: { crop }, fallback: "The picture could not be cropped." },
  );
  if (!body?.url) throw new Error("The picture could not be cropped.");
  return body;
}
