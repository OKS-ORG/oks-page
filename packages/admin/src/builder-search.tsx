// "Search or jump to" in the page builder (step 336, board builder-search): one box for adding a widget or a ready section,
// finding a block on this page, going to another page and doing something to a block. Ctrl K (⌘K) opens it.
import { CommandPalette, type CommandPaletteItem } from "oks-ui";
import { useEffect, useState } from "react";

/** The groups, in the board's order. */
export const SEARCH_GROUPS = ["Add to the page", "On this page", "Go to", "Do"] as const;

export interface BuilderSearchProps {
  isOpen: boolean;
  onClose: () => void;
  /** What the builder itself offers for these words (widgets, sections, blocks, actions), each with its group. */
  local: (words: string, widgetsOnly: boolean) => CommandPaletteItem[];
  /** Pages and posts of the site for these words (the admin's own search); none when left out. */
  remote?: (words: string) => Promise<CommandPaletteItem[]>;
}

const order = (items: CommandPaletteItem[]) =>
  [...items].sort(
    (a, b) =>
      SEARCH_GROUPS.indexOf((a.group ?? "Do") as (typeof SEARCH_GROUPS)[number]) -
      SEARCH_GROUPS.indexOf((b.group ?? "Do") as (typeof SEARCH_GROUPS)[number]),
  );

export function BuilderSearch({ isOpen, onClose, local, remote }: BuilderSearchProps) {
  const [query, setQuery] = useState("");
  // Drawn inside the admin, so the look's colours and font reach it.
  const [host] = useState<Element | null>(() =>
    typeof document === "undefined" ? null : document.querySelector(".oks-admin"),
  );
  // The pages found, with the words they were found for: an answer for other words is not shown.
  const [found, setFound] = useState<{ words: string; items: CommandPaletteItem[] } | null>(null);
  const widgetsOnly = query.startsWith("/");
  const words = (widgetsOnly ? query.slice(1) : query).trim();
  // The site's pages are asked for once the words stop changing, and only for two letters or more.
  useEffect(() => {
    if (!remote || widgetsOnly || words.length < 2) return;
    let on = true;
    const wait = window.setTimeout(() => {
      void remote(words)
        .catch(() => [])
        .then((items) => on && setFound({ words, items: items.slice(0, 5) }));
    }, 200);
    return () => {
      on = false;
      window.clearTimeout(wait);
    };
  }, [remote, words, widgetsOnly]);
  const asking = !!remote && !widgetsOnly && words.length >= 2;
  const pages = asking && found?.words === words ? found.items : [];
  const loading = asking && found?.words !== words;
  const items = order([...local(words, widgetsOnly), ...pages]);
  return (
    <CommandPalette
      {...(host ? { container: host } : {})}
      isOpen={isOpen}
      zIndex={2000}
      onClose={() => {
        setQuery("");
        onClose();
      }}
      ariaLabel="Search or jump to"
      placeholder="Search widgets, this page, other pages…"
      emptyMessage={
        words.length === 0 ? "Type what you are looking for." : "Nothing found for these words."
      }
      items={items}
      emptyQueryItems={items}
      query={query}
      onQueryChange={setQuery}
      filter={() => items}
      isLoading={loading}
      onSelect={() => setQuery("")}
      footer={
        <span className="oks-bsearch-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>Enter</kbd> choose
          </span>
          <span>
            Type <kbd>/</kbd> for widgets only
          </span>
        </span>
      }
    />
  );
}
