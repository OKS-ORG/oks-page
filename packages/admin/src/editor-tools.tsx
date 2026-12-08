// TEMPORARY, still needed with oks-ui 1.7.0 (agreed by the founder, 1 December 2026; docs handoff/oks-ui-requests.md, 23): the writing
// editor's toolbar has no "Add", list, quote, link or picture button, and no place for ours. They are put into it here.
// Remove this file when oks-ui offers them.
import { Button, TextField, type Block, type BlockType, type TextEditorHandle } from "oks-ui";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

interface Choice {
  id: string;
  type: BlockType;
  props?: Record<string, unknown>;
  group: string;
  label: string;
  hint: string;
  icon: string;
}

const ICONS = {
  text: "M5 6h14M5 12h14M5 18h9",
  heading: "M6 5v14M18 5v14M6 12h12",
  bullets: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  numbers: "M10 6h10M10 12h10M10 18h10M4 5l1.5-.5V9M4 15h2l-2 3h2",
  quote: "M7 7h4v5a5 5 0 01-4 5M14 7h4v5a5 5 0 01-4 5",
  check: "M4 6l2 2 3-3M12 6h8M4 16l2 2 3-3M12 16h8",
  note: "M4 5h16v14H4zM12 9v4M12 16h.01",
  code: "M9 8l-4 4 4 4M15 8l4 4-4 4",
  picture: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01",
  video: "M4 6h16v12H4zM10 9l5 3-5 3z",
  file: "M7 3h7l4 4v14H7zM14 3v4h4",
  link: "M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1",
  embed: "M4 5h16v14H4zM4 9h16M7 7h.01",
  divider: "M4 12h16",
  table: "M4 5h16v14H4zM4 10h16M10 5v14",
  columns: "M4 5h7v14H4zM13 5h7v14h-7z",
  fold: "M6 9l6 6 6-6",
  plus: "M12 5v14M5 12h14",
  search: "M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12M16 16l4 4",
};

const GROUPS = ["Text", "Pictures and files", "Layout"];

const choice = (
  group: string,
  type: BlockType,
  label: string,
  hint: string,
  icon: string,
  props?: Record<string, unknown>,
): Choice => ({
  id: props ? `${type}:${Object.values(props).join("-")}` : type,
  type,
  group,
  label,
  hint,
  icon,
  ...(props ? { props } : {}),
});

const CHOICES: Choice[] = [
  choice("Text", "paragraph", "Paragraph", "Plain text", ICONS.text),
  choice("Text", "heading", "Heading", "A section title", ICONS.heading, { level: 2 }),
  choice("Text", "heading", "Small heading", "A title inside a section", ICONS.heading, {
    level: 3,
  }),
  choice("Text", "bulletList", "Bulleted list", "Points", ICONS.bullets),
  choice("Text", "numberedList", "Numbered list", "Steps in order", ICONS.numbers),
  choice("Text", "taskList", "Checklist", "Things to tick off", ICONS.check),
  choice("Text", "quote", "Quote", "Someone’s words", ICONS.quote),
  choice("Text", "callout", "Note box", "Words that stand out", ICONS.note),
  choice("Text", "codeBlock", "Code", "Computer code, kept as written", ICONS.code),
  choice("Pictures and files", "image", "Image", "From your library", ICONS.picture),
  choice("Pictures and files", "video", "Video", "A film on the page", ICONS.video),
  choice("Pictures and files", "file", "File", "A download", ICONS.file),
  choice("Pictures and files", "embed", "Embed", "Something from another site", ICONS.embed),
  choice("Pictures and files", "bookmark", "Link card", "A link with a title", ICONS.link),
  choice("Layout", "divider", "Divider", "A line between parts", ICONS.divider),
  choice("Layout", "table", "Table", "Rows and columns", ICONS.table),
  choice("Layout", "columns", "Columns", "Side by side", ICONS.columns),
  choice("Layout", "toggle", "Fold-out", "Text that opens on a press", ICONS.fold),
  choice("Layout", "linked-section", "Saved section", "The same on every page", ICONS.embed),
];

