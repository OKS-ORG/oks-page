import {
  compare,
  countColours,
  countCorners,
  countScreen,
  countSpacing,
  countTextSizes,
} from "./ui-rules.mjs";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";
import { compareRequests, countRequests } from "./admin-requests.mjs";
import { checkBrandName } from "./brand-name.mjs";
import { checkFieldQueries } from "./field-queries.mjs";
import { findFullLoads } from "./full-loads.mjs";
import { checkNoBlocksToHtml } from "./no-blocks-to-html.mjs";
import { checkOneReact } from "./one-react.mjs";

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), "oks-check-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

test("AD-47: two versions of React fail, one passes", () => {
  const bad = fixture({
    "node_modules/.pnpm/react@19.3.1/x": "",
    "node_modules/.pnpm/react@18.3.1/x": "",
  });
  expect(checkOneReact(bad)).toHaveLength(1);
  const good = fixture({
    "node_modules/.pnpm/react@19.3.1/x": "",
    "node_modules/.pnpm/react-dom@19.3.1_react@19.3.1/x": "",
  });
  expect(checkOneReact(good)).toEqual([]);
});

test("AD-47: one version with two peer sets fails", () => {
  const bad = fixture({
    "node_modules/.pnpm/react-dom@19.3.1_react@19.3.1/x": "",
    "node_modules/.pnpm/react-dom@19.3.1_react@19.3.0/x": "",
  });
  expect(checkOneReact(bad)).toHaveLength(1);
});

test("EC-32: blocksToHtml in product code fails; a test file may mention it", () => {
  const bad = fixture({ "packages/renderer/src/a.ts": 'import { blocksToHtml } from "oks-ui";\n' });
  expect(checkNoBlocksToHtml(bad)).toHaveLength(1);
  const ok = fixture({
    "packages/renderer/src/a.ts": "export const a = 1;\n",
    "packages/renderer/src/a.test.ts": "blocksToHtml;\n",
  });
  expect(checkNoBlocksToHtml(ok)).toEqual([]);
});

test("D84: the bare product name in code fails; the scope and the package in an import pass", () => {
  const brand = JSON.stringify({ product: "oks-page" });
  const bad = fixture({
    "brand.json": brand,
    "packages/cli/src/a.ts": 'export const n = "oks-page";\n',
  });
  expect(checkBrandName(bad)).toHaveLength(1);
  const ok = fixture({
    "brand.json": brand,
    "packages/cli/src/a.ts":
      'import { x } from "@oks-page/core";\nimport { w } from "oks-page/next";\nexport { default } from "oks-page/layout";\n',
  });
  expect(checkBrandName(ok)).toEqual([]);
  // The name in text, even on a line that also has an import of the package, still fails.
  const both = fixture({
    "brand.json": brand,
    "packages/cli/src/a.ts": 'import { w } from "oks-page/next"; const n = "oks-page";\n',
  });
  expect(checkBrandName(both)).toHaveLength(1);
});

test("DM-19: a raw JSON operator outside the field builder fails; inside it, and in a test, passes", () => {
  const bad = fixture({
    "packages/core/src/list.ts": "const q = `select * from entries order by fields ->> 'price'`;\n",
  });
  expect(checkFieldQueries(bad)).toHaveLength(1);
  const bad2 = fixture({ "packages/core/src/list.ts": "sql`json_extract(fields, '$.price')`;\n" });
  expect(checkFieldQueries(bad2)).toHaveLength(1);
  const ok = fixture({
    "packages/db/src/fields/expression.ts": "const e = `(\"fields\" ->> '$.x')`;\n",
    "packages/db/src/fields/fields.test.ts": "json_extract(fields);\n",
    "packages/core/src/list.ts": "export const a = 1;\n",
  });
  expect(checkFieldQueries(ok)).toEqual([]);
});

test("the rules for screens: plain controls and inline styles are counted, not oks-ui parts", () => {
  expect(countScreen('<Button>Go</Button><TextField label="A" />')).toBe(0);
  expect(
    countScreen('<button type="button">Go</button><input /><div style={{ margin: 4 }} />'),
  ).toBe(3);
});
test("the rules for screens: only spacing off the scale is counted", () => {
  expect(countSpacing(".a { padding: 8px 16px; margin: 0 auto; gap: 1rem; width: 13px; }")).toBe(0);
  expect(countSpacing(".a { padding: 10px 14px; margin-top: 0.35rem; /* gap: 7px */ }")).toBe(3);
});
test("the rules for screens: text sizes, corners and written colours are counted", () => {
  expect(countTextSizes(".a { font-size: 14px; } .b { font-size: var(--x); }")).toBe(0);
  expect(countTextSizes(".a { font-size: 15px; } .b { font-size: 2rem; }")).toBe(1);
  expect(
    countCorners(".a { border-radius: 8px 8px 0 0; } .b { border-start-end-radius: 50%; }"),
  ).toBe(0);
  expect(countCorners(".a { border-radius: 10px; } .b { border-end-end-radius: 6px; }")).toBe(2);
  expect(countColours(".a { color: var(--adm-ink); } /* #fff */ #main { }")).toBe(0);
  expect(countColours(".a { color: #fff; box-shadow: 0 0 1px rgba(0, 0, 0, 0.1); }")).toBe(2);
});
test("the rules for screens: a count may go down but never up, and a new file starts at zero", () => {
  expect(compare({ "a.tsx": 2 }, { "a.tsx": 2 })).toEqual([]);
  expect(compare({ "a.tsx": 3, "new.tsx": 1 }, { "a.tsx": 2 })).toHaveLength(2);
  expect(compare({}, { "a.tsx": 2 })[0]).toContain("fewer than before");
});

test("Q6: hand-written requests are counted in the admin's browser code only, and may only go down", () => {
  const root = fixture({
    "packages/oks-page/src/a.tsx": '"use client";\nawait fetch("/x");\nawait fetch("/y");\n',
    "packages/oks-page/src/server.ts": 'await fetch("/x");\n',
    "packages/oks-page/src/a.test.tsx": '"use client";\nfetch("/x");\n',
    "packages/oks-page/src/admin-request.ts": '"use client";\nfetch(url);\n',
    "packages/admin/src/b.tsx": '"use client";\nwindow.fetch("/x"); refetch("/y"); fetch("/z");\n',
  });
  const found = countRequests(root);
  expect(found).toEqual({ "packages/admin/src/b.tsx": 1, "packages/oks-page/src/a.tsx": 2 });
  expect(compareRequests(found, 3)).toEqual([]);
  expect(compareRequests(found, 2)[0]).toContain("at most 2 allowed");
  expect(compareRequests(found, 4)[0]).toContain("set MOST to 3");
});

test("step 292: a full page load written in the admin's code is refused; the navigation fallback and the public site are not", () => {
  const root = fixture({
    "packages/oks-page/src/a.tsx": 'window.location.assign("/admin");\nlocation.reload();\n',
    "packages/oks-page/src/b.tsx":
      'window.location.href = "/admin";\nif (location.href === x) go();\n',
    "packages/oks-page/src/c.tsx": 'adminMove("/admin"); adminReload();\n',
    "packages/oks-page/src/a.test.tsx": "window.location.reload();\n",
    "packages/oks-page/src/admin-navigation.tsx": "window.location.assign(href);\n",
    "packages/oks-page/src/site-error.tsx": "window.location.reload();\n",
  });
  expect(findFullLoads(root)).toEqual({
    "packages/oks-page/src/a.tsx": 2,
    "packages/oks-page/src/b.tsx": 1,
  });
});
