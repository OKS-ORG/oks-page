#!/usr/bin/env node
// The command: the real terminal around `main`. Choices move with the arrow keys (terminal.ts draws them); each question
// clears itself once answered, and `main` writes the answer as one line, as on the board.
import { spawnSync } from "node:child_process";
import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";
import { main, type Io } from "./cli.js";
import { drawChoice, LABEL_WIDTH, pressKey } from "./terminal.js";

const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
const color = interactive && !process.env["NO_COLOR"];
const write = (text: string) => process.stdout.write(text);
const dim = (text: string) => (color ? `\x1b[90m${text}\x1b[0m` : text);
const accent = (text: string) => (color ? `\x1b[1;94m${text}\x1b[0m` : text);
/** Moves up over `lines` lines and clears them and everything below. */
const clearUp = (lines: number) => write(`\r${lines > 0 ? `\x1b[${lines}A` : ""}\x1b[0J`);
const prompt = (question: string, hint?: string) =>
  `${accent("◆")}  ${question.padEnd(LABEL_WIDTH)} ${hint ? dim(`(${hint}) `) : ""}`;

/** Esc or Ctrl+C: stop without writing anything. */
function stop(): never {
  write("\x1b[?25h\n");
  console.log("Stopped. Nothing was written.");
  process.exit(130);
}

type Key = { name?: string; ctrl?: boolean };

/** Reads keys one by one until `onKey` returns true. */
function readKeys(onKey: (text: string | undefined, key: Key) => boolean): Promise<void> {
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve) => {
    const listener = (text: string | undefined, key: Key | undefined) => {
      if (!onKey(text, key ?? {})) return;
      process.stdin.off("keypress", listener);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      resolve();
    };
    process.stdin.on("keypress", listener);
  });
}

const io: Io = {
  interactive,
  color,
  env: process.env,
  out: (text) => console.log(text),
  ask: async (question, hint) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const answer = (await rl.question(prompt(question, hint))).trim();
      clearUp(1);
      return answer;
    } finally {
      rl.close();
    }
  },
  askSecret: async (question) => {
    write(prompt(question, "not shown"));
    let typed = "";
    await readKeys((text, key) => {
      if (key.name === "escape" || (key.ctrl && key.name === "c")) stop();
      if (key.name === "return" || key.name === "enter") return true;
      if (key.name === "backspace") typed = typed.slice(0, -1);
      else if (text && !key.ctrl && text >= " ") typed += text;
      return false;
    });
    clearUp(0);
    return typed.trim();
  },
  choose: async (question, choices, start = 0) => {
    let index = start;
    let drawn = drawChoice(question, choices, index, color);
    write("\x1b[?25l" + drawn.join("\n"));
    await readKeys((_text, key) => {
      const result = pressKey(index, choices.length, key);
      if ("quit" in result) stop();
      if ("done" in result) return true;
      index = result.index;
      clearUp(drawn.length - 1);
      drawn = drawChoice(question, choices, index, color);
      write(drawn.join("\n"));
      return false;
    });
    clearUp(drawn.length - 1);
    write("\x1b[?25h");
    return index;
  },
  run: (command, args, cwd) =>
    spawnSync(command, args, { cwd, stdio: "inherit", shell: process.platform === "win32" })
      .status === 0,
};

main(process.argv.slice(2), io, process.env["npm_config_user_agent"]).then(
  (code) => process.exit(code),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