/** The blocks that are a line of words, so one can be turned into another. */
const LINES = new Set(["paragraph", "heading", "bulletList", "numberedList", "taskList", "quote"]);

const draw = (d: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="oks-tool-icon">
    <path d={d} />
  </svg>
);

const find = (blocks: Block[], id: string): Block | undefined => {
  for (const block of blocks) {
    if (block.id === id) return block;
    const inner = find(block.children ?? [], id);
    if (inner) return inner;
  }
  return undefined;
};

const change = (blocks: Block[], id: string, next: (block: Block) => Block): Block[] =>
  blocks.map((block) =>
    block.id === id
      ? next(block)
      : block.children?.length
        ? { ...block, children: change(block.children, id, next) }
        : block,
  );

const isEmptyLine = (block: Block | undefined): boolean =>
  block?.type === "paragraph" &&
  JSON.stringify(block.content ?? []).replace(/[^a-z0-9]/gi, "") === "";

export interface EditorToolbarProps {
  editor: RefObject<TextEditorHandle | null>;
  allowedBlocks?: BlockType[];
  /** Whether saved sections exist: without one, "Saved section" is not offered. */
  hasSections: boolean;
  /** Opens the library; the picture chosen is put after the block being written. Without it there is no picture button. */
  onPicture?: (after: string | null) => void;
  /** Drawn under the toolbar, at the top of the paper (the title), as the board has it. */
  head?: ReactNode;
  /** Told when `head` has its place under the toolbar; until then the editor draws it above itself. */
  onHeadPlaced?: (placed: boolean) => void;
  /** Told which block the writer moved into, by a press or the keyboard (the panel's "Selected block" tab). */
  onPlace?: (block: Block | null) => void;
}

