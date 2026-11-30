"use client";
// What the editors' right panel holds besides the text: categories and tags, the featured image and the excerpt, the
// search engine settings and the template. The founder chose (30 November 2026) that none of it has a save button of
// its own: what changed is saved with the buttons of the top bar.
import { useEffect, useState } from "react";

export interface Category {
  id: string;
  name: string;
  parentId: string | null;
}
export interface Terms {
  categoryIds: string[];
  tags: string[];
  /** What is typed in "Add a tag" and not yet turned into a tag. */
  draft: string;
}
export interface Search {
  description: string;
  noindex: boolean;
  hideFromSearch: boolean;
}
export interface CardData {
  picture: string;
  excerpt: string;
}
export interface LayoutChoice {
  name: string;
  title: string;
}

/** One group of settings: as it is on the screen, and as it is saved. */
interface Group<T> {
  now: T;
  saved: T;
}
const group = <T>(value: T): Group<T> => ({ now: value, saved: value });
export const changed = <T>(g: Group<T> | null): boolean =>
  g !== null && JSON.stringify(g.now) !== JSON.stringify(g.saved);

/** The tags as they will be saved: the ones shown, and what is still in the box. */
export const tagsToSave = (terms: Pick<Terms, "tags" | "draft">): string[] => [
  ...new Set([...terms.tags, ...terms.draft.split(",")].map((t) => t.trim()).filter(Boolean)),
];

/** The categories in tree order, each with its depth. */
export function inTreeOrder(all: Category[]): { category: Category; depth: number }[] {
  const out: { category: Category; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const c of all.filter(
      (x) => (x.parentId && all.some((p) => p.id === x.parentId) ? x.parentId : null) === parent,
    )) {
      out.push({ category: c, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

type Reply = Record<string, unknown> & { error?: { message?: string } };

async function read(url: string): Promise<Reply> {
  const response = await fetch(url);
  const body = (await response.json().catch(() => ({}))) as Reply;
  if (!response.ok) throw new Error(body.error?.message ?? "It could not be loaded.");
  return body;
}

async function put(url: string, value: unknown): Promise<Reply> {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(value),
  });
  const body = (await response.json().catch(() => ({}))) as Reply;
  if (!response.ok) throw new Error(body.error?.message ?? "It could not be saved.");
  return body;
}

export function useEntryExtras(id: string, withTerms: boolean) {
  const base = `/api/admin/entries/${id}`;
  const [categories, setCategories] = useState<Category[]>([]);
  const [terms, setTerms] = useState<Group<Terms> | null>(null);
  const [search, setSearch] = useState<Group<Search> | null>(null);
  const [card, setCard] = useState<Group<CardData> | null>(null);
  const [layout, setLayout] = useState<Group<string> | null>(null);
  const [choices, setChoices] = useState<LayoutChoice[]>([]);
  const [problems, setProblems] = useState<{ terms?: string; seo?: string }>({});

  useEffect(() => {
    let live = true;
    if (withTerms)
      read(`${base}/terms`)
        .then((body) => {
          if (!live) return;
          const selected = body["selected"] as { categoryIds: string[]; tags: string[] };
          setCategories(body["categories"] as Category[]);
          setTerms(group({ ...selected, draft: "" }));
        })
        .catch((e: Error) => live && setProblems((p) => ({ ...p, terms: e.message })));
    read(`${base}/seo`)
      .then((body) => {
        if (!live) return;
        setSearch(group(body["seo"] as Search));
        setCard(group(body["card"] as CardData));
      })
      .catch((e: Error) => live && setProblems((p) => ({ ...p, seo: e.message })));
    // No layouts made for pages: there is nothing to choose, and the section stays away.
    read(`${base}/layout`)
      .then((body) => {
        if (!live || !Array.isArray(body["choices"])) return;
        setChoices(body["choices"] as LayoutChoice[]);
        setLayout(group(String(body["layout"] ?? "")));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [base, withTerms]);

  const dirty = changed(terms) || changed(search) || changed(card) || changed(layout);

  /** Saves what changed. Returns what could not be saved, in words; empty when all went well. */
  async function save(): Promise<string[]> {
    const failed: string[] = [];
    const attempt = async (what: string, work: () => Promise<void>) => {
      try {
        await work();
      } catch (error) {
        failed.push(`${what}: ${(error as Error).message}`);
      }
    };
    if (terms && (changed(terms) || terms.now.draft))
      await attempt("the categories and tags", async () => {
        const body = await put(`${base}/terms`, {
          categoryIds: terms.now.categoryIds,
          tags: tagsToSave(terms.now),
        });
        setTerms(
          group({
            categoryIds: body["categoryIds"] as string[],
            tags: body["tags"] as string[],
            draft: "",
          }),
        );
      });
    const searchChanged = changed(search);
    const cardChanged = changed(card);
    if (searchChanged || cardChanged)
      await attempt("the featured image, excerpt or search settings", async () => {
        const body = await put(`${base}/seo`, {
          ...(searchChanged ? search!.now : {}),
          // Only what changed, so the other one is not written over.
          ...(cardChanged && card!.now.picture !== card!.saved.picture
            ? { picture: card!.now.picture }
            : {}),
          ...(cardChanged && card!.now.excerpt !== card!.saved.excerpt
            ? { excerpt: card!.now.excerpt }
            : {}),
        });
        if (searchChanged) setSearch(group(body["seo"] as Search));
        if (cardChanged) setCard(group(body["card"] as CardData));
      });
    if (changed(layout))
      await attempt("the template", async () => {
        const body = await put(`${base}/layout`, { layout: layout!.now });
        setLayout(group(String(body["layout"] ?? "")));
      });
    return failed;
  }

  const change =
    <T>(set: (update: (g: Group<T> | null) => Group<T> | null) => void) =>
    (next: Partial<T> | T) =>
      set((g) =>
        g
          ? {
              ...g,
              now:
                typeof next === "object" && next !== null
                  ? ({ ...(g.now as object), ...(next as object) } as T)
                  : (next as T),
            }
          : g,
      );

  return {
    categories,
    terms: terms?.now ?? null,
    setTerms: change<Terms>(setTerms),
    search: search?.now ?? null,
    setSearch: change<Search>(setSearch),
    card: card?.now ?? null,
    setCard: change<CardData>(setCard),
    layout: layout?.now ?? null,
    setLayout: change<string>(setLayout),
    choices,
    problems,
    dirty,
    save,
  };
}

export type EntryExtras = ReturnType<typeof useEntryExtras>;
