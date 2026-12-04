// Writes packages/oks-page/src/site-files.ts: the files of a new site under app/ and its instrumentation.ts, as the installer writes them. `oks upgrade`
// reads it to add the files a newer version needs to an older site. A test compares it with the installer, so it cannot drift.
//
//   node scripts/write-site-files.mjs          (needs the installer built: pnpm build)
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const { projectFiles } = await import(
  pathToFileURL(join(root, "packages/create-oks-page/dist/generate.js")).href
);
const files = projectFiles(
  {
    dir: "site",
    database: "sqlite",
    storage: "local",
    packageManager: "npm",
    install: false,
    workspace: false,
  },
  "x".repeat(40),
).filter((f) => f.path.startsWith("app/") || f.path === "instrumentation.ts");
const body = files
  .map((f) => `  ${JSON.stringify(f.path)}: ${JSON.stringify(f.content)},`)
  .join("\n");
writeFileSync(
  join(root, "packages/oks-page/src/site-files.ts"),
  `// Written by scripts/write-site-files.mjs: do not edit by hand. The files of a new site under app/ (what \`oks upgrade\` adds).\nexport const SITE_FILES: Record<string, string> = {\n${body}\n};\n`,
);
console.log(`${files.length} files written`);
