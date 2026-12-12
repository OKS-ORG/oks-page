// Firefox and WebKit (the engine of Safari), step 288: the main journeys of a visitor and of an owner, in each. Chromium
// runs every other browser test. Imported by site.test.ts, so it shares that file's build.
//
// An engine that is not installed is skipped, unless OKS_REQUIRE_ENGINES names it (the GitHub check names both, so
// there a missing engine fails). On the development machine WebKit needs system libraries that are not installed, so it
// runs on GitHub only.
import { openSqlite, type TestDb } from "@oks-page/db/testing";
import { existsSync, mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { firefox, webkit, type Browser, type BrowserType, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { buildSite, startSite } from "./helpers";

const GREETING = /^(Good (morning|afternoon|evening)|Welcome back), /;
const REQUIRED = new Set(
  (process.env["OKS_REQUIRE_ENGINES"] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);
/** A 1 × 1 green PNG. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNg+M8AAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
  "base64",
);

/** Where an engine is: the folder the development machine keeps test browsers in, or Playwright's own place. */
function enginePath(name: string, type: BrowserType, inner: string): string | null {
  const candidates: (string | undefined)[] = [process.env[`${name.toUpperCase()}_PATH`]];
  const home = join(homedir(), "pw-browsers");
  if (existsSync(home))
    for (const dir of readdirSync(home)
      .filter((d) => d.startsWith(`${name}-`))
      .sort()
      .reverse())
      candidates.push(join(home, dir, inner));
  try {
    candidates.push(type.executablePath());
  } catch {
    // Not installed where Playwright looks.
  }
  return candidates.find((p): p is string => typeof p === "string" && existsSync(p)) ?? null;
}

const ENGINES = [
  { name: "firefox", label: "Firefox", type: firefox, inner: "firefox/firefox" },
  { name: "webkit", label: "WebKit", type: webkit, inner: "pw_run.sh" },
].map((e) => ({ ...e, path: enginePath(e.name, e.type, e.inner) }));
const anyEngine = ENGINES.some((e) => e.path !== null || REQUIRED.has(e.name));

describe.skipIf(!anyEngine)("the main journeys in Firefox and WebKit (XB-01 to XB-04)", () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  const owner = { email: "anna@example.com", password: "a-long-password" };

  beforeAll(async () => {
    buildSite();
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-engines-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "e".repeat(40) });
    const made = await fetch(site.base + "/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        siteName: "Anna's Garden",
        starterContent: true,
        admin: { name: "Anna", ...owner },
      }),
    });
    expect(made.status).toBe(200);
  }, 300_000);

  afterAll(async () => {
    site?.server.kill();
    await db?.close();
  });

  describe.each(ENGINES)("$label", (engine) => {
    let browser: Browser | null = null;
    let signedIn: Awaited<ReturnType<ReturnType<Page["context"]>["cookies"]>> | null = null;

    beforeAll(async () => {
      if (!engine.path) {
        if (REQUIRED.has(engine.name)) throw new Error(`${engine.label} is not installed`);
        return;
      }
      try {
        browser = await engine.type.launch({ executablePath: engine.path });
      } catch (error) {
        if (REQUIRED.has(engine.name)) throw error;
        console.warn(
          `[test] ${engine.label} is installed but does not start here; its journeys are skipped.`,
        );
      }
    }, 120_000);

    afterAll(async () => {
      await browser?.close();
    });

    /** A page that records the script errors and the refusals of the security policy it meets. */
    const open = async () => {
      const page = await browser!.newPage();
      const problems: string[] = [];
      page.on("pageerror", (e) => problems.push(`script error: ${e.message}`));
      await page.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (e) =>
          console.error(`policy refused ${e.effectiveDirective}: ${e.blockedURI}`),
        );
      });
      page.on("console", (m) => {
        if (m.type() === "error" && m.text().startsWith("policy refused")) problems.push(m.text());
      });
      return { page, problems };
    };

    /** Waits, up to 10 seconds, until React has taken over the page's buttons and links, so a click is not lost. */
    const ready = (page: Page) =>
      page
        .waitForFunction(
          () =>
            [...document.querySelectorAll("button, input, a")].some((el) =>
              Object.keys(el).some((k) => k.startsWith("__reactProps$")),
            ),
          undefined,
          { timeout: 10_000 },
        )
        .catch(() => undefined);

    const signIn = async (page: Page) => {
      if (signedIn) {
        await page.context().addCookies(signedIn);
        await page.goto(site.base + "/admin");
      } else {
        await page.goto(site.base + "/admin/login");
        // Text typed before the page's script takes over the form is reset by it (seen in WebKit on GitHub's slower
        // machine), so the test waits for the script and fills again whatever came back empty.
        await ready(page);
        const email = page.getByLabel("Email");
        const password = page.getByLabel(/^Password/);
        const greeting = page.getByRole("heading", { name: GREETING, level: 1 });
        await expect
          .poll(
            async () => {
              if ((await greeting.count()) > 0) return true;
              if ((await email.count()) > 0) {
                if ((await email.inputValue()) !== owner.email) await email.fill(owner.email);
                if ((await password.inputValue()) !== owner.password)
                  await password.fill(owner.password);
                await page
                  .getByRole("button", { name: "Sign in" })
                  .click({ timeout: 3000 })
                  .catch(() => undefined);
              }
              await page.waitForTimeout(1000);
              return (await greeting.count()) > 0;
            },
            { timeout: 30_000 },
          )
          .toBe(true);
      }
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      // The header's bell asks the site what needs the person; leaving before the answer makes WebKit report the cut
      // request as an error (as on the public pages, XB-01), so the test lets the dashboard finish first.
      await page.waitForLoadState("networkidle");
      signedIn ??= await page.context().cookies();
    };

    test("XB-01 a visitor: the public pages show, with no script error and nothing refused by the security policy", async (ctx) => {
      if (!browser) return ctx.skip();
      const { page, problems } = await open();
      // Each page asks the site whether it needs a consent notice; leaving before the answer makes WebKit report the
      // cut request as an error. "networkidle" alone can come before the question is asked on a slow machine (GitHub
      // run 48938577117), so the test waits for the answer itself.
      const consentAnswered = () =>
        page
          .waitForResponse((r) => r.url().includes("/api/privacy/consent"), { timeout: 20_000 })
          .catch(() => undefined);
      let answered = consentAnswered();
      await page.goto(site.base + "/");
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      await answered;
      await page.waitForLoadState("networkidle");
      answered = consentAnswered();
      await page.goto(site.base + "/about");
      await page.getByRole("heading", { name: "About", level: 1 }).waitFor();
      await answered;
      await page.waitForLoadState("networkidle");
      expect(problems).toEqual([]);
      await page.close();
    });

    test("XB-02 an owner signs in, moves inside the admin without a full load, and writes and publishes a page", async (ctx) => {
      if (!browser) return ctx.skip();
      const { page, problems } = await open();
      // Each wait fails within 10 seconds and names what it waited for; a failure also leaves a picture of the page, which
      // the GitHub job keeps.
      page.setDefaultTimeout(10_000);
      let step = "signing in";
      try {
        await signIn(page);
        await ready(page);
        step = "moving to Pages by the menu";
        // A mark on the window survives a move inside the app, and is gone after a full load (audit Q1).
        await page.evaluate(() => Object.assign(window, { stayed: true }));
        await page
          .getByRole("navigation", { name: "Main menu" })
          .getByRole("link", { name: "Pages", exact: true })
          .first()
          .click();
        await page.getByRole("heading", { name: "Pages", level: 1 }).waitFor();
        expect(await page.evaluate(() => "stayed" in window)).toBe(true);

        step = "adding a new page";
        await ready(page);
        const title = page.getByLabel(/^Title of the new page/);
        // A click before the page's script runs is lost, so the button is pressed until the form is there.
        await expect
          .poll(
            async () => {
              if ((await title.count()) === 0)
                await page
                  .getByRole("button", { name: "New page", exact: true })
                  .click({ timeout: 3000 })
                  .catch(() => undefined);
              await page.waitForTimeout(300);
              return title.count();
            },
            { timeout: 20_000 },
          )
          .toBe(1);
        await title.fill(`Made in ${engine.label}`);
        await page.getByLabel("Start in").selectOption("writing");
        await page.getByRole("button", { name: "Add new" }).click();
        await page
          .getByRole("heading", { name: `Edit: Made in ${engine.label}`, level: 1 })
          .waitFor({ timeout: 20_000 });

        step = "writing in the page";
        await ready(page);
        const words = `Words typed in ${engine.label}`;
        const paper = page.locator("[contenteditable=true]").first();
        await expect
          .poll(
            async () => {
              if (!((await paper.textContent()) ?? "").includes(words)) {
                await paper.click();
                await page.keyboard.press("ControlOrMeta+a");
                await page.keyboard.type(words);
              }
              return paper.textContent();
            },
            { timeout: 20_000 },
          )
          .toContain(words);

        step = "publishing";
        const status = page.locator(".oks-entry-actions [role=status]");
        await expect
          .poll(
            async () => {
              await page
                .getByRole("button", { name: "Publish", exact: true })
                .click({ timeout: 3000 })
                .catch(() => undefined);
              await page.waitForTimeout(500);
              return (await status.count()) > 0 ? status.textContent() : null;
            },
            { timeout: 30_000 },
          )
          .toBe("Saved.");

        step = "reading the public page";
        const published = await fetch(`${site.base}/made-in-${engine.name}`);
        expect(published.status).toBe(200);
        expect(await published.text()).toContain(words);
        expect(problems).toEqual([]);
      } catch (error) {
        const dir = join(process.cwd(), ".oks", "browser-failures");
        mkdirSync(dir, { recursive: true });
        await page
          .screenshot({ path: join(dir, `${engine.name}-xb-02.png`), fullPage: true })
          .catch(() => undefined);
        throw new Error(
          `${engine.label}, XB-02, while ${step} (at ${page.url()}): ${String(error)}; page problems: ${JSON.stringify(problems)}`,
          { cause: error },
        );
      } finally {
        await page.close();
      }
    }, 120_000);

    test("XB-03 an owner uploads a picture to the media library", async (ctx) => {
      if (!browser) return ctx.skip();
      const { page, problems } = await open();
      await signIn(page);
      await page.goto(site.base + "/admin/media");
      await page.getByRole("heading", { name: "Media", level: 1 }).waitFor();
      await ready(page);
      // Through the Upload files window: the file's row says it is up.
      await page.getByRole("button", { name: "Upload files", exact: true }).click();
      const box = page.getByRole("dialog", { name: "Upload files" });
      await box
        .locator("input[type=file]")
        .first()
        .setInputFiles({ name: `${engine.name} dot.png`, mimeType: "image/png", buffer: PNG });
      await box
        .getByRole("listitem")
        .filter({ hasText: `${engine.name} dot.png` })
        .filter({ hasText: "Uploaded" })
        .waitFor();
      await box.getByText("1 of 1 uploaded").waitFor();
      expect(problems).toEqual([]);
      await page.close();
    }, 90_000);

    test("XB-04 the keyboard: Ctrl+K opens the admin search, it finds a page, and Escape closes it", async (ctx) => {
      if (!browser) return ctx.skip();
      const { page, problems } = await open();
      await signIn(page);
      // A key pressed before the page listens for it is lost, so it is pressed until the search is there.
      const search = page.locator('[placeholder="Search the admin"]:visible');
      await expect
        .poll(
          async () => {
            if ((await search.count()) === 0) await page.keyboard.press("Control+k");
            await page.waitForTimeout(300);
            return search.count();
          },
          { timeout: 20_000 },
        )
        .toBe(1);
      await search.fill("About");
      await page.getByRole("dialog").getByText("About", { exact: true }).first().waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      expect(problems).toEqual([]);
      await page.close();
    }, 90_000);
  });
});
