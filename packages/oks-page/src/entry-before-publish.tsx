"use client";
// The post board's "Before you publish": a short list of what a good post has, worked out from the post as it is
// now. Advice only; the publish check on the server still decides what may go live.
import { Button } from "oks-ui";
import { EditorIcon } from "./editor-icons";
import { PanelSection } from "./panel-section";

/** Pictures without a description that are not marked as decoration (as the publish check counts them). */
export function picturesWithoutWords(blocks: unknown): number {
  if (!Array.isArray(blocks)) return 0;
  let count = 0;
  for (const raw of blocks) {
    const block = raw as { type?: string; props?: Record<string, unknown>; children?: unknown };
    if (block.type === "image") {
      const alt = block.props?.["alt"];
      if (block.props?.["decorative"] !== true && !(typeof alt === "string" && alt.trim() !== ""))
        count++;
    }
    count += picturesWithoutWords(block.children);
  }
  return count;
}

export function BeforePublish({
  hasTitle,
  hasSummary,
  hasCover,
  missingWords,
  minutes,
  onFix,
}: {
  hasTitle: boolean;
  hasSummary: boolean;
  hasCover: boolean;
  missingWords: number;
  minutes: number;
  /** Opens the Check tab, where each picture can be described or marked as decoration. */
  onFix: () => void;
}) {
  const rows: { ok: boolean; words: string; fix?: boolean }[] = [
    {
      ok: hasTitle && hasSummary,
      words:
        hasTitle && hasSummary
          ? "Title and summary"
          : hasTitle
            ? "Add a short summary"
            : "Add a title",
    },
    { ok: hasCover, words: hasCover ? "Cover picture" : "No cover picture yet" },
    ...(missingWords > 0
      ? [
          {
            ok: false,
            words: `${missingWords} ${missingWords === 1 ? "image has" : "images have"} no description`,
            fix: true,
          },
        ]
      : [{ ok: true, words: "Every image has a description" }]),
    { ok: true, words: `Reading time ${minutes} min` },
  ];
  return (
    <PanelSection title="Before you publish">
      <ul className="oks-side-checks">
        {rows.map((row) => (
          <li key={row.words} data-ok={row.ok ? "true" : "false"}>
            <EditorIcon name={row.ok ? "ok" : "warn"} />
            <span>{row.words}</span>
            {row.fix ? (
              <Button variant="link" className="oks-side-go" onPress={onFix}>
                Fix
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </PanelSection>
  );
}
