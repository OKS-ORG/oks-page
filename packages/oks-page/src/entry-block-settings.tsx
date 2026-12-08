"use client";
// The "Selected block" tab of the writing editor's right panel (the approved board): the block the writer is in, and
// what can be set on it here. Alignment moved here from the toolbar (the founder, 7 December 2026); underlining stays on
// the keyboard and on the small bar over chosen words.
import { SegmentedControl, type Block } from "oks-ui";

const NAMES: Record<string, string> = {
  paragraph: "Paragraph",
  heading: "Heading",
  bulletList: "Bulleted list",
  numberedList: "Numbered list",
  taskList: "Checklist",
  quote: "Quote",
  callout: "Note box",
  codeBlock: "Code",
  image: "Picture",
  video: "Video",
  file: "File",
  embed: "Embed",
  bookmark: "Link card",
  divider: "Divider",
  table: "Table",
  columns: "Columns",
  toggle: "Fold-out",
};

/** The blocks whose words can be aligned (as oks-ui's editor allows). */
const ALIGNABLE = new Set(["paragraph", "heading", "quote"]);
/** The blocks with words that can be underlined. */
const WORDS = new Set([...ALIGNABLE, "bulletList", "numberedList", "taskList", "callout"]);

export type BlockAlign = "start" | "center" | "end";

const ALIGNS: { value: BlockAlign; label: string }[] = [
  { value: "start", label: "Left" },
  { value: "center", label: "Centre" },
  { value: "end", label: "Right" },
];

/** The blocks with the one given its new alignment. */
export function alignBlock(blocks: Block[], id: string, align: BlockAlign): Block[] {
  return blocks.map((block) =>
    block.id === id
      ? { ...block, props: { ...block.props, align } }
      : block.children?.length
        ? { ...block, children: alignBlock(block.children, id, align) }
        : block,
  );
}

export function BlockSettings({
  block,
  onAlign,
}: {
  block: Block | null;
  onAlign: (id: string, align: BlockAlign) => void;
}) {
  if (!block) {
    return (
      <section className="oks-side-card" aria-label="Selected block">
        <p>Choose a block in the text to see its settings here.</p>
      </section>
    );
  }
  const align = (block.props?.["align"] as BlockAlign | undefined) ?? "start";
  return (
    <section className="oks-side-card" aria-labelledby="block-heading">
      <h2 id="block-heading">{NAMES[block.type] ?? "Block"}</h2>
      {ALIGNABLE.has(block.type) ? (
        <SegmentedControl
          className="oks-side-align"
          aria-label="Alignment"
          options={ALIGNS}
          value={align}
          onChange={(value) => onAlign(block.id, value)}
        />
      ) : null}
      {WORDS.has(block.type) ? (
        <p>To underline words, select them, then press Ctrl+U.</p>
      ) : (
        <p>This block has no more settings here. Its own buttons are on the block.</p>
      )}
    </section>
  );
}
