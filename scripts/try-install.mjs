// Tries what an outsider would do, without npm: packs every package, makes a project with the installer, installs it
// with npm from the packed files, builds it, starts it, runs the setup wizard in a browser, exports the site and
// publishes it to a folder.
//
//   node scripts/try-install.mjs [--keep]       the folder is printed; it is removed at the end unless --keep
//
// It needs a built repository (pnpm build), the dependencies from the npm registry and a Chromium (CHROMIUM_PATH).
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

const root = resolve(import.meta.dirname, "..");
const { product } = JSON.parse(readFileSync(join(root, "brand.json"), "utf8"));
const { fetch } = globalThis;
const sleep = (ms) => new Promise((done) => globalThis.setTimeout(done, ms));
const keep = process.argv.includes("--keep");
const work = mkdtempSync(join(tmpdir(), "oks-try-install-"));
const packs = join(work, "packs");
const project = join(work, "site");
const say = (text) => console.log(`[try-install] ${text}`);
const sh = (cmd, args, cwd, env = {}) =>
  execFileSync(cmd, args, {
    cwd,
    stdio: "pipe",
    env: { ...process.env, ...env },
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });

let server;
let browser;
try {
  say("packing every package");
  sh(process.execPath, ["scripts/release.mjs", "--pack", "--out", packs], root);
  const files = readdirSync(packs);

  say("making a project with the installer");
  sh(
    process.execPath,
    [
      join(root, "packages/create-oks-page/dist/bin.js"),
      project,
      "--no-install",
      "--yes",
      "--package-manager",
      "npm",
    ],
    root,
  );
  const pkgFile = join(project, "package.json");
  const pkg = JSON.parse(readFileSync(pkgFile, "utf8"));
  // The packages are not on npm yet: every package of this product comes from the packed files.
  const overrides = {};
  for (const file of files) {
    const base = file.replace(/-\d+\.\d+\.\d+.*\.tgz$/, "");
    if (base.startsWith("create-")) continue;
    overrides[base === product ? base : `@${product}/${base.replace(`${product}-`, "")}`] =
      `file:${join(packs, file)}`;
  }
  pkg.overrides = overrides;
  for (const section of ["dependencies", "devDependencies"]) {
    for (const key of Object.keys(pkg[section] ?? {}))
      if (overrides[key]) pkg[section][key] = overrides[key];
  }
  writeFileSync(pkgFile, JSON.stringify(pkg, null, 2));

  say("npm install (this takes a few minutes)");
  sh("npm", ["install", "--no-audit", "--no-fund"], project);
  say("next build");
  sh("npm", ["run", "build"], project);

  const port = 4100 + (process.pid % 800);
  const base = `http://127.0.0.1:${port}`;
  let log = "";
  // What `npm start` runs in a new site (step 266): the launcher, here with two server processes. Run with node, not through
  // npm: killing npm would leave the server running.
  const start = JSON.parse(readFileSync(pkgFile, "utf8")).scripts?.start;
  if (start !== `${product}-start`) throw new Error(`the start script is "${start}"`);
  const launcher = join(project, "node_modules", product, "bin", "start.mjs");
  server = spawn(process.execPath, [launcher, "-p", String(port), "-H", "127.0.0.1"], {
    cwd: project,
    stdio: "pipe",
    env: { ...process.env, OKS_WORKERS: "2" },
  });
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${base}/not-found-handler`)).status === 404) break;
    } catch {
      /* not up yet */
    }
    if (i > 200) throw new Error(`the site did not start:\n${log}`);
    await sleep(200);
  }
  if (!/\[oks\] Applied \d+ database migration/.test(log))
    throw new Error(`the first start did not make the tables:\n${log}`);
  for (let i = 0; !log.includes("with 2 server processes"); i++) {
    if (i > 150) throw new Error(`the second server process did not start:\n${log}`);
    await sleep(200);
  }

  say("setup wizard in a browser");
  const { chromium } = createRequire(join(root, "apps/site/package.json"))("playwright-core");
  const executablePath =
    process.env["CHROMIUM_PATH"] ??
    ["/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
  browser = await chromium.launch({ executablePath });
  const page = await browser.newPage();
  await page.goto(base + "/admin/setup");
  await page.getByLabel("Site name").fill("Installed from packed files");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("First name").fill("Anna");
  await page.getByLabel("Last name").fill("Berg");
  await page.getByLabel("Email").fill("anna@example.com");
  await page.getByLabel(/^Password/).fill("a-long-password");
  await page.getByLabel(/^Confirm password/).fill("a-long-password");
  // The account step makes the site (step 324's wizard). Two-factor sign-in is skipped here, and the look and the
  // sample pages are left as they are.
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("heading", { name: "How should your dashboard look?" }).waitFor();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("heading", { name: "Add some starter content?" }).waitFor();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("heading", { name: "Your site is ready" }).waitFor();
  const home = await (await fetch(base + "/")).text();
  // A new site is a blog unless the owner picks otherwise (step 346): its home page lists the newest posts.
  if (!home.includes('href="/blog/'))
    throw new Error("the home page does not list the sample post");
  await page.goto(base + "/admin");
  await page
    .getByRole("heading", { name: /^(Good (morning|afternoon|evening)|Welcome back), /, level: 1 })
    .waitFor();
  // The style sheets of the packages arrived with them: the admin's menu is drawn as a narrow column (frame.css),
  // and the site has its font.
  // The side menu is drawn once the page runs in the browser, which may be after the heading shows.
  await page.locator(".oks-sidebar").waitFor();
  /* global document, getComputedStyle -- the functions given to the page run in the browser */
  const menu = await page.evaluate(
    () => document.querySelector(".oks-sidebar").getBoundingClientRect().width,
  );
  if (!(menu > 150 && menu < 400))
    throw new Error(`the admin's style sheets did not arrive: the menu is ${menu}px wide`);
  await page.goto(base + "/");
  const font = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  if (!font.includes("system-ui")) throw new Error(`the public pages have no font: ${font}`);
  await page.goto(base + "/admin/nothing-here");
  await page.getByRole("heading", { name: "This page does not exist" }).waitFor();
  await browser.close();
  browser = undefined;
  // A stop ends both processes, and the launcher with code 0.
  const exited = new Promise((resolve) => server.once("exit", resolve));
  server.kill("SIGTERM");
  const code = await exited;
  if (code !== 0) throw new Error(`the site stopped with code ${code}:\n${log}`);
  server = undefined;

  say("oks export and oks publish");
  const out = join(work, "out");
  const live = join(work, "live");
  sh("npx", ["oks", "export", ".", "--out", out, "--uploads", "uploads"], project);
  // A blog by default (step 346): the home page lists the sample post, which is exported with the About page.
  const front = readFileSync(join(out, "index.html"), "utf8");
  const post = /href="\/(blog\/[^"#?]+)"/.exec(front)?.[1];
  if (!post) throw new Error("index.html does not list the sample post");
  for (const [path, text] of [
    ["about.html", "About"],
    [`${post.replace(/\/$/, "")}.html`, "</h1>"],
  ]) {
    if (!readFileSync(join(out, path), "utf8").includes(text))
      throw new Error(`${path} is missing "${text}"`);
  }
  const published = sh("npx", ["oks", "publish", out, "--folder", live], project);
  if (!/Published: \d+ files sent/.test(published)) throw new Error(`publish said: ${published}`);
  say("DONE: install, build, start, setup, export and publish all worked from the packed files.");
} finally {
  await browser?.close();
  server?.kill();
  if (keep) say(`kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}
