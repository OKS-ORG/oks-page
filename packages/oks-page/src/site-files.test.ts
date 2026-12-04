// `oks upgrade` (UPG-01 to UPG-03): the list of site files it adds is the one the installer writes, it adds only what is missing,
// and a file the owner changed is left as it is.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { projectFiles } from "../../create-oks-page/src/generate";
import { OLDER_SITE_FILES, START_SCRIPT, upgradeCommand } from "./cli-commands";
import { SITE_FILES } from "./site-files";

describe("oks upgrade", () => {
  let dir = "";
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "oks-upgrade-"));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const lines = () => {
    const out: string[] = [];
    return { out, say: (t: string) => void out.push(t) };
  };

  test("UPG-01: the list is what the installer writes under app/ (run: node scripts/write-site-files.mjs when it changes)", () => {
    const written = Object.fromEntries(
      projectFiles(
        {
          dir: "site",
          database: "sqlite",
          storage: "local",
          packageManager: "npm",
          install: false,
          workspace: false,
        },
        "x".repeat(40),
      )
        .filter((f) => f.path.startsWith("app/") || f.path === "instrumentation.ts")
        .map((f) => [f.path, f.content]),
    );
    expect(SITE_FILES).toEqual(written);
    expect(Object.keys(SITE_FILES)).toContain("app/admin/account/profile/page.tsx");
    expect(Object.keys(SITE_FILES)).toContain("app/api/admin/profile/route.ts");
  });

  test("UPG-02: an older site gets the files it lacks, and a file it has is not touched", () => {
    writeFileSync(join(dir, "package.json"), "{}");
    mkdirSync(join(dir, "app/admin/account/appearance"), { recursive: true });
    writeFileSync(join(dir, "app/admin/account/appearance/page.tsx"), "// mine\n");
    const first = lines();
    expect(upgradeCommand(first.say, dir)).toBe(0);
    expect(first.out).toContain("Added app/admin/account/profile/page.tsx");
    expect(first.out).toContain("Added app/api/admin/profile/route.ts");
    expect(first.out.some((l) => l.includes("appearance/page.tsx"))).toBe(false);
    expect(readFileSync(join(dir, "app/admin/account/appearance/page.tsx"), "utf8")).toBe(
      "// mine\n",
    );
    expect(existsSync(join(dir, "app/admin/account/profile/page.tsx"))).toBe(true);
    expect(first.out.at(-1)).toMatch(/files added\. Build the site again/);
  });

  test("UPG-04: a page file still exactly as an older version wrote it is brought up to date; a changed one is left (step 265)", () => {
    writeFileSync(join(dir, "package.json"), "{}");
    mkdirSync(join(dir, "app/[[...slug]]"), { recursive: true });
    const page = join(dir, "app/[[...slug]]/page.tsx");
    writeFileSync(page, 'export { default, generateMetadata } from "oks-page/site";\n');
    const first = lines();
    expect(upgradeCommand(first.say, dir)).toBe(0);
    expect(first.out).toContain("Updated app/[[...slug]]/page.tsx");
    expect(readFileSync(page, "utf8")).toBe(SITE_FILES["app/[[...slug]]/page.tsx"]);
    expect(first.out.at(-1)).toMatch(/files added, 1 file updated\. Build the site again/);
    writeFileSync(page, 'export { default, generateMetadata } from "oks-page/site"; // mine\n');
    const second = lines();
    upgradeCommand(second.say, dir);
    expect(second.out).toEqual([
      "The site has every file this version needs. Nothing was changed.",
    ]);
  });

  test("UPG-06: an instrumentation.ts still as an older installer wrote it also gets the logger of failing requests; a changed one is left (step 286)", () => {
    writeFileSync(join(dir, "package.json"), "{}");
    mkdirSync(join(dir, "app"));
    const file = join(dir, "instrumentation.ts");
    writeFileSync(file, OLDER_SITE_FILES["instrumentation.ts"]![0]!);
    const first = lines();
    expect(upgradeCommand(first.say, dir)).toBe(0);
    expect(first.out).toContain("Updated instrumentation.ts");
    expect(readFileSync(file, "utf8")).toBe(SITE_FILES["instrumentation.ts"]);
    expect(SITE_FILES["instrumentation.ts"]).toContain("onRequestError");
    writeFileSync(file, 'export { register } from "oks-page/instrumentation"; // mine\n');
    const second = lines();
    upgradeCommand(second.say, dir);
    expect(readFileSync(file, "utf8")).toContain("// mine");
  });

  test("UPG-05: a start script still as the installer wrote it now uses every core; one the owner changed is left (step 266)", () => {
    mkdirSync(join(dir, "app"));
    upgradeCommand(() => {}, dir);
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ name: "s", scripts: { build: "next build", start: "next start" } }, null, 2),
    );
    const first = lines();
    expect(upgradeCommand(first.say, dir)).toBe(0);
    expect(first.out).toContain("Updated package.json (npm start now uses every processor core)");
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    expect(pkg.scripts).toEqual({ build: "next build", start: START_SCRIPT });
    expect(pkg.name).toBe("s");
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ scripts: { start: "next start -p 4000" } }),
    );
    const second = lines();
    upgradeCommand(second.say, dir);
    expect(second.out).toEqual([
      "The site has every file this version needs. Nothing was changed.",
    ]);
  });

  test("UPG-03: with everything there it says so and changes nothing; outside a site it says what is wrong", () => {
    writeFileSync(join(dir, "package.json"), "{}");
    mkdirSync(join(dir, "app"));
    expect(upgradeCommand(() => {}, dir)).toBe(0);
    const second = lines();
    expect(upgradeCommand(second.say, dir)).toBe(0);
    expect(second.out).toEqual([
      "The site has every file this version needs. Nothing was changed.",
    ]);
    const empty = mkdtempSync(join(tmpdir(), "oks-not-a-site-"));
    const third = lines();
    expect(upgradeCommand(third.say, empty)).toBe(1);
    expect(third.out[0]).toMatch(/^Problem: this is not the folder of a site/);
    rmSync(empty, { recursive: true, force: true });
  });
});
