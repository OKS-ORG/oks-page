// The installer's questions drawn as the board shows them (Batch 9, step 298): a diamond, the question, then the answers
// with a dot on the chosen one. The arrow keys move the dot, Enter takes it, Esc stops the installer. The drawing and the
// key handling are plain functions here, so they are tested without a terminal; bin.ts wires them to the real one.

export interface Choice {
  /** What is shown, for example "SQLite". */
  label: string;
  /** A short note after it, for example "no setup, best to start". */
  note?: string;
}

/** The width of the question column, as on the board. */
export const LABEL_WIDTH = 22;

const paint = (color: boolean, code: string, text: string) =>
  color ? `\x1b[${code}m${text}\x1b[0m` : text;

/** The lines of a question while it is being answered. Answers with notes go one under the other; short ones in a row. */
export function drawChoice(
  question: string,
  choices: Choice[],
  index: number,
  color = false,
): string[] {
  const dim = (t: string) => paint(color, "90", t);
  const accent = (t: string) => paint(color, "1;94", t);
  const strong = (t: string) => paint(color, "1", t);
  const item = (c: Choice, i: number) => {
    const text = `${i === index ? "●" : "○"} ${c.label}${c.note ? ` (${c.note})` : ""}`;
    return i === index ? accent(text) : dim(text);
  };
  const head = `${accent("◆")}  ${strong(question.padEnd(LABEL_WIDTH))} `;
  const lines = choices.some((c) => c.note)
    ? choices.map((c, i) => (i === 0 ? head : " ".repeat(LABEL_WIDTH + 4)) + item(c, i))
    : [head + choices.map(item).join("   ")];
  return [
    ...lines,
    dim(`${" ".repeat(LABEL_WIDTH + 4)}↑ ↓ or ← → to choose  ·  Enter to confirm  ·  Esc to quit`),
  ];
}

/** The one line a question leaves once it is answered. */
export function drawAnswered(question: string, answer: string, color = false): string {
  return paint(color, "90", `◇  ${question.padEnd(LABEL_WIDTH)} ${answer}`);
}

export type KeyResult = { index: number } | { done: number } | { quit: true };

/** What a key does: move the dot (it wraps round), take the answer, or stop. */
export function pressKey(
  index: number,
  count: number,
  key: { name?: string; ctrl?: boolean },
): KeyResult {
  if (key.name === "return" || key.name === "enter") return { done: index };
  if (key.name === "escape" || (key.ctrl && key.name === "c")) return { quit: true };
  if (key.name === "up" || key.name === "left") return { index: (index - 1 + count) % count };
  if (key.name === "down" || key.name === "right" || key.name === "tab")
    return { index: (index + 1) % count };
  return { index };
}
