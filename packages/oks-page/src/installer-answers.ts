// What the installer was told (create-oks-page writes .oks/setup.json): the setup wizard starts with these filled in.
// A missing or broken file only means the wizard starts empty, as it did before.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface InstallerAnswers {
  siteName?: string;
  samples?: boolean;
}

/** Reads the answers from `<dir>/.oks/setup.json`. Anything unexpected is left out. */
export function readInstallerAnswers(dir: string = process.cwd()): InstallerAnswers {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(dir, ".oks", "setup.json"), "utf8"));
  } catch {
    return {};
  }
  if (!raw || typeof raw !== "object") return {};
  const { siteName, samples } = raw as Record<string, unknown>;
  const answers: InstallerAnswers = {};
  if (typeof siteName === "string" && siteName.trim())
    answers.siteName = siteName.trim().slice(0, 200);
  if (typeof samples === "boolean") answers.samples = samples;
  return answers;
}
