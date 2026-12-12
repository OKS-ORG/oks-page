// The entry editor (spec 03, sections 4 and 8): oks-ui's TextEditor with a Save button. The blocks are checked and
// repaired on the server before they are stored (ADR 0019): this component only sends them and reports what was fixed.
import {
  Button,
  registerBlock,
  TextEditor,
  type Block,
  type CustomBlockProps,
  type TextEditorHandle,
  type UploadHandler,
} from "oks-ui";
import { useRef, useState, type ReactNode } from "react";
import { EditorToolbar } from "./editor-tools.js";

/** The saved sections this page may link to; set by the editor on the page, read by the block that draws a link. */
let linkable: { id: string; name: string }[] = [];

/**
 * "Saved section" in the content (spec 05, 17.10): a block that holds only the id of a saved section. The editor shows
 * its name; the section's own blocks are put in place when the page is saved and drawn.
 */
function LinkedSectionBlock({ props, setProps, readOnly }: CustomBlockProps) {
  const id = typeof props["id"] === "string" ? props["id"] : "";
  const found = linkable.find((s) => s.id === id);
  const box = { border: "1px dashed currentColor", borderRadius: "4px", padding: "0.5rem 0.75rem" };
  if (found)
    return (
      <div role="group" aria-label={`Saved section: ${found.name}`} style={box}>
        <strong>Saved section: {found.name}</strong>
        <br />
        The same everywhere it is used. To change it, go to Design.
      </div>
    );
  if (id !== "")
    return (
      <div role="group" aria-label="Saved section not available" style={box}>
        This saved section is not available here. Take it off the page.
      </div>
    );
  if (readOnly) return <div style={box}>No saved section chosen.</div>;
  return (
    <div role="group" aria-label="Saved section" style={box}>
      <label>
        Saved section{" "}
        <select value="" onChange={(event) => setProps({ id: event.target.value })}>
          <option value="">Choose one…</option>
          {linkable.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

// Once, in the browser, before an editor is drawn.
if (typeof window !== "undefined")
  registerBlock({
    type: "linked-section",
    label: "Saved section",
    keywords: ["shared", "reuse", "linked"],
    defaultProps: { id: "" },
    render: LinkedSectionBlock,
    isEmpty: (block) => typeof block.props["id"] !== "string" || block.props["id"] === "",
  });

export interface SaveResult {
  /** One entry per repair the block checks made. */
  repairs: string[];
}

export interface EntryEditorProps {
  initialBlocks: Block[];
  /** Sends the blocks to the server, where the block checks run. */
  onSave: (blocks: Block[]) => Promise<SaveResult>;
  /** Tells the tab strip whether there are unsaved changes (the dot, D111). */
  onDirtyChange?: (dirty: boolean) => void;
  /** Called with the blocks after every change the writer makes (autosave listens to this). */
  onBlocksChange?: (blocks: Block[]) => void;
  /** The block types this content type may hold (EC-42 is enforced on the server as well). */
  allowedBlocks?: Block["type"][];
  label?: string;
  /** The saved sections the writer may link to (the block "Saved section" shows their names). */
  savedSections?: { id: string; name: string }[];
  /** Store a file the writer adds to an image, file or video block and give back its address. */
  onImageUpload?: UploadHandler;
  onFileUpload?: UploadHandler;
  onVideoUpload?: UploadHandler;
  /** Buttons above the editor, with the tools they may use (for example "Insert image from the library"). */
  toolbar?: (tools: EditorTools) => ReactNode;
  /** The screen saves with buttons of its own: it is handed the save, and no Save button is drawn here. */
  registerSave?: (save: () => Promise<void>) => void;
  /** Told which block the writer is in (or null), for the panel's "Selected block" tab. */
  onSelectedBlock?: (block: Block | null) => void;
  /** Drawn at the top of the paper under the toolbar (the title field), as the approved board has it. */
  head?: ReactNode;
  /** The window that picks a picture from the library; `insert` puts it after the block being written. */
  picturePicker?: (
    isOpen: boolean,
    close: () => void,
    insert: (src: string, alt: string) => void,
  ) => ReactNode;
}

export interface EditorTools {
  /** Adds an image block at the end of the content. */
  insertImage: (src: string, alt: string) => void;
  /** Adds blocks at the end of the content. */
  insertBlocks: (blocks: Block[]) => void;
  /** Puts other content into the editor (for example an unsaved copy the writer chose to bring back). */
  replaceBlocks: (blocks: Block[]) => void;
  undo: () => void;
  redo: () => void;
  /** Adds a paragraph after a block (or at the end) and puts the caret in it (the phone's + button). */
  addBlock: (afterId?: string) => void;
  /** Opens the library's window for a picture, which goes at the end (the phone's picture button). */
  pickPicture: () => void;
}

type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; repairs: number }
  | { kind: "error"; message: string };

export function EntryEditor({
  initialBlocks,
  onSave,
  onDirtyChange,
  onBlocksChange,
  allowedBlocks,
  label = "Content",
  savedSections,
  onImageUpload,
  onFileUpload,
  onVideoUpload,
  toolbar,
  registerSave,
  picturePicker,
  onSelectedBlock,
  head,
}: EntryEditorProps) {
  // The head is drawn above the editor until its place under the toolbar is ready (on the server, and the first moment).
  const [headPlaced, setHeadPlaced] = useState(false);
  linkable = savedSections ?? [];
  const editor = useRef<TextEditorHandle>(null);
  const [blocks, setBlocks] = useState(initialBlocks);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const dirty = useRef(false);
  const [picking, setPicking] = useState(false);
  /** The block a picture from the library goes after. */
  const pictureAfter = useRef<string | null>(null);
  const setDirty = (next: boolean) => {
    if (dirty.current === next) return;
    dirty.current = next;
    onDirtyChange?.(next);
  };
  const save = async () => {
    setStatus({ kind: "saving" });
    try {
      const result = await onSave(blocks);
      setDirty(false);
      setStatus({ kind: "saved", repairs: result.repairs.length });
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof Error ? error.message : "" });
    }
  };
  registerSave?.(save);
  const tools: EditorTools = {
    undo: () => editor.current?.undo(),
    redo: () => editor.current?.redo(),
    addBlock: (afterId) => editor.current?.insertBlock("paragraph", afterId),
    pickPicture: () => {
      if (!picturePicker) return;
      pictureAfter.current = null;
      setPicking(true);
    },
    replaceBlocks: (next) => {
      editor.current?.setBlocks(next);
      setBlocks(next);
      setDirty(true);
      onBlocksChange?.(next);
    },
    insertBlocks: (more) => {
      const current = editor.current?.getBlocks() ?? blocks;
      editor.current?.setBlocks([...current, ...more]);
    },
    insertImage: (src, alt) => {
      const current = editor.current?.getBlocks() ?? blocks;
      const image = {
        id: crypto.randomUUID(),
        type: "image",
        props: { src, alt },
        content: [],
        children: [],
      } as unknown as Block;
      editor.current?.setBlocks([...current, image]);
    },
  };
  const placePicture = (src: string, alt: string) => {
    const current = editor.current?.getBlocks() ?? blocks;
    const image = {
      id: crypto.randomUUID(),
      type: "image",
      props: { src, alt },
      content: [],
      children: [],
    } as unknown as Block;
    const at = current.findIndex((b) => b.id === pictureAfter.current);
    const index = at < 0 ? current.length : at + 1;
    editor.current?.setBlocks([...current.slice(0, index), image, ...current.slice(index)]);
  };
  return (
    <div className="oks-entry-editor">
      {toolbar ? <div className="oks-entry-toolbar">{toolbar(tools)}</div> : null}
      {headPlaced ? null : head}
      <TextEditor
        ref={editor}
        label={label}
        {...(onImageUpload ? { onImageUpload } : {})}
        {...(onFileUpload ? { onFileUpload } : {})}
        {...(onVideoUpload ? { onVideoUpload } : {})}
        value={blocks}
        {...(allowedBlocks ? { allowedBlocks } : {})}
        {...(onSelectedBlock ? { onSelectionChange: onSelectedBlock } : {})}
        onChange={(next) => {
          setBlocks(next);
          setDirty(true);
          onBlocksChange?.(next);
          setStatus({ kind: "idle" });
        }}
      />
      <EditorToolbar
        editor={editor}
        {...(allowedBlocks ? { allowedBlocks } : {})}
        hasSections={(savedSections ?? []).length > 0}
        {...(head !== undefined
          ? { head: headPlaced ? head : null, onHeadPlaced: setHeadPlaced }
          : {})}
        {...(onSelectedBlock ? { onPlace: onSelectedBlock } : {})}
        {...(picturePicker
          ? {
              onPicture: (after: string | null) => {
                pictureAfter.current = after;
                setPicking(true);
              },
            }
          : {})}
      />
      {picturePicker?.(picking, () => setPicking(false), placePicture)}
      <div className="oks-entry-actions">
        {registerSave ? null : (
          <Button color="primary" isDisabled={status.kind === "saving"} onPress={() => void save()}>
            Save
          </Button>
        )}
        <span
          role="status"
          {...(registerSave && status.kind === "saved" && status.repairs === 0
            ? { className: "oks-sr-only" }
            : {})}
        >
          {status.kind === "saving" ? "Saving…" : null}
          {status.kind === "saved"
            ? status.repairs === 0
              ? "Saved."
              : `Saved. We fixed ${status.repairs} ${status.repairs === 1 ? "thing" : "things"} that were not safe or not valid.`
            : null}
        </span>
        {status.kind === "error" ? (
          <span role="alert">
            Could not save{status.message ? `: ${status.message}` : ""}. Your changes are still
            here: try again.
          </span>
        ) : null}
      </div>
    </div>
  );
}
