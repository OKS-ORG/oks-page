// Prepares and publishes the packages that make up the product.
//
//   node scripts/release.mjs                 check every package and pack it (nothing is sent anywhere)
//   node scripts/release.mjs --version 0.1.0-beta.1   set one version in every package and in the packages' links to each other
//   node scripts/release.mjs --publish       build, check, and publish in dependency order to npm
//   node scripts/release.mjs --publish --dry-run   the same, but npm only reports what it would send
//
// Publishing needs `npm login` first (done by a person). The tag defaults to "beta" so that nobody
// gets a first release by accident; pass --tag latest for a stable one.
//
// On GitHub (.github/workflows/release.yml) no one logs in: npm trusts that workflow (trusted publishing). There each
// package is packed by pnpm, which writes the real versions in place of "workspace:*", and sent by npm itself, which
// proves to npm where it runs; a package whose version is already on npm is skipped, so a stopped run can be run again.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};

/** What each package puts in its published folder, besides package.json, README and LICENSE. */
export const FILES = {
  "@oks-page/admin": [
    "dist",
    "src/design/tokens.css",
    "src/design/frame.css",
    "src/design/dashboard.css",
    "src/design/lists.css",
    "src/design/media.css",
    "src/design/editor.css",
    "src/design/website.css",
    "src/logo.svg",
    "src/logo-dark.svg",
  ],
  "@oks-page/db": ["dist", "drizzle"],
  [JSON.parse(readFileSync(join(root, "brand.json"), "utf8")).product]: [
    "dist",
    "bin",
    "cache-handlers",
    "src/site.css",
  ],
};

export function packages() {
  const found = [];
  for (const name of readdirSync(join(root, "packages")).sort()) {
    const file = join(root, "packages", name, "package.json");
    if (!existsSync(file)) continue;
    found.push({
      dir: join(root, "packages", name),
      file,
      json: JSON.parse(readFileSync(file, "utf8")),
    });
  }
  return found;
}

function save(pkg) {
  writeFileSync(pkg.file, JSON.stringify(pkg.json, null, 2) + "\n");
}

/** Packages in the order they must be published: a package comes after everything it depends on. */
export function inOrder(list) {
  const names = new Set(list.map((p) => p.json.name));
  const done = new Set();
  const out = [];
  const visit = (pkg, trail = []) => {
    if (done.has(pkg.json.name)) return;
    if (trail.includes(pkg.json.name))
      throw new Error(
        `packages depend on each other in a circle: ${[...trail, pkg.json.name].join(" > ")}`,
      );
    const deps = { ...pkg.json.dependencies, ...pkg.json.optionalDependencies };
    for (const dep of Object.keys(deps)) {
      if (names.has(dep))
        visit(
          list.find((p) => p.json.name === dep),
          [...trail, pkg.json.name],
        );
    }
    done.add(pkg.json.name);
    out.push(pkg);
  };
  for (const pkg of list) visit(pkg);
  return out;
}

const REPOSITORY = { type: "git", url: "git+https://github.com/OKS-ORG/oks-page.git" };

/** Fills in what npm needs to show a package and to publish it publicly. Safe to run again. */
function prepare(pkg, version) {
  const j = pkg.json;
  delete j.private;
  if (version) j.version = version;
  j.license = "MIT";
  j.repository = { ...REPOSITORY, directory: `packages/${pkg.dir.split(/[\\/]/).pop()}` };
  j.homepage = "https://github.com/OKS-ORG/oks-page#readme";
  j.bugs = { url: "https://github.com/OKS-ORG/oks-page/issues" };
  j.files = FILES[j.name] ?? ["dist"];
  j.engines = { node: ">=22" };
  j.publishConfig = { access: "public" };
  if (!j.type) j.type = "module";
  save(pkg);
}

function run(cmd, cmdArgs, options = {}) {
  return execFileSync(cmd, cmdArgs, { cwd: root, stdio: "inherit", ...options });
}

/** Whether this version of the package is on npm already (npm answers with an error when it is not). */
function onNpm(name, version) {
  try {
    return (
      execFileSync("npm", ["view", `${name}@${version}`, "version"], {
        encoding: "utf8",
      }).trim() === version
    );
  } catch {
    return false;
  }
}

export function main() {
  const list = packages();
  const version = option("--version");
  for (const pkg of list) prepare(pkg, version);

  const ordered = inOrder(list);
  const problems = [];
  for (const pkg of ordered) {
    const j = pkg.json;
    if (!j.version || j.version === "0.0.0")
      problems.push(`${j.name}: version is ${j.version}; run with --version`);
    // npm shows the README and the licence of a package from the package's own folder.
    for (const file of ["README.md", "LICENSE"])
      if (!existsSync(join(pkg.dir, file))) problems.push(`${j.name}: ${file} is missing`);
    for (const [dep, range] of Object.entries({ ...j.dependencies })) {
      if (range.startsWith("link:") || range.startsWith("file:"))
        problems.push(`${j.name}: ${dep} is "${range}"`);
    }
  }
  const versions = new Set(ordered.map((p) => p.json.version));
  if (versions.size > 1)
    problems.push(`packages have different versions: ${[...versions].join(", ")}`);
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    process.exit(1);
  }

  console.log(`Order: ${ordered.map((p) => p.json.name).join(" -> ")}`);
  if (flag("--publish") || flag("--pack")) {
    run("pnpm", ["build"]);
    const out = resolve(option("--out") ?? join(root, ".oks", "packs"));
    mkdirSync(out, { recursive: true });
    const dry = flag("--dry-run");
    // GitHub gives a workflow that may ask for an identity token this address; npm uses it in place of a login.
    const trusted = Boolean(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
    if (flag("--publish") && !dry && trusted)
      console.log("Publishing from GitHub with trusted publishing");
    if (flag("--publish") && !dry && !trusted) {
      // Stops here, before anything is sent, when nobody is logged in to npm.
      try {
        const who = execFileSync("npm", ["whoami"], { encoding: "utf8" }).trim();
        console.log(`Publishing as npm user ${who}`);
      } catch {
        console.error("Not logged in to npm: run `npm login` first.");
        process.exit(1);
      }
    }
    const tag = option("--tag") ?? "beta";
    for (const pkg of ordered) {
      if (flag("--publish") && trusted) {
        const { name, version } = pkg.json;
        if (onNpm(name, version)) {
          console.log(`${name}@${version} is already on npm: skipped`);
          continue;
        }
        run("pnpm", ["pack", "--pack-destination", out], { cwd: pkg.dir });
        const tarball = join(out, `${name.replace(/^@/, "").replace("/", "-")}-${version}.tgz`);
        run("npm", [
          "publish",
          tarball,
          "--access",
          "public",
          "--tag",
          tag,
          "--provenance",
          ...(dry ? ["--dry-run"] : []),
        ]);
      } else if (flag("--publish")) {
        run(
          "pnpm",
          [
            "publish",
            "--access",
            "public",
            "--tag",
            tag,
            "--no-git-checks",
            ...(dry ? ["--dry-run"] : []),
          ],
          { cwd: pkg.dir },
        );
      } else {
        run("pnpm", ["pack", "--pack-destination", out], { cwd: pkg.dir });
      }
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
