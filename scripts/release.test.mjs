// The packages are ready to be published: what npm needs is in each package.json, and they can be published in an order
// where every package comes after the ones it needs.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { FILES, inOrder, packages } from "./release.mjs";

const list = packages();

describe("the packages are ready to publish", () => {
  test("every package is public, has a licence, a repository, the same version and says what it publishes", () => {
    expect(list.length).toBeGreaterThanOrEqual(15);
    const versions = new Set(list.map((p) => p.json.version));
    expect(versions.size, [...versions].join(", ")).toBe(1);
    for (const { json } of list) {
      expect(json.private, json.name).toBeUndefined();
      expect(json.license, json.name).toBe("MIT");
      expect(json.repository?.url, json.name).toContain("github.com/OKS-ORG/oks-page");
      expect(json.publishConfig, json.name).toEqual({ access: "public" });
      expect(json.files, json.name).toContain("dist");
      expect(json.engines, json.name).toEqual({ node: ">=22" });
    }
  });

  // The release script writes each package's list of published files; a file missing from it is missing from npm.
  test("the release writes the same list of files as the package has now", () => {
    for (const { json } of list)
      expect(FILES[json.name] ?? ["dist"], json.name).toEqual(json.files);
  });

  test("every file a package offers, imports or points a style sheet at is published", () => {
    const source = (dir) =>
      existsSync(dir)
        ? readdirSync(dir, { recursive: true, withFileTypes: true })
            .filter((e) => e.isFile())
            .map((e) => join(e.parentPath, e.name))
        : [];
    let checked = 0;
    for (const { json, dir } of list) {
      const published = (file) => json.files.some((f) => file === f || file.startsWith(`${f}/`));
      const needed = new Set();
      const exported = (value) =>
        typeof value === "string" ? [value] : Object.values(value ?? {}).flatMap(exported);
      for (const target of exported(json.exports))
        if (!target.includes("*")) needed.add(target.replace(/^\.\//, ""));
      for (const file of source(join(dir, "src"))) {
        if (/\.test\.tsx?$/.test(file)) continue;
        const text = readFileSync(file, "utf8");
        if (file.endsWith(".css"))
          for (const [, to] of text.matchAll(/url\("\.\/([^"]+)"\)/g)) needed.add(`src/${to}`);
        else if (/\.tsx?$/.test(file))
          for (const [, to] of text.matchAll(/^import "\.\.\/(src\/[^"]+)";/gm)) needed.add(to);
      }
      for (const file of needed) {
        checked += 1;
        expect(published(file), `${json.name}: ${file} is not in "files"`).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(5);
  });

  test("every package has a README and the licence in its own folder, so npm shows them", () => {
    for (const { json, dir } of list) {
      expect(existsSync(join(dir, "README.md")), `${json.name} README.md`).toBe(true);
      expect(readFileSync(join(dir, "LICENSE"), "utf8"), `${json.name} LICENSE`).toBe(
        readFileSync(join(dir, "..", "..", "LICENSE"), "utf8"),
      );
      expect(readFileSync(join(dir, "README.md"), "utf8"), `${json.name} README`).not.toContain(
        "CMS-Docs",
      );
    }
  });

  test("the order puts every package after the packages it needs, without a circle", () => {
    const order = inOrder(list).map((p) => p.json.name);
    expect(new Set(order).size).toBe(list.length);
    for (const pkg of list) {
      for (const dep of Object.keys(pkg.json.dependencies ?? {})) {
        if (order.includes(dep)) {
          expect(order.indexOf(dep), `${dep} before ${pkg.json.name}`).toBeLessThan(
            order.indexOf(pkg.json.name),
          );
        }
      }
    }
  });

  test("packages of this product link to each other with workspace:* (the publish step writes the version)", () => {
    const names = new Set(list.map((p) => p.json.name));
    for (const { json } of list) {
      for (const [dep, range] of Object.entries(json.dependencies ?? {})) {
        if (names.has(dep)) expect(range, `${json.name} -> ${dep}`).toBe("workspace:*");
      }
    }
  });
});

// Step 291: the founder releases from GitHub. npm trusts the workflow file by its name, so the name and these rules matter.
describe("the release workflow on GitHub", () => {
  const workflow = readFileSync(
    join(import.meta.dirname, "../.github/workflows/release.yml"),
    "utf8",
  );

  test("runs only when started by hand, may ask for an identity token, and publishes with the release script", () => {
    expect(workflow).toContain("\non:\n  workflow_dispatch:\n");
    expect(workflow).toContain("id-token: write");
    expect(workflow).toContain("contents: read");
    expect(workflow).toContain('node scripts/release.mjs --publish --tag "$NPM_TAG"');
    expect(workflow).toContain("npm install --global npm@^11.5.1");
  });

  test("publishes only a commit on main whose CI check is green", () => {
    expect(workflow).toContain('git merge-base --is-ancestor "$sha" origin/main');
    expect(workflow).toContain("--workflow ci.yml --commit");
    expect(workflow).toContain('test "$result" = "success"');
  });

  test("gives npm no token, which would stop trusted publishing, and puts no input straight into a command", () => {
    expect(workflow).not.toMatch(/^\s*registry-url:/m);
    expect(workflow).not.toContain("NODE_AUTH_TOKEN");
    expect(workflow).not.toMatch(/run:[^\n]*\$\{\{ *inputs\./);
  });
});
