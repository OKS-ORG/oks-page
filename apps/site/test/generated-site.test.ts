// The installer end to end: it writes a project, the project builds, starts on an empty database (the tables are made at
// start) and the setup wizard works in a browser. The package manager's own install step is the one thing not run: the
// project sits inside this site's folder and finds the same node_modules.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { runCli } from "../../../packages/cli/src/main";
import { generateProject } from "../../../packages/create-oks-page/src/generate";
import { findBrowser, freePort, next, siteDir } from "./helpers";

describe.skipIf(!findBrowser())("a site made by the installer", () => {
  const dir = join(siteDir, `.e2e-generated-${process.pid}`);
  let server: ChildProcess;
  let log = "";
  let base = "";
  let browser: Browser;

  beforeAll(async () => {
    generateProject({
      dir,
      siteName: "Made by the installer",
      samples: true,
      database: "sqlite",
      storage: "local",
      packageManager: "pnpm",
      install: false,
      workspace: true,
    });
    // `next build` needs no database: the tables are made when the server starts.
    execFileSync(process.execPath, [next, "build"], {
      cwd: dir,
      stdio: "pipe",
      env: { ...process.env, OKS_SQLITE_PATH: "" },
    });
    const port = await freePort();
    base = `http://127.0.0.1:${port}`;
    const env = { ...process.env };
    delete env["OKS_SQLITE_PATH"];
    delete env["OKS_DATABASE_URL"];
    server = spawn(process.execPath, [next, "start", "-p", String(port), "-H", "127.0.0.1"], {
      cwd: dir,
      env: { ...env, NODE_ENV: "production" },
      stdio: "pipe",
    });
    server.stdout?.on("data", (d) => (log += d));
    server.stderr?.on("data", (d) => (log += d));
    for (let i = 0; i < 150; i++) {
      try {
        if ((await fetch(`${base}/not-found-handler`)).status === 404) break;
      } catch {
        /* not up yet */
      }
      await new Promise((r) => setTimeout(r, 200));
      if (i === 149) throw new Error("The generated site did not start:\n" + log);
    }
    browser = await chromium.launch({ executablePath: findBrowser()! });
  }, 600_000);

  afterAll(async () => {
    await browser?.close();
    // The site may still be writing (a restarted process, picture sizes): wait until it has stopped, then remove the
    // folder, trying again for a moment if a file is still being closed (GitHub, step 341).
    if (server && server.exitCode === null) {
      const stopped = new Promise((done) => server.once("exit", done));
      server.kill();
      await Promise.race([stopped, new Promise((done) => setTimeout(done, 10_000))]);
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });

  test("the first start made the tables, and said so", () => {
    expect(log).toMatch(/\[oks\] Applied \d+ database migration/);
  });

  test("a new site sends its first visit to the wizard, and the wizard makes the site and signs the owner in", async () => {
    const first = await fetch(base + "/", { redirect: "manual" });
    expect(first.status).toBe(307);
    expect(new URL(first.headers.get("location")!, base).pathname).toBe("/admin/setup");

    const page = await browser.newPage();
    await page.goto(base + "/admin/setup");
    // The installer's answers (.oks/setup.json, step 298): the wizard starts with the site's name filled in.
    expect(await page.getByLabel("Site name").inputValue()).toBe("Made by the installer");
    // A business: the bakery's sample pages (a blog, the first choice, gets a blog's; step 346).
    await page.getByRole("radio", { name: /Business/ }).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("First name").fill("Anna");
    await page.getByLabel("Email").fill("anna@example.com");
    await page.getByLabel(/^Password/).fill("a-long-password");
    await page.getByLabel(/^Confirm password/).fill("a-long-password");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Skip for now" }).click();
    await page.getByRole("heading", { name: "How should your dashboard look?" }).waitFor();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("heading", { name: "Add some starter content?" }).waitFor();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("heading", { name: "Your site is ready" }).waitFor();

    for (const [path, text] of [
      ["/", "Baked slowly, by hand"],
      ["/about", "Rosa learnt to bake"],
      ["/blog/hello-world", "This is the first post"],
    ] as const) {
      const response = await fetch(base + path);
      expect(response.status, path).toBe(200);
      expect(await response.text(), path).toContain(text);
    }
    const session = await page.evaluate(async () => {
      const response = await fetch("/api/auth/get-session");
      return await response.text();
    });
    expect(JSON.parse(session).user.email).toBe("anna@example.com");
    // The owner can open the dashboard with the session the wizard made.
    await page.goto(base + "/admin");
    await page
      .getByRole("heading", {
        name: /^(Good (morning|afternoon|evening)|Welcome back), /,
        level: 1,
      })
      .waitFor();
    // The site's name stands in its card above the menu.
    await page.locator(".oks-site-pick", { hasText: "Made by the installer" }).waitFor();
    await page.close();
  }, 120_000);

  test("the site can be exported as plain files from its own folder, and published to a folder", async () => {
    const out = mkdtempSync(join(tmpdir(), "oks-generated-out-"));
    const live = join(mkdtempSync(join(tmpdir(), "oks-generated-live-")), "site");
    try {
      const lines: string[] = [];
      const say = (text: string) => lines.push(text);
      // The export reads the database the running site made (the wizard created the pages), from the project's own folder.
      const code = await runCli(
        ["export", dir, "--out", out, "--uploads", join(dir, "uploads")],
        say,
      );
      expect(code, lines.join("\n")).toBe(0);
      for (const [path, text] of [
        ["index.html", "Baked slowly, by hand"],
        ["about.html", "Rosa learnt to bake"],
        ["blog/hello-world.html", "This is the first post"],
      ] as const) {
        expect(existsSync(join(out, path)), path).toBe(true);
        expect(readFileSync(join(out, path), "utf8"), path).toContain(text);
      }
      // No admin, no API and no server code in the exported site, and the search index and the 404 page are made.
      expect(existsSync(join(out, "admin"))).toBe(false);
      expect(existsSync(join(out, "api"))).toBe(false);
      expect(existsSync(join(out, "404.html"))).toBe(true);
      // The site's own page for a missing address (step 340), not Next.js's.
      expect(readFileSync(join(out, "404.html"), "utf8")).toContain("We can’t find that page");
      expect(existsSync(join(out, "oks-not-found.html"))).toBe(false);
      expect(existsSync(join(out, "pagefind"))).toBe(true);

      const published: string[] = [];
      expect(await runCli(["publish", out, "--folder", live], (t) => published.push(t))).toBe(0);
      expect(published.join("\n")).toMatch(/^Published: \d+ files sent, 0 removed\.$/);
      expect(readFileSync(join(live, "index.html"), "utf8")).toContain("Baked slowly, by hand");
    } finally {
      rmSync(out, { recursive: true, force: true });
      rmSync(join(live, ".."), { recursive: true, force: true });
    }
  }, 600_000);

  test("the secret key in .env is what the site uses, and the database is the file in data/", () => {
    expect(readFileSync(join(dir, ".env"), "utf8")).toMatch(/^OKS_SECRET=\w{96}$/m);
    const files = execFileSync("ls", [join(dir, "data")], { encoding: "utf8" });
    expect(files).toContain("site.sqlite");
  });
});