export function EditorToolbar({
  editor,
  allowedBlocks,
  hasSections,
  onPicture,
  head,
  onHeadPlaced,
  onPlace,
}: EditorToolbarProps) {
  const placeTold = useRef(onPlace);
  useEffect(() => {
    placeTold.current = onPlace;
  });
  const allows = (type: string) => !allowedBlocks || allowedBlocks.includes(type);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hint, setHint] = useState("");
  // The Add panel opens under the Add button, as the board draws it; Escape or a press outside closes it.
  const panel = useRef<HTMLDivElement>(null);
  // What the panel's keys act on, as last drawn.
  const latest = useRef<{ shown: Choice[]; pick: (picked: Choice) => void }>({
    shown: [],
    pick: () => undefined,
  });
  const close = (back: boolean) => {
    setOpen(false);
    setQuery("");
    if (back) made.current?.start.querySelector<HTMLElement>(".oks-tool-add")?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const box = panel.current;
    box?.querySelector<HTMLInputElement>("input")?.focus();
    // The keys are taken here, before the editor around the toolbar sees them (it keeps Enter for itself).
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      } else if (event.key === "Enter" && (event.target as Element).tagName === "INPUT") {
        event.preventDefault();
        event.stopPropagation();
        const first = latest.current.shown[0];
        if (first) latest.current.pick(first);
      }
    };
    box?.addEventListener("keydown", key);
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!made.current?.start.contains(target)) close(false);
    };
    document.addEventListener("pointerdown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      box?.removeEventListener("keydown", key);
    };
  }, [open]);
  // The block being written, or the last one written: a press on the toolbar must not lose the place.
  const place = useRef<string | null>(null);
  // The two places in the editor's toolbar, and the one under it, made once.
  const made = useRef<{ start: HTMLElement; end: HTMLElement; head: HTMLElement } | null>(null);
  const [slots, setSlots] = useState<{
    start: HTMLElement;
    end: HTMLElement;
    head: HTMLElement;
  } | null>(null);

  // After every draw: the editor's bar may be new (it is drawn again after its own preview).
  useEffect(() => {
    const bar = editor.current?.element?.querySelector(".text-editor-toolbar");
    if (!bar) return;
    const make = (name: string) => {
      const slot = document.createElement("span");
      slot.className = `oks-tools oks-tools-${name}`;
      return slot;
    };
    made.current ??= {
      start: make("start"),
      end: make("end"),
      head: Object.assign(document.createElement("div"), { className: "oks-tools-head" }),
    };
    const { start, end, head: under } = made.current;
    if (start.parentElement !== bar) bar.prepend(start);
    if (under.previousElementSibling !== bar) bar.after(under);
    if (end.parentElement !== bar) {
      // After the letter styles and before the alignment, as the design orders them.
      const after = bar.querySelector('[aria-label="Underline"]');
      bar.insertBefore(end, after?.nextSibling ?? null);
    }
    setSlots(made.current);
  });
  const placed = slots !== null && head !== undefined;
  useEffect(() => onHeadPlaced?.(placed), [placed, onHeadPlaced]);

  useEffect(() => {
    const root = editor.current?.element;
    if (!root) return;
    const note = (event: Event) => {
      const row = (event.target as Element | null)?.closest?.("[data-block-id]");
      if (row && root.contains(row)) {
        place.current = row.getAttribute("data-block-id");
        setHint("");
        const id = place.current;
        // After the editor has taken the press, so a block it has just made is in its list.
        if (id)
          requestAnimationFrame(() =>
            placeTold.current?.(find(editor.current?.getBlocks() ?? [], id) ?? null),
          );
      }
    };
    root.addEventListener("focusin", note);
    root.addEventListener("pointerdown", note);
    return () => {
      root.removeEventListener("focusin", note);
      root.removeEventListener("pointerdown", note);
    };
  }, [slots]);

  const here = (): Block | undefined => {
    const blocks = editor.current?.getBlocks() ?? [];
    return (place.current ? find(blocks, place.current) : undefined) ?? blocks[blocks.length - 1];
  };

  // The line is drawn anew when its kind changes: the caret goes to its end once its words are there.
  const writeOn = (id: string) =>
    setTimeout(() => {
      editor.current?.focusBlock(id, "end");
      requestAnimationFrame(() => {
        const line = editor.current?.element?.querySelector<HTMLElement>(
          `[data-block-id="${id}"] [contenteditable="true"]`,
        );
        const chosen = window.getSelection();
        if (!line || !chosen) return;
        line.focus();
        const end = document.createRange();
        end.selectNodeContents(line);
        end.collapse(false);
        chosen.removeAllRanges();
        chosen.addRange(end);
      });
    }, 50);

  const add = (picked: Choice) => {
    const handle = editor.current;
    if (!handle) return;
    const current = here();
    if (picked.type === "image" && onPicture) {
      onPicture(current?.id ?? null);
      return;
    }
    const replace = isEmptyLine(current) ? current!.id : null;
    if (picked.props) {
      // A block with a setting of its own (a heading's size) is made here.
      const made = {
        id: crypto.randomUUID(),
        type: picked.type,
        props: picked.props,
        content: [],
        children: [],
      } as unknown as Block;
      const blocks = handle.getBlocks();
      const at = blocks.findIndex((b) => b.id === current?.id);
      const index = at < 0 ? blocks.length : at + 1;
      const next = [...blocks.slice(0, index), made, ...blocks.slice(index)];
      handle.setBlocks(next.filter((b) => b.id !== replace));
      writeOn(made.id);
      return;
    }
    handle.insertBlock(picked.type, current?.id);
    // The empty line it was asked from is not wanted any more.
    if (replace)
      requestAnimationFrame(() => {
        const blocks = editor.current?.getBlocks() ?? [];
        if (blocks.length > 1) editor.current?.setBlocks(blocks.filter((b) => b.id !== replace));
      });
  };

  /** Turns the line being written into a list or a quote, or back into a paragraph. */
  const turn = (type: "bulletList" | "numberedList" | "quote") => {
    const handle = editor.current;
    const current = here();
    if (!handle || !current) return;
    if (!LINES.has(current.type)) {
      handle.insertBlock(type, current.id);
      return;
    }
    const to = current.type === type ? "paragraph" : type;
    handle.setBlocks(
      change(handle.getBlocks(), current.id, (b) => ({ ...b, type: to, props: {} }) as Block),
    );
    writeOn(current.id);
  };

  /** The link window is the editor's own, opened from the small bar over the chosen words. */
  const link = () => {
    const button = editor.current?.element?.querySelector<HTMLButtonElement>(
      '.text-editor-bubble-menu button[aria-label*="ink"]',
    );
    if (button) {
      setHint("");
      button.click();
    } else setHint("Select the words to turn into a link first.");
  };

  const tool = (label: string, icon: string, onPress: () => void): ReactNode => (
    <Button
      variant="ghost"
      isIconOnly
      className="oks-tool"
      aria-label={label}
      title={label}
      onPress={onPress}
    >
      {draw(icon)}
    </Button>
  );

  const offered = CHOICES.filter(
    (c) => allows(c.type) && (c.type !== "linked-section" || hasSections),
  );
  const words = query.trim().toLowerCase();
  const shown = offered.filter(
    (c) => !words || `${c.label} ${c.hint} ${c.group}`.toLowerCase().includes(words),
  );
  const pick = (picked: Choice) => {
    close(false);
    // After the panel has given the page back.
    setTimeout(() => add(picked), 0);
  };
  useEffect(() => {
    latest.current = { shown, pick };
  });

  return (
    <>
      {slots
        ? createPortal(
            // A press here keeps the caret and the chosen words where they are.
            <span className="oks-tool-row" onMouseDown={(event) => event.preventDefault()}>
              <Button
                color="primary"
                className="oks-tool-add"
                aria-label="Add a block"
                aria-expanded={open}
                aria-haspopup="dialog"
                startContent={draw(ICONS.plus)}
                onPress={() => (open ? close(true) : setOpen(true))}
              >
                Add
              </Button>
            </span>,
            slots.start,
          )
        : null}
      {slots && open
        ? createPortal(
            <div ref={panel} className="oks-add-panel" role="dialog" aria-label="Add a block">
              <TextField
                className="oks-add-search"
                label="What do you want to add?"
                placeholder="What do you want to add?"
                startIcon={draw(ICONS.search)}
                value={query}
                onChange={setQuery}
              />
              {GROUPS.map((group) => {
                const inGroup = shown.filter((c) => c.group === group);
                if (inGroup.length === 0) return null;
                const id = `oks-add-${group.replace(/\W+/g, "-").toLowerCase()}`;
                return (
                  <div key={group} role="group" aria-labelledby={id}>
                    <p className="oks-add-group" id={id}>
                      {group}
                    </p>
                    <div className="oks-add-grid">
                      {inGroup.map((c) => (
                        <Button
                          key={c.id}
                          variant="ghost"
                          className="oks-add-item"
                          aria-label={`${c.label}: ${c.hint}`}
                          startContent={draw(c.icon)}
                          onPress={() => pick(c)}
                        >
                          <span className="oks-add-name">{c.label}</span>
                          <span className="oks-add-hint">{c.hint}</span>
                        </Button>
                      ))}
                    </div>
                  </div>
                );
              })}
              {shown.length === 0 ? (
                <p className="oks-add-none" role="status">
                  Nothing matches “{query.trim()}”.
                </p>
              ) : null}
            </div>,
            slots.start,
          )
        : null}
      {slots
        ? createPortal(
            <span className="oks-tool-row" onMouseDown={(event) => event.preventDefault()}>
              {tool("Add a link", ICONS.link, link)}
              {allows("bulletList")
                ? tool("Bulleted list", ICONS.bullets, () => turn("bulletList"))
                : null}
              {allows("numberedList")
                ? tool("Numbered list", ICONS.numbers, () => turn("numberedList"))
                : null}
              {allows("quote") ? tool("Quote", ICONS.quote, () => turn("quote")) : null}
              {onPicture && allows("image")
                ? tool("Insert image from the library", ICONS.picture, () =>
                    onPicture(here()?.id ?? null),
                  )
                : null}
            </span>,
            slots.end,
          )
        : null}
      {slots && head !== undefined ? createPortal(head, slots.head) : null}
      <p className="oks-tool-hint" role="status">
        {hint}
      </p>
    </>
  );
}
