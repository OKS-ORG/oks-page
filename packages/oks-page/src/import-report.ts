// What an import's report card says (the "Tools: Import and export" board): its figures, what was made safe, what needs a
// person, and the same as a text file to keep.
import type { ImportReport } from "@oks-page/core";

export interface ReportCard {
  /** "Import from HTML finished" */
  title: string;
  /** The file or files, and when. */
  from: string;
  figures: { value: number; label: string }[];
  fixed: string[];
  needs: string[];
}

export const filesWords = (names: string[]): string =>
  names.length === 0
    ? ""
    : names.length === 1
      ? names[0]!
      : `${names[0]} and ${names.length - 1} more`;

/** Each line once, with the pages it is about: "Removed a script. (About us, Contact)". */
function gathered(lines: [string, string][]): string[] {
  const about = new Map<string, string[]>();
  for (const [line, title] of lines) about.set(line, [...(about.get(line) ?? []), title]);
  return [...about].map(([line, titles]) => {
    const named = titles.slice(0, 3).join(", ");
    return `${line} (${named}${titles.length > 3 ? ` and ${titles.length - 3} more` : ""})`;
  });
}

/** The card of an import of Markdown or HTML files. */
export function filesCard(
  kind: string,
  type: "page" | "post",
  report: ImportReport,
  names: string[],
  when: string,
): ReportCard {
  const lines = (pick: (item: ImportReport["items"][number]) => string[]) =>
    report.items.flatMap((item) => pick(item).map((line): [string, string] => [line, item.title]));
  return {
    title: `Import from ${kind} finished`,
    from: `${filesWords(names)} · ${when}`,
    figures: [
      { value: report.created, label: type === "page" ? "Pages" : "Posts" },
      { value: report.published, label: "Published" },
      { value: report.created - report.published, label: "Drafts" },
      { value: report.skipped, label: "Skipped" },
    ],
    fixed: gathered(lines((item) => item.fixed ?? [])),
    needs: gathered(lines((item) => [...(item.needs ?? []), ...(item.note ? [item.note] : [])])),
  };
}

export interface BundleReply {
  counts: { entries: number; media: number; menus: number; settings: number };
  skippedThemes?: string[];
}

/** The card of an oks.page file put on this site. */
export function bundleCard(reply: BundleReply, name: string, when: string): ReportCard {
  const skipped = reply.skippedThemes ?? [];
  return {
    title: "Import from an oks.page file finished",
    from: `${name} · ${when}`,
    figures: [
      { value: reply.counts.entries, label: "Pages and posts" },
      { value: reply.counts.media, label: "Media files" },
      { value: reply.counts.menus, label: "Menus" },
      { value: reply.counts.settings, label: "Settings" },
    ],
    fixed: [],
    needs:
      skipped.length > 0
        ? [`The look of ${skipped.join(", ")} was not taken: this site does not have that theme.`]
        : [],
  };
}

/** The card as a text file. */
export function reportText(card: ReportCard): string {
  const part = (heading: string, lines: string[]) =>
    lines.length > 0 ? ["", heading, ...lines.map((line) => `- ${line}`)] : [];
  return [
    card.title,
    card.from,
    "",
    ...card.figures.map((f) => `${f.label}: ${f.value}`),
    ...part("Made safe or tidied", card.fixed),
    ...part("Needs you", card.needs),
    "",
  ].join("\n");
}
