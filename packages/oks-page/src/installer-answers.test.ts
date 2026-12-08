// The setup wizard starts with what the installer was told (step 298); a missing or odd file only means it starts empty.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readInstallerAnswers } from "./installer-answers";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "oks-answers-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const answers = (content: string) => {
  mkdirSync(join(dir, ".oks"), { recursive: true });
  writeFileSync(join(dir, ".oks", "setup.json"), content);
  return readInstallerAnswers(dir);
};

test("the name and the sample choice are read from .oks/setup.json", () => {
  expect(answers(JSON.stringify({ siteName: "  Anna's Garden ", samples: false }))).toEqual({
    siteName: "Anna's Garden",
    samples: false,
  });
});

test("no file, a broken file or odd values give nothing, and the wizard starts as before", () => {
  expect(readInstallerAnswers(dir)).toEqual({});
  expect(answers("{not json")).toEqual({});
  expect(answers("null")).toEqual({});
  expect(answers(JSON.stringify({ siteName: 42, samples: "no" }))).toEqual({});
  expect(answers(JSON.stringify({ siteName: "x".repeat(500) })).siteName).toHaveLength(200);
});
