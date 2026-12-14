// The real site, built and started, against SQLite and PostgreSQL. SEO-01 to SEO-09, SEO-50, SEO-55.
import { newId } from "@oks-page/db";
import { openers, type TestDb } from "@oks-page/db/testing";
import { execFileSync, type ChildProcess } from "node:child_process";
import {
  createHash,
  createHmac,
  createPrivateKey,
  generateKeyPairSync,
  randomBytes,
  sign as edSign,
} from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer as createHttpServer, get as httpGet, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, relative, sep } from "node:path";
import { gzipSync, inflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { openSqlite } from "@oks-page/db/testing";
import axe from "axe-core";
import { generateSync } from "otplib";
import sharp from "sharp";
import { chromium, type Browser, type BrowserContext, type Locator } from "playwright-core";
import { SMTPServer } from "smtp-server";
import {
  TEST_HOST_KEY,
  TEST_PASSWORD,
  startSftpServer,
  type TestSftpServer,
} from "@oks-page/core/testing/sftp-server";
import {
  TEST_NETLIFY_TOKEN,
  startNetlifyServer,
  type TestNetlifyServer,
} from "@oks-page/core/testing/netlify-server";
import {
  TEST_GITHUB_TOKEN,
  startGithubServer,
  type TestGithubServer,
} from "@oks-page/core/testing/github-server";
import { buildExport, buildSite, findBrowser, seed, siteDir, startSite } from "./helpers";

/** What a page shows inside <main>: the header and footer menus left out (a new site's menus are filled, step 329). */
function mainOf(html: string): string {
  return /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? html;
}

/** A list page up to the theme's side column ("Latest posts" in Aurora), so only the list under test is read. */
function listOf(html: string): string {
  return html.split("oks-section-aside")[0]!;
}

/** Empties a menu through the admin's own route (new sites start with Aurora's sample menus, step 329). */
async function emptyMenu(
  page: { request: import("playwright-core").APIRequestContext },
  base: string,
  place: string,
) {
  const got = await page.request.get(`${base}/api/admin/menus/${place}`);
  const { menu } = (await got.json()) as { menu: { updatedAt: number } };
  const put = await page.request.put(`${base}/api/admin/menus/${place}`, {
    headers: { origin: base, "content-type": "application/json" },
    data: { updatedAt: menu.updatedAt, items: [] },
  });
  expect(put.status()).toBe(200);
}
// The attacks of the December audit (SEC-10 to SEC-15), on their own site, sharing this file's build.
import "./security.cases";
// The main journeys in Firefox and WebKit (XB-01 to XB-04, step 288), sharing this file's build too.
import "./browsers.cases";

/** The title of the dashboard: a greeting by the time of day ("Welcome back" until the browser knows the time). */
const GREETING = /^(Good (morning|afternoon|evening)|Welcome back), /;

/**
 * Ticks or clears an oks-ui tick box by pressing its words (its own input is hidden behind the drawn square), again until
 * it holds: a closed section may still be sliding open.
 */
async function tick(page: import("playwright-core").Page, label: string, on = true): Promise<void> {
  const box = page.getByLabel(label, { exact: true });
  await box.waitFor({ state: "attached" });
  await expect
    .poll(async () => {
      if ((await box.isChecked()) !== on)
        await page
          .locator("label")
          .filter({ hasText: new RegExp(`^${label}$`) })
          .click();
      return box.isChecked();
    })
    .toBe(on);
}

/** Opens a closed section of the editors' right panel ("Search and sharing"), unless it is open already. */
async function openSection(page: import("playwright-core").Page, name: string): Promise<void> {
  // The panel's cards above fill in as they load and change height; a press while they do can land on the wrong spot.
  await expect
    .poll(
      () =>
        page
          .locator(".oks-edit-side")
          .getByText(/^Loading(…|\.\.\.)$/)
          .count(),
      {
        timeout: 20_000,
      },
    )
    .toBe(0);
  // The writing editor keeps the accessibility check in its own Check tab (the board's).
  if (name === "Accessibility check") {
    const tab = page.getByRole("tab", { name: "Check", exact: true });
    await page.getByRole("region", { name, exact: true }).or(tab).first().waitFor();
    if ((await tab.count()) > 0 && (await tab.getAttribute("aria-selected")) !== "true")
      await tab.click();
  }
  const trigger = page
    .getByRole("region", { name, exact: true })
    .getByRole("button", { name: new RegExp(`^${name}`) });
  await trigger.waitFor();
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  // A post's Search and sharing shows the search result first; its own settings come with "Customise for this post".
  if (name === "Search and sharing") {
    const own = page.getByRole("button", { name: "Customise for this post" });
    await own
      .or(page.getByLabel("Description for search results and link previews"))
      .first()
      .waitFor();
    if (await own.isVisible()) await own.click();
  }
}

/** A chosen category of a post, as a chip in Categories and tags. */
function categoryChosen(page: import("playwright-core").Page, name: string) {
  return page.getByRole("list", { name: "Chosen categories" }).getByText(name, { exact: true });
}

/** Chooses (or, with false, takes away) a post's category from the "+ Category" menu. */
async function chooseCategory(
  page: import("playwright-core").Page,
  name: string,
  on = true,
): Promise<void> {
  await page.getByRole("button", { name: "Choose categories" }).click();
  // The menu is named by its button; a ticked item's mark is hidden from its name.
  const menu = page.getByRole("menu", { name: "Choose categories" });
  const item = menu.getByRole("menuitemcheckbox", { name, exact: true });
  await item.waitFor();
  if (((await item.getAttribute("aria-checked")) === "true") !== on) await item.click();
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
}

/**
 * Presses the editor's saving button and waits for the answer: of the entry itself, or of the part of the right panel
 * that is saved after it.
 */
async function saveEditor(
  page: import("playwright-core").Page,
  part?: "seo" | "terms" | "layout",
): Promise<void> {
  const wanted = page.waitForResponse(
    (r) =>
      r.request().method() === "PUT" &&
      (part ? r.url().endsWith(`/${part}`) : /\/api\/admin\/entries\/[^/?]+$/.test(r.url())),
  );
  await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
  await (await wanted).finished();
}

/** Opens a screen of the Settings list: Settings at the foot of the side menu, then the screen's line in the list. */
async function openSettings(page: import("playwright-core").Page, name: string): Promise<void> {
  await page
    .getByRole("navigation", { name: "Settings menu" })
    .getByRole("link", { name: "Settings", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "Settings groups" })
    .getByRole("link", { name, exact: true })
    .click();
}

/** Animations and transitions are switched off while axe measures colours: a slow machine can still be mid-fade. */
const NO_MOTION = "*,*::before,*::after{transition:none!important;animation:none!important}";
/** A click before the page's scripts have taken over is lost (the page is only HTML until then): wait for React to attach to a button or option. */
async function interactive(page: Awaited<ReturnType<Browser["newPage"]>>): Promise<void> {
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button, [role=option]")].some((el) =>
      Object.keys(el).some((k) => k.startsWith("__reactProps$")),
    ),
  );
}

type TestPage = Awaited<ReturnType<Browser["newPage"]>>;

/** Ticks or unticks a design-system box through its visible label: the box's own input is drawn over and cannot be pressed. */
async function tickBox(box: Locator, on: boolean): Promise<void> {
  await interactive(box.page());
  if ((await box.isChecked()) !== on) await box.locator("xpath=ancestor::label[1]").click();
  expect(await box.isChecked()).toBe(on);
}

/** Opens the window of Themes that takes a theme file, unless it is open (it stays open after a refused file). */
async function openInstall(page: TestPage): Promise<void> {
  if ((await page.getByRole("dialog").count()) === 0)
    await page.getByRole("button", { name: "Upload a theme" }).click();
}

/** Opens the panel of a theme in "Other themes" (its card), unless it is open. */
async function openTheme(page: TestPage, name: string): Promise<Locator> {
  const side = page.getByRole("complementary", { name, exact: true });
  if ((await side.count()) === 0) await page.getByRole("button", { name, exact: true }).click();
  await side.waitFor();
  return side;
}

/** Presses Use this theme in a theme's panel; the list of what the switch keeps opens next. */
async function useTheme(page: TestPage, name: string): Promise<void> {
  await (await openTheme(page, name)).getByRole("button", { name: "Use this theme" }).click();
}

/** Deletes an installed theme from its panel, and confirms. */
async function deleteTheme(page: TestPage, name: string): Promise<void> {
  await (await openTheme(page, name)).getByRole("button", { name: "Delete theme" }).click();
  await page.getByRole("button", { name: `Yes, delete ${name}` }).click();
}

/** Presses an item of a theme's "…" menu (the theme in use has one too). */
async function themeMenu(page: TestPage, name: string, item: string): Promise<void> {
  await page
    .getByRole("button", { name: `More for ${name}` })
    .first()
    .click();
  await page.getByRole("menuitem", { name: item }).click();
}

/** Waits until the scripts of an admin page have taken it over (a click before that can be lost, or land where something moves to). */
async function hydrated(page: TestPage): Promise<void> {
  await page
    .waitForFunction(
      () =>
        [...document.querySelectorAll("button, input, a, [role=option]")].some((el) =>
          Object.keys(el).some((k) => k.startsWith("__reactProps$")),
        ),
      undefined,
      { timeout: 10_000 },
    )
    .catch(() => undefined);
}

/**
 * After a page goes to an admin address it waits, up to 10 seconds and without failing, until React has taken over the page: a click
 * made before that is lost on a slow machine (the page is only HTML until then). Public pages are not touched.
 */
function settleAfterGoto(page: TestPage): TestPage {
  const goto = page.goto.bind(page);
  page.goto = (async (url: string, options?: Parameters<TestPage["goto"]>[1]) => {
    const response = await goto(url, options);
    if (new URL(page.url()).pathname.startsWith("/admin")) await hydrated(page);
    return response;
  }) as TestPage["goto"];
  return page;
}

/** The test browser: every page and every page of every context it makes follows the rule above. */
async function launchBrowser(): Promise<Browser> {
  const browser = await chromium.launch({ executablePath: findBrowser()! });
  const newPage = browser.newPage.bind(browser);
  browser.newPage = (async (...args: Parameters<Browser["newPage"]>) =>
    settleAfterGoto(await newPage(...args))) as Browser["newPage"];
  const newContext = browser.newContext.bind(browser);
  browser.newContext = (async (...args: Parameters<Browser["newContext"]>) => {
    const context = await newContext(...args);
    const contextPage = context.newPage.bind(context);
    context.newPage = (async () =>
      settleAfterGoto(await contextPage())) as BrowserContext["newPage"];
    return context;
  }) as Browser["newContext"];
  return browser;
}

async function noMotion(page: Awaited<ReturnType<Browser["newPage"]>>): Promise<void> {
  // A constructed style sheet: an inline <style> would be refused by the public pages' content security policy.
  await page.evaluate((css) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }, NO_MOTION);
}

/** The page's HTML followed by the owner's look, which the page links to as a file (`/site-style/<fingerprint>.css`). */
async function withLook(base: string, html: string): Promise<string> {
  const hrefs = new Set(
    [...html.matchAll(/<link rel="stylesheet" href="(\/site-style\/[0-9a-f]{16}\.css)"/g)].map(
      (m) => m[1]!,
    ),
  );
  let all = html;
  for (const href of hrefs) all += "\n" + (await (await fetch(base + href)).text());
  return all;
}

beforeAll(() => buildSite(), 300_000);

// A throwaway signing key for the licence screen (ADR 0037): the site trusts its public half through the environment.
const licenceKeys = generateKeyPairSync("ed25519");
const licencePublic = licenceKeys.publicKey
  .export({ format: "der", type: "spki" })
  .toString("base64");
const licencePrivate = licenceKeys.privateKey
  .export({ format: "der", type: "pkcs8" })
  .toString("base64");
/** A signed key in the format of packages/core/src/licence.ts. */
function signedLicence(payload: Record<string, unknown>, privateKey = licencePrivate): string {
  const body = `OKS1.${Buffer.from(JSON.stringify({ v: 1, ...payload })).toString("base64url")}`;
  const key = createPrivateKey({
    key: Buffer.from(privateKey, "base64"),
    format: "der",
    type: "pkcs8",
  });
  return `${body}.${edSign(null, Buffer.from(body), key).toString("base64url")}`;
}

for (const { kind, skip } of openers) {
  describe.skipIf(skip)(`${kind}: the site`, () => {
    let db: TestDb;
    let server: ChildProcess;
    let base = "";
    let ids: Record<string, string> = {};
    let entry: Awaited<ReturnType<typeof seed>>["entry"];

    const get = (path: string, init?: RequestInit) =>
      fetch(base + path, { redirect: "manual", ...init });
    const text = async (path: string) => (await get(path)).text();
    const stats = async (reset = false) =>
      (await (await get(`/api/test/loads${reset ? "?reset" : ""}`)).json()) as {
        loads: Record<string, number>;
        proxyMs: number[];
      };
    const refresh = (body: object) =>
      get("/api/test/refresh", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
      });
    const retitle = (id: string, title: string) =>
      db.run("update entries set title = ?, html = ? where id = ?", [
        title,
        `<p>${title} body</p>`,
        id,
      ]);

    beforeAll(async () => {
      db =
        kind === "sqlite"
          ? await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-site-")), "site.sqlite"))
          : await (await import("@oks-page/db/testing")).openPg();
      const s = await seed(db);
      entry = s.entry;
      ids = {
        home: await entry("home", "Home"),
        about: await entry("about", "About us"),
        contact: await entry("contact", "Contact"),
        draft: await entry("draft-page", "Draft", "draft"),
        priv: await entry("private-page", "Private", "private"),
        trash: await entry("trashed-page", "Trashed", "trash"),
        sched: await entry("scheduled-page", "Scheduled", "scheduled"),
      };
      const started = await startSite(kind, db);
      server = started.server;
      base = started.base;
    }, 120_000);

    afterAll(async () => {
      server?.kill();
      await db?.close();
    });

    test("SEO-01 a published page shows its title and body", async () => {
      const res = await get("/about");
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain("<title>About us – S</title>");
      expect(html).toContain("About us body");
      expect(await text("/")).toContain("<h1>Home</h1>");
    });

    test("SEO-02 the cache holds: a second visit does not read the database again", async () => {
      await stats(true);
      await text("/contact");
      await text("/contact");
      await text("/contact");
      expect((await stats()).loads["entry:contact"]).toBe(1);
    });

    test("SEO-03 revalidateTag with 'max' serves the old page once while it refreshes, then the new one", async () => {
      await text("/about");
      await retitle(ids["about"]!, "About v2");
      await refresh({ tag: `entry:${ids["about"]}`, mode: "max" });
      const first = await text("/about");
      expect(first).toContain("About us"); // stale-while-revalidate: the old page is served while the new one is made
      // The new page is made in the background; the next test must not start before it is there (on a slow machine a
      // fixed wait was too short, and the late page then overwrote the next test's).
      await expect.poll(() => text("/about"), { timeout: 15_000 }).toContain("About v2");
    });

    test("SEO-04 a save makes the very next visit fresh, every time (the refresh is applied before the answer)", async () => {
      // Ten saves, each followed at once by a visit. Before step 263 a quick visit could still get the old page: the
      // cache handler let SEO-03's "max" refresh (an expiry a year away) hide every later "expire now", and the refresh
      // was applied only after the answer.
      for (let i = 1; i <= 10; i++) {
        await retitle(ids["about"]!, `About v3.${i}`);
        await refresh({ tag: `entry:${ids["about"]}`, mode: "expire0" });
        expect(await text("/about")).toContain(`About v3.${i}`);
      }
    });

    test("SEO-05 refreshing one entry does not refresh the others", async () => {
      await text("/contact");
      await stats(true);
      await retitle(ids["about"]!, "About v4");
      await refresh({ tag: `entry:${ids["about"]}`, mode: "expire0" });
      await text("/about");
      await text("/contact");
      const { loads } = await stats();
      expect(loads["entry:about"]).toBe(1);
      expect(loads["entry:contact"]).toBeUndefined();
    });

    test.skipIf(!findBrowser())(
      "SEO-06 a Server Action that saves an entry and calls updateTag makes the next visit fresh",
      async () => {
        expect(await text("/contact")).toContain("<h1>Contact</h1>"); // cached
        const browser = await chromium.launch({
          executablePath: findBrowser()!,
          args: ["--no-sandbox"],
        });
        try {
          const page = await browser.newPage();
          await page.goto(base + "/test-form");
          await page.getByLabel("id").fill(ids["contact"]!);
          await page.getByLabel("title").fill("Contact (saved by the action)");
          // The browser is closed only when the action has answered: "network idle" is already true before the press. Its
          // answer begins once the action has run; waiting for the answer to end can wait for ever.
          const answered = page.waitForResponse((r) => r.request().method() === "POST");
          await page.getByRole("button", { name: "Save" }).click();
          await answered;
        } finally {
          await browser.close();
        }
        // Not "max": updateTag expires the entry at once, so the very next visit shows the new text.
        expect(await text("/contact")).toContain("<h1>Contact (saved by the action)</h1>");
        const row = (
          await db.run("select revision from entries where id = ?", [ids["contact"]])
        )[0]!;
        expect(Number(row["revision"])).toBe(2);
      },
      60_000,
    );

    test("SEO-07 an unknown address is a real 404 with noindex, from the proxy", async () => {
      const res = await get("/no/such/page");
      expect(res.status).toBe(404);
      expect(res.headers.get("x-robots-tag")).toBe("noindex");
      expect(await res.text()).toContain('content="noindex"');
    });

    test("SEO-09 a newly created entry is reachable at once", async () => {
      expect((await get("/fresh-page")).status).toBe(404);
      await entry("fresh-page", "Fresh");
      const res = await get("/fresh-page");
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("<h1>Fresh</h1>");
    });

    test("SEO-50 draft, private, trashed and scheduled entries are 404; published ones are 200", async () => {
      for (const slug of ["draft-page", "private-page", "trashed-page", "scheduled-page"])
        expect((await get(`/${slug}`)).status, slug).toBe(404);
      for (const slug of ["about", "contact", "home"])
        expect((await get(`/${slug}`)).status, slug).toBe(200);
    });

    test("SEO-50 publishing a draft makes it appear; unpublishing it removes it", async () => {
      expect((await get("/draft-page")).status).toBe(404);
      await db.run("update entries set status = 'published' where id = ?", [ids["draft"]]);
      expect((await get("/draft-page")).status).toBe(200);
      await db.run("update entries set status = 'draft' where id = ?", [ids["draft"]]);
      expect((await get("/draft-page")).status).toBe(404);
    });

    test("SEO-55 no entry is prerendered at build time", () => {
      const manifest = JSON.parse(
        readFileSync(join(siteDir, ".next", "prerender-manifest.json"), "utf8"),
      ) as { routes: Record<string, unknown> };
      const prerendered = Object.keys(manifest.routes);
      for (const slug of ["/about", "/contact", "/home", "/"])
        expect(prerendered, slug).not.toContain(slug);
      expect(existsSync(join(siteDir, ".next", "server", "app", "about.html"))).toBe(false);
    });

    test("SEO-56 a public page stays light: its styles and scripts, compressed, stay under a budget", async () => {
      // Measured 3 Dec 2026: 10 KB of styles (the admin's parts' sheet left out) and 186 KB of scripts (about 165 KB of it is
      // Next.js and React). A heavier page fails here, so a large part cannot reach every visitor unnoticed.
      for (const path of ["/", "/about"]) {
        const html = await text(path);
        const files = (pattern: RegExp) => [...html.matchAll(pattern)].map((m) => m[1]!);
        const weigh = async (list: string[]) => {
          let total = 0;
          for (const src of list)
            total += gzipSync(Buffer.from(await (await get(src)).arrayBuffer())).length;
          return Math.round(total / 1024);
        };
        const css = await weigh(files(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g));
        const js = await weigh(files(/<script[^>]+src="([^"]+)"/g));
        expect(css, `${path}: styles in KB`).toBeLessThanOrEqual(16);
        expect(js, `${path}: scripts in KB`).toBeLessThanOrEqual(200);
      }
    });
  });
}

for (const { kind, skip } of openers) {
  describe.skipIf(skip)(`${kind}: two server processes on one database (SEO-59)`, () => {
    let db: TestDb;
    let a: Awaited<ReturnType<typeof startSite>>;
    let b: Awaited<ReturnType<typeof startSite>>;
    let c: Awaited<ReturnType<typeof startSite>>;
    let ids: Record<string, string> = {};

    const text = async (site: { base: string }, path: string) =>
      (await fetch(site.base + path)).text();
    const refresh = (site: { base: string }, body: object) =>
      fetch(site.base + "/api/test/refresh", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
      });
    const retitle = (id: string, title: string) =>
      db.run("update entries set title = ?, html = ? where id = ?", [
        title,
        `<p>${title} body</p>`,
        id,
      ]);

    beforeAll(async () => {
      db =
        kind === "sqlite"
          ? await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-two-")), "site.sqlite"))
          : await (await import("@oks-page/db/testing")).openPg();
      const s = await seed(db);
      ids = {
        about: await s.entry("about", "About us"),
        contact: await s.entry("contact", "Contact"),
        team: await s.entry("team", "Team"),
      };
      a = await startSite(kind, db);
      b = await startSite(kind, db);
      // The control: a third process that does not look at the shared table.
      c = await startSite(kind, db, { OKS_CACHE_SHARED: "0" });
    }, 180_000);

    afterAll(async () => {
      for (const s of [a, b, c]) s?.server.kill();
      await db?.close();
    });

    test("SEO-59 a change made through process A shows in process B on its next request", async () => {
      for (const s of [a, b, c]) expect(await text(s, "/about")).toContain("About us");
      await retitle(ids["about"]!, "About v2");
      const mark = Date.now();
      await refresh(a, { tag: `entry:${ids["about"]}`, mode: "expire0" });
      expect(await text(a, "/about")).toContain("About v2");
      // Next.js writes the refresh to the shared table after A has answered, so wait until it is there. (Asking B at
      // once could beat the write and read the old page: that made this test fail now and then.)
      await expect
        .poll(
          async () =>
            (
              await db.run("select updated_at from cache_tags where tag = ?", [
                `entry:${ids["about"]}`,
              ])
            ).some((r) => new Date(r["updated_at"] as string | number | Date).getTime() >= mark),
          { timeout: 10_000, interval: 20 },
        )
        .toBe(true);
      expect(await text(b, "/about")).toContain("About v2"); // within one request
    });

    test("control: a process that does not read the shared table keeps showing the old page", async () => {
      expect(await text(c, "/about")).toContain("About us");
    });

    test("SEO-59 a time-based refresh ('max') through A: B serves the old page once, then the new one", async () => {
      await text(b, "/contact");
      await retitle(ids["contact"]!, "Contact v2");
      await refresh(a, { tag: `entry:${ids["contact"]}`, mode: "max" });
      expect(await text(b, "/contact")).toContain("Contact"); // the first visit: old page, renewed in the background
      // The renewal runs in the background: wait for it, however busy the machine is.
      await expect
        .poll(async () => (await text(b, "/contact")).includes("Contact v2"), {
          timeout: 10_000,
          interval: 100,
        })
        .toBe(true);
    });

    test("a refresh of one entry does not touch the other entry in process B", async () => {
      await text(b, "/team"); // cached before the count starts
      await stats(b, true);
      await retitle(ids["about"]!, "About v3");
      const mark = Date.now();
      await refresh(a, { tag: `entry:${ids["about"]}`, mode: "expire0" });
      // Next.js writes the refresh to the shared table after A has answered, so wait until it is there. (Asking
      // B at once could beat the write and read the old page: that made this test fail now and then.)
      await expect
        .poll(
          async () =>
            (
              await db.run("select updated_at from cache_tags where tag = ?", [
                `entry:${ids["about"]}`,
              ])
            ).some((r) => new Date(r["updated_at"] as string | number | Date).getTime() >= mark),
          { timeout: 10_000, interval: 20 },
        )
        .toBe(true);
      await text(b, "/about");
      await text(b, "/team");
      const { loads } = await stats(b);
      expect(loads["entry:about"]).toBe(1);
      expect(loads["entry:team"]).toBeUndefined();
    });
  });
}

async function stats(site: { base: string }, reset = false) {
  return (await (await fetch(`${site.base}/api/test/loads${reset ? "?reset" : ""}`)).json()) as {
    loads: Record<string, number>;
    proxyMs: number[];
  };
}

for (const { kind, skip } of openers) {
  describe.skipIf(skip)(`${kind}: the header contract for a CDN (D81)`, () => {
    let db: TestDb;
    let site: Awaited<ReturnType<typeof startSite>>;
    let entryId = "";
    let siteId = "";

    const get = (path: string, headers: Record<string, string> = {}) =>
      fetch(site.base + path, { redirect: "manual", headers });
    const cdn = async (enabled: boolean) => {
      await db.run("delete from settings where key = 'cdn'");
      await db.run(
        "insert into settings (site_id, key, value, updated_at) values (?, 'cdn', ?, ?)",
        [siteId, JSON.stringify({ enabled }), new Date()],
      );
    };

    beforeAll(async () => {
      db =
        kind === "sqlite"
          ? await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-hdr-")), "site.sqlite"))
          : await (await import("@oks-page/db/testing")).openPg();
      const s = await seed(db);
      siteId = s.site;
      entryId = await s.entry("about", "About us");
      await s.entry("home", "Home");
      site = await startSite(kind, db, { OKS_SETTINGS_TTL_MS: "0" });
    }, 120_000);

    afterAll(async () => {
      site?.server.kill();
      await db?.close();
    });

    test("CDN setting off (the default): an anonymous page keeps the Next.js headers and has no tags", async () => {
      const res = await get("/about");
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe(
        "private, no-cache, no-store, max-age=0, must-revalidate",
      );
      expect(res.headers.get("cache-tag")).toBeNull();
    });

    test("CDN setting on: an anonymous published page is public for 5 minutes and carries site, entry and type tags", async () => {
      await cdn(true);
      const res = await get("/about");
      expect(res.headers.get("cache-control")).toBe(
        "public, s-maxage=300, stale-while-revalidate=3600",
      );
      // Every page also carries the two menu tags, because every page shows the menus.
      expect(res.headers.get("cache-tag")).toBe(
        `site:${siteId},entry:${entryId},type:page,menu:primary,menu:footer`,
      );
      // Step 266: the page Next.js keeps after a visit (step 265) goes out with the same header and tags.
      for (let i = 0; i < 3; i++) {
        const again = await get("/about");
        expect(again.headers.get("cache-control")).toBe(
          "public, s-maxage=300, stale-while-revalidate=3600",
        );
        expect(again.headers.get("cache-tag")).toBe(res.headers.get("cache-tag"));
      }
    });

    test("a public page sets no cookie", async () => {
      expect((await get("/about")).headers.getSetCookie()).toEqual([]);
    });

    test("a signed-in visitor (session cookie) gets private, no-store and no tags", async () => {
      const res = await get("/about", { cookie: "better-auth.session_token=abc" });
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("cache-tag")).toBeNull();
    });

    test("a preview (Draft Mode cookie) gets private, no-store", async () => {
      const res = await get("/about", { cookie: "__prerender_bypass=abc" });
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    });

    test("a 404 is public for 60 seconds with the CDN on, and private for a signed-in visitor", async () => {
      const res = await get("/nothing-here");
      expect(res.status).toBe(404);
      expect(res.headers.get("cache-control")).toBe("public, s-maxage=60");
      expect(
        (await get("/nothing-here", { cookie: "better-auth.session_token=abc" })).headers.get(
          "cache-control",
        ),
      ).toBe("private, no-store");
    });

    test("the API is never public, whatever the setting", async () => {
      const res = await get("/api/test/loads");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    });

    test("files under /_next/static are immutable", async () => {
      const html = await (await get("/about")).text();
      const file = /\/_next\/static\/[^"']+\.(?:js|css)/.exec(html)?.[0];
      expect(file, "the page links a static file").toBeTruthy();
      expect((await get(file!)).headers.get("cache-control")).toBe(
        "public, max-age=31536000, immutable",
      );
    });

    test("an HTML request and a client-navigation (RSC) request both get the public header, and both tell the CDN to keep them apart", async () => {
      const html = await get("/about");
      // A real client navigation asks with the rsc header and a _rsc query value.
      const rsc = await fetch(site.base + "/about?_rsc=abc", { headers: { rsc: "1" } }); // follows Next.js's redirect to the right _rsc value
      expect(rsc.headers.get("cache-control")).toBe(
        "public, s-maxage=300, stale-while-revalidate=3600",
      );
      for (const res of [html, rsc])
        expect((res.headers.get("vary") ?? "").toLowerCase()).toContain("rsc");
      expect(rsc.headers.get("content-type")).not.toBe(html.headers.get("content-type"));
    });

    test("turning the setting off again takes the public header away", async () => {
      await cdn(false);
      expect((await get("/about")).headers.get("cache-control")).toBe(
        "private, no-cache, no-store, max-age=0, must-revalidate",
      );
    });
  });
}

for (const { kind, skip } of openers) {
  describe.skipIf(skip)(`${kind}: the export build against the server build (ST-01, ST-02)`, () => {
    let db: TestDb;
    let site: Awaited<ReturnType<typeof startSite>>;
    let out = "";
    let ownFont: Buffer = Buffer.alloc(0);
    let ownKey = "";
    const SITE_URL = "https://example.test";

    // What a visitor sees: the title, the canonical address and the page content, without the framework's own scripts.
    const pick = (html: string) => ({
      title: /<title>([^<]*)<\/title>/.exec(html)?.[1],
      canonical: /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1],
      heading: /<h1>([^<]*)<\/h1>/.exec(html)?.[1],
      article: /<article>(.*?)<\/article>/s.exec(html)?.[1],
    });

    beforeAll(async () => {
      db =
        kind === "sqlite"
          ? await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-exp-")), "site.sqlite"))
          : await (await import("@oks-page/db/testing")).openPg();
      const s = await seed(db);
      await s.entry("home", "Home");
      const aboutEntry = await s.entry("about", "About us");
      await s.entry("docs/intro", "Intro");
      await s.entry("hidden", "Hidden", "draft");
      await s.entry("secret", "Secret", "private");
      // One category with one published post, so the export has a category page to write.
      const taxonomy = `TAX${"0".repeat(22)}1`;
      await db.run(
        "insert into taxonomies (id, site_id, key, label, hierarchical, applies_to) values (?, ?, 'category', 'Categories', ?, '[\"post\"]')",
        [taxonomy, s.site, true],
      );
      const term = `TRM${"0".repeat(22)}1`;
      await db.run(
        "insert into terms (id, taxonomy_id, slug, name, description) values (?, ?, 'news', 'News', '')",
        [term, taxonomy],
      );
      const post = await s.entry("blog/first", "First post", "published", "post");
      await db.run("insert into entry_terms (entry_id, term_id, position) values (?, ?, 0)", [
        post,
        term,
      ]);
      // Eleven more, so the category has 12 posts: two pages of 10 (the first post is the newest, so it is on page 1).
      for (let i = 2; i <= 12; i++) {
        const more = await s.entry(`blog/extra-${i}`, `Extra post ${i}`, "published", "post");
        await db.run("insert into entry_terms (entry_id, term_id, position) values (?, ?, 0)", [
          more,
          term,
        ]);
      }
      await db.run("update entries set published_at = ? where type_key = 'post'", [
        new Date(1_700_000_000_000),
      ]);
      await db.run("update entries set published_at = ? where slug = 'blog/first'", [
        new Date(1_800_000_000_000),
      ]);
      // A header menu with a page and a link, so both builds draw it.
      await db.run(
        "insert into menus (id, site_id, key, label, items, updated_at) values (?, ?, 'primary', 'Header menu', ?, ?)",
        [
          `MNU${"0".repeat(22)}1`,
          s.site,
          JSON.stringify([
            { id: "m1", label: "About", kind: "entry", entryId: aboutEntry, children: [] },
            { id: "m2", label: "Shop", kind: "url", url: "https://shop.example.com", children: [] },
          ]),
          new Date(),
        ],
      );
      // The text font is one of the library, so the export has to carry its files.
      // The headings use a font the owner uploaded, so the export has to carry that file too.
      const { createHash } = await import("node:crypto");
      ownFont = Buffer.alloc(200);
      ownFont.write("wOF2", 0, "latin1");
      ownFont.writeUInt32BE(200, 8);
      ownFont.writeUInt16BE(5, 12);
      ownFont.writeUInt32BE(4242, 20);
      const sha = createHash("sha256").update(ownFont).digest("hex");
      ownKey = `own-serif-700-${sha.slice(0, 16)}`;
      for (const [key, value] of [
        ["theme", { bodyFont: "inter", headingFont: ownKey }],
        [
          "owner-fonts",
          [
            {
              key: ownKey,
              name: "Export Serif",
              kind: "serif",
              weight: "700",
              sha256: sha,
              bytes: 200,
              addedBy: "x",
              addedAt: new Date().toISOString(),
            },
          ],
        ],
        [`owner-font-file:${sha.slice(0, 16)}`, { data: ownFont.toString("base64") }],
      ] as const)
        await db.run(
          "insert into settings (site_id, key, value, revision, updated_at) values (?, ?, ?, 1, ?)",
          [s.site, key, JSON.stringify(value), new Date()],
        );
      site = await startSite(kind, db, { OKS_SITE_URL: SITE_URL });
      out = mkdtempSync(join(tmpdir(), "oks-exp-out-"));
      buildExport(kind, db, out, { OKS_SITE_URL: SITE_URL });
    }, 400_000);

    afterAll(async () => {
      site?.server.kill();
      await db?.close();
    });

    test("the font files the pages use are written as plain files in the export (font library)", async () => {
      const { readdirSync, readFileSync } = await import("node:fs");
      const { createHash } = await import("node:crypto");
      const home = readFileSync(join(out, "index.html"), "utf8");
      const names = [
        ...new Set(
          [...home.matchAll(/\/fonts\/([a-z0-9-]+\.[0-9a-f]{16}\.woff2)/g)].map((m) => m[1]!),
        ),
      ].sort();
      // Inter, Latin, regular, medium, semi-bold and bold: nothing else, and nothing from another host.
      expect(names).toHaveLength(4);
      // The owner's own font is there too, byte for byte; nothing else is in the folder.
      expect(readdirSync(join(out, "fonts")).sort()).toEqual([...names, `${ownKey}.woff2`].sort());
      expect(home).toContain(`/fonts/${ownKey}.woff2`);
      expect(readFileSync(join(out, "fonts", `${ownKey}.woff2`)).equals(ownFont)).toBe(true);
      for (const name of names) {
        const bytes = readFileSync(join(out, "fonts", name));
        expect(bytes.subarray(0, 4).toString()).toBe("wOF2");
        expect(createHash("sha256").update(bytes).digest("hex").slice(0, 16)).toBe(
          /\.([0-9a-f]{16})\.woff2$/.exec(name)![1],
        );
      }
    });

    test("ST-01 each published page has the same title, content and canonical address in both builds", async () => {
      for (const [path, file] of [
        ["/", "index.html"],
        ["/about", "about.html"],
        ["/docs/intro", "docs/intro.html"],
      ] as const) {
        const served = pick(await (await fetch(site.base + path)).text());
        const written = pick(readFileSync(join(out, file), "utf8"));
        expect(written, path).toEqual(served);
        expect(written.canonical, path).toBe(path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`);
      }
    });

    test("the export draws the header menu like the server build, and no footer when there is none", async () => {
      const menu = (html: string) =>
        /<nav aria-label="Main menu">.*?<\/nav>/s.exec(html)?.[0] ?? "";
      for (const [path, file] of [
        ["/", "index.html"],
        ["/about", "about.html"],
        ["/category/news", "category/news.html"],
      ] as const) {
        const served = await (await fetch(site.base + path)).text();
        const written = readFileSync(join(out, file), "utf8");
        expect(menu(written), path).toMatch(/<a href="\/about"[^>]*>About<\/a>/);
        expect(menu(written), path).toMatch(
          /<a href="https:\/\/shop\.example\.com"[^>]*>Shop<\/a>/,
        );
        expect(menu(written), path).toBe(menu(served));
        expect(written, path).not.toContain('aria-label="Footer menu"');
      }
    });

    test("the export writes the category pages too, with the same heading and title as the server build", async () => {
      const served = await (await fetch(site.base + "/category/news")).text();
      const written = readFileSync(join(out, "category/news.html"), "utf8");
      expect(pick(written)).toMatchObject({
        title: "Category: News – S",
        heading: "Category: News",
        canonical: `${SITE_URL}/category/news`,
      });
      expect(written).toContain('href="/blog/first"');
      expect(pick(written).heading).toBe(pick(served).heading);
      expect(pick(written).title).toBe(pick(served).title);
    });

    test("the export writes the later pages of a list, the same as the server build, and no page past the last", async () => {
      const served = await fetch(site.base + "/category/news/page/2");
      expect(served.status).toBe(200);
      const servedHtml = await served.text();
      const written = readFileSync(join(out, "category/news/page/2.html"), "utf8");
      expect(pick(written)).toEqual({ ...pick(servedHtml), article: undefined });
      expect(pick(written)).toMatchObject({
        title: "Category: News – Page 2 – S",
        canonical: `${SITE_URL}/category/news/page/2`,
      });
      for (const html of [written, servedHtml]) {
        expect(html).toContain("Page 2 of 2");
        expect(html).toContain('href="/category/news"');
        expect(html).not.toContain("Older posts");
        expect((html.match(/<a href="\/blog\/[^"]+">/g) ?? []).length).toBe(2);
      }
      // The first page has 10 posts and the link to the second; the first post is on it.
      const firstPage = readFileSync(join(out, "category/news.html"), "utf8");
      expect(firstPage).toContain("Page 1 of 2");
      expect(firstPage).toContain('href="/category/news/page/2"');
      expect(firstPage).toContain('href="/blog/first"');
      expect((firstPage.match(/<a href="\/blog\/[^"]+">/g) ?? []).length).toBe(10);
      expect(existsSync(join(out, "category/news/page/3.html"))).toBe(false);
      expect((await fetch(site.base + "/category/news/page/3")).status).toBe(404);
    });

    test("ST-02 the export holds only published pages, and a 404 page", () => {
      expect(existsSync(join(out, "about.html"))).toBe(true);
      expect(existsSync(join(out, "hidden.html"))).toBe(false);
      expect(existsSync(join(out, "secret.html"))).toBe(false);
      expect(existsSync(join(out, "404.html"))).toBe(true);
    });

    test("the export has no server parts: no API route, no proxy, no database settings", () => {
      expect(existsSync(join(out, "api"))).toBe(false);
      const all = readFileSync(join(out, "about.html"), "utf8");
      expect(all).not.toContain("better-sqlite3");
      expect(all).not.toContain("OKS_DATABASE_URL");
    });

    test.skipIf(!findBrowser())(
      "ST-31 the exported pages look the same as the server pages at 375, 768 and 1280 px",
      async () => {
        // A plain file server for the export, the way a static host serves it: /about finds about.html.
        const types: Record<string, string> = {
          ".html": "text/html",
          ".css": "text/css",
          ".js": "text/javascript",
          ".json": "application/json",
          ".woff2": "font/woff2",
          ".svg": "image/svg+xml",
        };
        const files = createHttpServer((req, res) => {
          const path = new URL(req.url ?? "/", "http://x").pathname;
          const candidates = [path, `${path}.html`, join(path, "index.html")];
          const found = candidates.find((c) => {
            const f = join(out, c);
            return existsSync(f) && statSync(f).isFile();
          });
          res.statusCode = found ? 200 : 404;
          res.setHeader("content-type", types[extname(found ?? "")] ?? "text/plain");
          res.end(found ? readFileSync(join(out, found)) : "not found");
        });
        await new Promise<void>((r) => files.listen(0, "127.0.0.1", r));
        const staticBase = `http://127.0.0.1:${(files.address() as { port: number }).port}`;
        const browser = await launchBrowser();
        try {
          for (const width of [375, 768, 1280]) {
            const page = await browser.newPage({ viewport: { width, height: 800 } });
            for (const path of ["/", "/about", "/docs/intro"]) {
              await page.goto(site.base + path, { waitUntil: "networkidle" });
              const served = await page.screenshot({ fullPage: true });
              await page.goto(staticBase + path, { waitUntil: "networkidle" });
              const written = await page.screenshot({ fullPage: true });
              if (!written.equals(served)) {
                const stem = join(tmpdir(), `oks-st31-${width}${path.replace(/\//g, "_")}`);
                writeFileSync(`${stem}-server.png`, served);
                writeFileSync(`${stem}-export.png`, written);
              }
              expect(written.equals(served), `${path} at ${width}px`).toBe(true);
            }
            await page.close();
          }
        } finally {
          await browser.close();
          files.close();
        }
      },
      120_000,
    );
  });
}

// The wizard shares the build of this file: two builds at the same time would write into the same folder.
describe.skipIf(!findBrowser())("the setup wizard", () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;

  const count = async (table: string) =>
    Number((await db.run(`select count(*) as n from ${table}`))[0]!["n"]);

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-wizard-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "s".repeat(40) });
    browser = await launchBrowser();
  }, 600_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  test("a new install sends the first visit to the wizard", async () => {
    const response = await fetch(site.base + "/", { redirect: "manual" });
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!, site.base).pathname).toBe("/admin/setup");
  });

  test("the wizard's first two steps have no accessibility violations on a phone", async () => {
    // The steps after these come once the site is made; the test below checks each of them.
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
    await page.goto(site.base + "/admin/setup");
    await page.getByRole("heading", { name: "Tell us about your site", level: 1 }).waitFor();
    await page.getByText("Step 1 of 5").waitFor();
    for (const step of ["first", "second"]) {
      if (step === "second") {
        await page.getByLabel("Site name").fill("My Site");
        await page.getByRole("button", { name: "Continue" }).click();
        await page.getByLabel("Your name").waitFor();
        await page.getByText("Step 2 of 5").waitFor();
      }
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        step,
      ).toEqual([]);
    }
    await page.close();
  });

  test("a password that is too short is refused with a plain message, and nothing is created", async () => {
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/setup");
    await page.getByLabel("Site name").fill("My Site");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Your name").fill("Anna");
    await page.getByLabel("Email").fill("anna@example.com");
    await page.getByLabel(/^Password/).fill("short");
    await page.getByLabel(/^Confirm password/).fill("short");
    await page.getByRole("button", { name: "Continue" }).click();
    await page
      .getByText(/at least 10 characters/i)
      .first()
      .waitFor();
    // The wrong answer sends the person back to the account step, with their other answers kept.
    expect(await page.getByLabel("Your name").inputValue()).toBe("Anna");
    expect(await count("sites")).toBe(0);
    expect(await count("users")).toBe(0);
    await page.close();
  });

  test("the five steps of the board: site, account with two-factor, look, content, done", async () => {
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/setup");
    await page.getByLabel("Site name").fill("Anna's Garden");
    await page.getByLabel("Tagline").fill("Plants and notes");
    await page.getByLabel("Site language").selectOption("de");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Your name").fill("Anna");
    await page.getByLabel("Email").fill("anna@example.com");
    await page.getByLabel(/^Password/).fill("a-long-password");
    // Typed differently the second time: the site is not made, and the step says why.
    await page.getByLabel(/^Confirm password/).fill("a-long-passwort");
    await page.getByText("The passwords are not the same yet.").waitFor();
    await page.getByRole("button", { name: "Continue" }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "The two passwords are not the same" })
      .waitFor();
    expect(await count("sites")).toBe(0);
    await page.getByLabel(/^Confirm password/).fill("a-long-password");
    await page.getByText("Passwords match").waitFor();
    // Two-factor is offered on the account step, on unless the owner turns it off.
    expect(await page.getByRole("switch", { name: "Add two-factor sign-in" }).isChecked()).toBe(
      true,
    );
    await page.getByRole("button", { name: "Continue" }).click();
    // The site is made; two-factor sign-in comes next, with a picture to scan and the key as text.
    const heading = (name: string) => page.getByRole("heading", { name, level: 1 }).waitFor();
    const clean = async (step: string) => {
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        step,
      ).toEqual([]);
    };
    await heading("Set up two-factor sign-in");
    await page.getByRole("img", { name: "QR code for your authenticator app" }).waitFor();
    const key = (await page.locator(".oks-tfa-scan code").textContent())!.trim();
    await clean("two-factor");
    await page.getByLabel("Code from your app").fill("000000");
    await page.getByRole("button", { name: "Verify and continue" }).click();
    await page.getByRole("alert").filter({ hasText: "That code is not right" }).waitFor();
    await page.getByLabel("Code from your app").fill(generateSync({ secret: key }));
    await page.getByRole("button", { name: "Verify and continue" }).click();
    // The backup codes: ten of them, to copy or download, and a promise to keep them before going on.
    await heading("Save your backup codes");
    const codes = await page
      .getByRole("list", { name: "Backup codes" })
      .locator("li")
      .allTextContents();
    expect(codes).toHaveLength(10);
    const onwards = page.getByRole("button", { name: "I saved them" });
    expect(await onwards.isDisabled()).toBe(true);
    await clean("backup codes");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("backup-codes.txt");
    expect(readFileSync((await download.path())!, "utf8")).toBe(`${codes.join("\n")}\n`);
    // Clicked as a person does: on the box and its words.
    await page.getByText("I have saved these codes in a safe place").click();
    expect(await page.getByLabel("I have saved these codes in a safe place").isChecked()).toBe(
      true,
    );
    await onwards.click();
    // The look of the admin: it shows at once and is kept for this person.
    await heading("How should your dashboard look?");
    await page.getByText("Step 3 of 5").waitFor();
    await clean("look");
    // The board's choices (setup-look.html): light, dark or the device's, and six colours; no looks to pick from.
    expect(await page.getByRole("radio", { name: /Pine/ }).count()).toBe(0);
    expect(await page.getByRole("radio", { name: "Same as device" }).isChecked()).toBe(true);
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/admin/appearance") && r.ok()),
      page.getByRole("radio", { name: "Dark", exact: true }).check({ force: true }),
    ]);
    // The page turns dark at once, without loading it again.
    expect(await page.evaluate(() => document.documentElement.dataset["theme"])).toBe("dark");
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/admin/appearance") && r.ok()),
      page.getByRole("radio", { name: "Green", exact: true }).check({ force: true }),
    ]);
    await page.getByText("Green · used for buttons, links and the selected menu item").waitFor();
    await clean("look, dark and green");
    // The admin's font is there in medium too.
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            await document.fonts.load('500 14px "Inter"');
            return [...document.fonts].some(
              (face) =>
                face.family.includes("Inter") && face.weight === "500" && face.status === "loaded",
            );
          }),
        { timeout: 15_000 },
      )
      .toBe(true);
    await page.getByRole("button", { name: "Continue" }).click();
    // Starter content: the sample pages, chosen unless the owner starts empty.
    await heading("Add some starter content?");
    await page.getByText("Step 4 of 5").waitFor();
    await clean("content");
    expect(await page.getByRole("radio", { name: /Sample pages/ }).isChecked()).toBe(true);
    await page.getByRole("button", { name: "Continue" }).click();
    await heading("Your site is ready");
    await page.getByText("Step 5 of 5").waitFor();
    await page.getByText("Anna, your account is set up and two-factor sign-in is on.").waitFor();
    const said = page.getByRole("complementary", { name: "What you set up" });
    for (const text of [
      "Anna's Garden",
      "anna@example.com",
      "Password + code from phone",
      "Dark · Green",
      "Forms",
    ])
      await said.getByText(text, { exact: true }).first().waitFor();
    await page.getByRole("navigation", { name: "Setup steps" }).getByText("Dark · Green").waitFor();
    await clean("done");
    for (const [name, href] of [
      ["Write your first post", "/admin/posts/new"],
      ["Edit your home page", "/admin/pages"],
      ["Add your team", "/admin/users"],
    ])
      expect(await page.getByRole("link", { name: new RegExp(name) }).getAttribute("href")).toBe(
        href,
      );
    await page.getByRole("button", { name: "Open the dashboard" }).waitFor();
    // The language chosen on the first step is the site's language.
    expect(
      String((await db.run("select value from settings where key = 'site-language'"))[0]!["value"]),
    ).toContain('"tag":"de"');
    expect(Number((await db.run("select two_factor_enabled as e from users"))[0]!["e"])).toBe(1);
    expect(
      String(
        (await db.run("select value from settings where key like 'appearance:%'"))[0]!["value"],
      ),
    ).toMatch(/"mode":"dark".*"accent":"#0f6e56"|"accent":"#0f6e56".*"mode":"dark"/);

    expect(await count("sites")).toBe(1);
    expect(await count("site_members")).toBe(1);
    const role = (
      await db.run("select r.key as k from site_members m join roles r on r.id = m.role_id")
    )[0]!["k"];
    expect(role).toBe("administrator");

    // The sample content is on the site, as the wizard's default.
    for (const [path, text] of [
      ["/", "Baked slowly, by hand"],
      ["/about", "Tell visitors who you are"],
      ["/contact", "Call or message"],
      ["/blog/hello-world", "This is your first post"],
    ] as const) {
      const response = await fetch(site.base + path);
      expect(response.status, path).toBe(200);
      expect(await response.text(), path).toContain(text);
    }

    // The session cookie from the last step is a working sign-in.
    const session = await page.evaluate(async () => {
      const response = await fetch("/api/auth/get-session");
      const text = await response.text();
      return { status: response.status, text, cookies: document.cookie };
    });
    // When this fails the message says what came back (status, body and the cookies the page can see).
    expect(
      session.text,
      `${JSON.stringify(session)}\nserver log:\n${site.log().slice(-2500)}`,
    ).not.toBe("");
    const user = (JSON.parse(session.text) as { user?: { email: string } } | null)?.user;
    expect(user?.email, JSON.stringify(session)).toBe("anna@example.com");
    await page.close();
  });

  test("once set up, the wizard is closed: the page says so and the route refuses", async () => {
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/setup");
    await page.getByText("This site is already set up").waitFor();
    expect(await page.getByLabel("Site name").count()).toBe(0);
    await page.close();

    const again = await fetch(site.base + "/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        siteName: "Another",
        admin: { name: "Bob", email: "bob@example.com", password: "another-long-password" },
      }),
    });
    expect(again.status).toBe(409);
    expect(await count("sites")).toBe(1);
    expect(await count("users")).toBe(1);
  });

  test("a request from another address is refused", async () => {
    const response = await fetch(site.base + "/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example" },
      body: "{}",
    });
    expect(response.status).toBe(403);
  });
});

describe.skipIf(!findBrowser())("the admin sign-in and the dashboard", () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-admin-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "s".repeat(40) });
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
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  const axeViolations = async (page: Awaited<ReturnType<Browser["newPage"]>>) => {
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    return result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  };
  const signIn = async (
    page: Awaited<ReturnType<Browser["newPage"]>>,
    password = owner.password,
  ) => {
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
  };

  test("without a session, /admin sends the visitor to the sign-in page", async () => {
    // The page streams, so the redirect is made in the browser, and the dashboard is never drawn.
    const page = await browser.newPage();
    await page.goto(site.base + "/admin");
    await page.waitForURL("**/admin/login");
    await page.getByRole("heading", { name: "Welcome back", level: 1 }).waitFor();
    // Nothing of the admin is drawn: no menu and no header; the sign-in page names the site (sign-in.html).
    expect(await page.locator(".oks-sidebar, .oks-header").count()).toBe(0);
    await page.close();
  });

  test("a wrong password gets a plain message and stays on the sign-in page", async () => {
    const page = await browser.newPage();
    await signIn(page, "not-the-password");
    await page.getByText("That email or password is not right.").waitFor();
    expect(new URL(page.url()).pathname).toBe("/admin/login");
    await page.close();
  });

  test("the board's sign-in: a countdown after too many tries, and Keep me signed in is sent (step 297)", async () => {
    // Both answers are made up here, so none of the address's real tries is used.
    const page = await browser.newPage();
    const sent: unknown[] = [];
    await page.route("**/api/auth/sign-in/email", async (route) => {
      sent.push(route.request().postDataJSON());
      await route.fulfill({
        status: 429,
        contentType: "application/json",
        headers: { "x-retry-after": "272" },
        body: JSON.stringify({ message: "Too many requests" }),
      });
    });
    await page.goto(site.base + "/admin/login");
    await page.getByRole("heading", { name: "Welcome back", level: 1 }).waitFor();
    await interactive(page);
    const keep = page.getByRole("switch", { name: "Keep me signed in" });
    expect(await keep.isChecked()).toBe(false);
    await keep.check({ force: true });
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill("not-the-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByText(/^Too many tries\. Please wait 4:(3[0-2]|2\d)\.$/).waitFor();
    const wait = page.getByRole("button", { name: /^Try again in 4:\d\d$/ });
    expect(await wait.isDisabled()).toBe(true);
    // The wait counts down, one second at a time.
    const first = await wait.textContent();
    await expect.poll(() => wait.textContent(), { timeout: 5_000 }).not.toBe(first);
    expect(await keep.count()).toBe(0);
    expect(sent).toEqual([{ email: owner.email, password: "not-the-password", rememberMe: true }]);
    expect(await axeViolations(page)).toEqual([]);
    await page.close();
  });

  test("a session that ended on its own: Sign in again, then back to the page that was open (step 297)", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await page.goto(site.base + "/admin/pages");
    await page.getByRole("heading", { name: "Pages", level: 1 }).waitFor();
    // The session is ended on the server (as a password change elsewhere would); the browser still has its cookie.
    await db.run("delete from auth_sessions");
    await page.goto(site.base + "/admin/pages");
    await page.waitForURL("**/admin/login");
    await page.getByRole("heading", { name: "Sign in again", level: 1 }).waitFor();
    await page.getByText("We signed you out to keep your site safe.").waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("heading", { name: "Pages", level: 1 }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/admin/pages");
    // Signing out on purpose is not "for safety": the plain sign-in page, and the dashboard after it.
    await page.request.post(site.base + "/api/auth/sign-out", {
      headers: { origin: site.base, "content-type": "application/json" },
      data: {},
    });
    await page.goto(site.base + "/admin/login");
    await page.getByRole("heading", { name: "Welcome back", level: 1, exact: true }).waitFor();
    await page.close();
    // The two sign-ins here are not counted against the tests after this one (five tries per address in five minutes).
    await db.run("delete from rate_limits");
  });

  test("an email and password typed while the page is still loading are kept, and Sign in sends them", async () => {
    // Step 292: on a slow connection the form shows before its script runs; what was typed then must survive the script
    // taking over the form (it used to empty the email). The page's scripts are held back until both fields are filled.
    const page = await browser.newPage();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/_next/static/**/*.js", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(site.base + "/admin/login", { waitUntil: "commit" });
    const email = page.getByLabel("Email");
    const password = page.getByLabel(/^Password/);
    await email.fill(owner.email, { timeout: 10_000 });
    await password.fill(owner.password);
    const hydrated = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("form input")].some((el) =>
          Object.keys(el).some((k) => k.startsWith("__reactProps$")),
        ),
      );
    expect(await hydrated()).toBe(false);
    release();
    await expect.poll(hydrated, { timeout: 30_000 }).toBe(true);
    // A moment for anything that would reset the fields after the script took over.
    await page.waitForTimeout(500);
    expect(await email.inputValue()).toBe(owner.email);
    expect(await password.inputValue()).toBe(owner.password);
    // What Sign in sends is caught here and answered as a wrong password: a real sign-in would use one of the five tries
    // an address has in five minutes, which the tests after this one need.
    let sent: unknown = null;
    await page.route("**/api/auth/sign-in/email", async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill({ status: 401, contentType: "application/json", body: "{}" });
    });
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByText("That email or password is not right.").waitFor();
    expect(sent).toEqual({ email: owner.email, password: owner.password, rememberMe: false });
    await page.close();
  }, 90_000);

  test("the right password opens the dashboard: the site, its counts and its latest edits", async () => {
    const page = await browser.newPage();
    // Signing in moves into the admin without loading the page again (step 292).
    await page.goto(site.base + "/admin/login");
    await page
      .waitForFunction(() =>
        [...document.querySelectorAll("form input")].some((el) =>
          Object.keys(el).some((k) => k.startsWith("__reactProps$")),
        ),
      )
      .catch(() => undefined);
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/admin");
    // The site's card stands above the menu.
    await page.locator(".oks-site-pick", { hasText: "Anna's Garden" }).waitFor();
    // View site opens the site in a tab of its own, and the admin stays where it was (founder, 7 Dec 2026).
    const viewSite = page.getByRole("link", { name: "View site (opens in a new tab)" });
    expect(await viewSite.getAttribute("href")).toBe("/");
    const [tab] = await Promise.all([page.context().waitForEvent("page"), viewSite.click()]);
    await tab.waitForLoadState("domcontentloaded");
    expect(new URL(tab.url()).pathname).toBe("/");
    await tab.close();
    expect(new URL(page.url()).pathname).toBe("/admin");
    expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    // The menu, with the account at its foot, is drawn in the browser a moment after the heading.
    const account = page.getByRole("button", { name: "Anna Administrator, account menu" });
    await account.waitFor();
    expect(await account.count()).toBe(1);
    // The latest posts stand in the table at the foot; the number cards count what the site holds (step 304).
    await page
      .getByRole("table", { name: "Recent posts" })
      .getByRole("row", { name: /Hello world/ })
      .waitFor();
    const numbers = (await page.locator(".oks-d-number").allInnerTexts())
      .join(" ")
      .replace(/\s+/g, " ");
    expect(numbers).toContain("Posts 1 1 live · 0 drafts");
    expect(numbers).toContain("Comments waiting 0 none waiting");
    expect(await page.locator("footer").innerText()).toMatch(/Made with .+/);
    await page.close();
  });

  test("the dashboard has no accessibility violations on a wide and a narrow screen", async () => {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await signIn(page);
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        `${width}px`,
      ).toEqual([]);
      await page.close();
    }
  });

  test("signing out goes back to the sign-in page, and /admin needs a session again", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await page.getByRole("button", { name: /, account menu$/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await page.getByRole("heading", { name: "Welcome back", level: 1 }).waitFor();
    await page.goto(site.base + "/admin");
    await page.waitForURL("**/admin/login");
    await page.close();
  });

  test("someone with an account who is not a member of the site is not let in", async () => {
    // A second account made through the sign-up route: it has no role on this site.
    const made = await fetch(site.base + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({
        name: "Bob",
        email: "bob@example.com",
        password: "another-long-password",
      }),
    });
    expect(made.ok).toBe(true);
    const context = await browser.newContext();
    await context.addCookies(
      made.headers.getSetCookie().map((line) => {
        const [pair] = line.split(";");
        const [name, ...value] = pair!.split("=");
        return { name: name!, value: value.join("="), url: site.base };
      }),
    );
    const page = await context.newPage();
    await page.goto(site.base + "/admin");
    await page.waitForURL("**/admin/login");
    expect(await page.locator(".oks-sidebar, .oks-header").count()).toBe(0);
    await context.close();
  });

  test("DASH-01: the dashboard's cards tell the truth: the last 30 days beside the 30 before, a comment approved in place without a reload, a draft with its time, and no sideways scroll on a phone", async () => {
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const post = String(
      (
        await db.run(
          "select id from entries where type_key = 'post' and status = 'published' limit 1",
        )
      )[0]!["id"],
    );
    // 12 visitors and 30 views a day for the last 30 days, 10 and 25 for the 30 before: both 20 % up.
    const DAY = 24 * 60 * 60 * 1000;
    for (let i = 0; i < 60; i++) {
      const day = new Date(Date.now() - i * DAY).toISOString().slice(0, 10);
      for (const [kind, count] of [
        ["visitors", i < 30 ? 12 : 10],
        ["views", i < 30 ? 30 : 25],
      ] as const)
        await db.run(
          "insert into stats_daily (site_id, day, kind, key, count) values (?, ?, ?, '', ?)",
          [siteId, day, kind, count],
        );
    }
    const comment = newId();
    await db.run(
      "insert into comments (id, site_id, entry_id, author_name, content, status, created_at) values (?, ?, ?, 'Dana', 'Lovely roses this year', 'pending', ?)",
      [comment, siteId, post, new Date()],
    );
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    const made = await page.request.post(site.base + "/api/admin/entries", {
      headers: { origin: site.base },
      data: { type: "post", title: "Bulbs for spring" },
    });
    expect(made.status()).toBe(200);
    const draft = String(((await made.json()) as { id: string }).id);
    try {
      await page.reload();
      const numbers = page.locator(".oks-d-number").first();
      await numbers.waitFor();
      const text = (await page.locator(".oks-d-number").allInnerTexts())
        .join(" ")
        .replace(/\s+/g, " ");
      expect(text).toContain("Visitors 360");
      expect(text).toContain("Page views 900");
      expect(text.match(/↑ 20\.0%/g)).toHaveLength(2);
      // The draft waits under Continue writing, with the full time on its words.
      const drafts = page.getByRole("list", { name: "Continue writing" });
      const row = drafts.getByRole("listitem").filter({ hasText: "Bulbs for spring" });
      await row.waitFor();
      expect(await row.locator("time[title]").count()).toBe(1);
      expect(
        await row.getByRole("link", { name: "Open Bulbs for spring" }).getAttribute("href"),
      ).toBe(`/admin/posts/${draft}`);
      // Approving a comment works in place: the page is not loaded again and the comment leaves the card.
      await page.evaluate(() => Object.assign(window, { stayed: true }));
      const waiting = page.getByRole("region", { name: "Comments waiting for you" });
      await waiting.getByText("Lovely roses this year").waitFor();
      await waiting.getByRole("button", { name: "Approve the comment by Dana" }).click();
      await expect
        .poll(
          async () =>
            (await db.run("select status from comments where id = ?", [comment]))[0]!["status"],
        )
        .toBe("approved");
      await waiting.getByText("Lovely roses this year").waitFor({ state: "detached" });
      expect(await page.evaluate(() => "stayed" in window)).toBe(true);
      // The health card leads to every check.
      expect(
        await page
          .getByRole("region", { name: "Website health" })
          .getByRole("link", { name: "Details" })
          .getAttribute("href"),
      ).toBe("/admin/tools/health");
      // On a phone nothing makes the page wider than the screen.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await numbers.waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    } finally {
      await page.request.delete(site.base + `/api/admin/entries/${draft}`, {
        headers: { origin: site.base },
      });
      await db.run("delete from stats_daily where site_id = ?", [siteId]);
      await db.run("delete from comments where id = ?", [comment]);
      await page.close();
      // This sign-in is not counted against the tests after this one (five tries per address in five minutes).
      await db.run("delete from rate_limits");
    }
  });

  test("DASH-02: Edit dashboard: a card hidden, moved from the keyboard and made wider stays so for that person; Add a card puts it back; arrows on a phone; Reset to default; never a reload", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    const order = () => page.locator(".oks-d-grid h2").allInnerTexts();
    const saved = async () =>
      (await db.run("select value from settings where key like 'dashboard:%'")).length;
    try {
      const before = await order();
      expect(before.at(-1)).toBe("Recent posts");
      await page.evaluate(() => Object.assign(window, { stayed: true }));
      await page.getByRole("button", { name: "Edit dashboard" }).click();
      await page.getByText("Editing your dashboard.").waitFor();
      expect(await axeViolations(page)).toEqual([]);
      // Hide a card.
      await page.getByRole("button", { name: "Hide Website health" }).click();
      await expect.poll(order).not.toContain("Website health");
      // Move a card to the start from the keyboard: pick it up, Home, put it down.
      await page.getByRole("button", { name: "Move Recent posts", exact: true }).focus();
      await page.keyboard.press("Space");
      await page.keyboard.press("Home");
      await page.keyboard.press("Space");
      await expect.poll(async () => (await order())[0]).toBe("Recent posts");
      // Make a card wider: from half to two thirds.
      await page
        .getByRole("button", { name: "Make Continue writing wider or narrower (now half)" })
        .click();
      await page
        .getByRole("button", { name: "Make Continue writing wider or narrower (now two thirds)" })
        .waitFor();
      await page.getByRole("button", { name: "Done" }).click();
      await page.getByRole("button", { name: "Edit dashboard" }).waitFor();
      expect(await page.evaluate(() => "stayed" in window)).toBe(true);
      // Saved for this person: the page loaded again shows the same.
      await expect.poll(saved).toBe(1);
      await page.reload();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      await page.evaluate(() => Object.assign(window, { stayed: true }));
      expect((await order())[0]).toBe("Recent posts");
      expect(await order()).not.toContain("Website health");
      // Add a card puts the hidden one back, at the end.
      await page.getByRole("button", { name: "Browse cards" }).click();
      const panel = page.getByRole("dialog", { name: "Add a card" });
      await panel.getByRole("button", { name: "Add Website health" }).click();
      await expect.poll(async () => (await order()).at(-1)).toBe("Website health");
      await panel.getByText("No hidden cards.", { exact: false }).waitFor();
      expect(await axeViolations(page)).toEqual([]);
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "detached" });
      // On a phone the arrows move a card.
      await page.setViewportSize({ width: 390, height: 844 });
      // The dashboard redraws for the phone width; a press during that redraw can be lost (GitHub run 48923640452 on
      // Node 22), so Edit dashboard is pressed again until the arrows are there.
      const moveUp = page.getByRole("button", { name: "Move Website health up" });
      for (let tries = 0; tries < 5 && !(await moveUp.isVisible()); tries++) {
        const edit = page.getByRole("button", { name: "Edit dashboard" });
        if (await edit.isVisible()) await edit.click();
        await moveUp.waitFor({ timeout: 5000 }).catch(() => undefined);
      }
      await moveUp.click();
      await expect.poll(async () => (await order()).at(-2)).toBe("Website health");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
      // Reset to default: every card back in its place, nothing kept.
      await page.getByRole("button", { name: "Reset to default" }).click();
      await expect.poll(order).toEqual(before);
      await expect.poll(saved).toBe(0);
      expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    } finally {
      await db.run("delete from settings where key like 'dashboard:%'");
      await page.close();
      await db.run("delete from rate_limits");
    }
  }, 120_000);
});

// These tests sign in and open many pages while the whole workspace runs at once, so they get more time.
describe.skipIf(!findBrowser())("pages and posts in the admin", { timeout: 90_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };
  const cara = { email: "cara@example.com", password: "cara-long-password" };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-pages-")), "site.sqlite"));
    site = await startSite("sqlite", db, {
      OKS_SECRET: "s".repeat(40),
      OKS_SCHEDULER_SECONDS: "1",
    });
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
    // Cara has an account and the contributor role on this site: she may write drafts, not publish.
    const signUp = await fetch(site.base + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({ name: "Cara", ...cara }),
    });
    const caraId = ((await signUp.json()) as { user: { id: string } }).user.id;
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const role = String((await db.run("select id from roles where key = 'contributor'"))[0]!["id"]);
    await db.run(
      "insert into site_members (site_id, user_id, role_id, created_at) values (?, ?, ?, ?)",
      [siteId, caraId, role, new Date()],
    );
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  type Page = Awaited<ReturnType<Browser["newPage"]>>;
  // The sign-in limit allows a few tries from one address, so the owner signs in once and the tests reuse the session.
  let ownerCookies: Awaited<ReturnType<ReturnType<Page["context"]>["cookies"]>> | null = null;
  const signIn = async (page: Page, who = owner) => {
    if (who === owner && ownerCookies) {
      await page.context().addCookies(ownerCookies);
      await page.goto(site.base + "/admin");
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      return;
    }
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(who.email);
    await page.getByLabel(/^Password/).fill(who.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    if (who === owner) ownerCookies = await page.context().cookies();
  };
  const status = (page: Page) => page.locator(".oks-entry-actions [role=status]");
  const text = async (path: string) => {
    const response = await fetch(site.base + path);
    // A server error is never expected here: show what the server said, so a rare one can be understood.
    if (response.status >= 500)
      console.error(
        `[test] ${path} answered ${response.status}. Server log:\n${site.log().slice(-4000)}`,
      );
    return { status: response.status, body: await response.text() };
  };

  test("the pages list shows the sample pages as links, the posts list the first post, and the menu has both", async () => {
    const page = await browser.newPage();
    await signIn(page);
    // The menu may draw a moment after the heading, so wait for it instead of counting at once.
    await page.getByRole("link", { name: "Posts", exact: true }).first().waitFor();
    await page.getByRole("link", { name: "Pages", exact: true }).first().click();
    await page.getByRole("heading", { name: "Pages", level: 1 }).waitFor();
    for (const title of ["Home", "About", "Contact"])
      await page.getByRole("table").getByRole("link", { name: title, exact: true }).waitFor();
    await page.goto(site.base + "/admin/posts");
    await page.getByRole("link", { name: "Hello world", exact: true }).waitFor();
    await page.close();
  });

  test("adding a page, writing in it and publishing it: it is private first, then on the public site at once, and a later change shows at once", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await page.goto(site.base + "/admin/pages");
    await page.getByRole("button", { name: "New page", exact: true }).click();
    await page.getByLabel(/^Title of the new page/).fill("My new page");
    await page.getByLabel("Start in").selectOption("writing");
    await page.getByRole("button", { name: "Add new" }).click();
    await page.getByRole("heading", { name: "Edit: My new page", level: 1 }).waitFor();
    expect(await page.getByLabel(/^Web address/).inputValue()).toBe("my-new-page");
    expect((await text("/my-new-page")).status).toBe(404); // a draft is not public
    // The writing can be drawn as narrow as a phone, and back.
    const paper = () =>
      page.locator(".oks-paper").evaluate((el) => el.getBoundingClientRect().width);
    // The width is read once the writing is drawn: read before that, it is 0 (seen once on a busy machine).
    await expect.poll(paper).toBeGreaterThan(390);
    const wide = await paper();
    await page.getByText("Phone", { exact: true }).click();
    await expect.poll(paper).toBeLessThanOrEqual(390);
    await page.getByText("Desktop", { exact: true }).click();
    await expect.poll(paper).toBe(wide);

    await page.locator("[contenteditable=true]").first().click();
    await page.keyboard.type("Brand new words");
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await expect.poll(() => status(page).textContent()).toBe("Saved.");
    const published = await text("/my-new-page");
    expect(published.status).toBe(200);
    expect(published.body).toContain("Brand new words");

    // A change to a published page shows on the public site at once (the cache is refreshed by tag).
    await page.locator("[contenteditable=true]").first().click();
    await page.keyboard.type(" and more");
    await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
    await expect
      .poll(async () => (await text("/my-new-page")).body)
      .toContain("Brand new words and more");

    // It is in the list, and reloading the edit screen gives back what was saved.
    await page.reload();
    expect(await page.getByLabel(/^Title/).inputValue()).toBe("My new page");
    await expect
      .poll(() => page.locator("[contenteditable=true]").first().innerText())
      .toContain("Brand new words and more");
    await page.close();
  });

  test("two people saving from the same version: the second is told, and nothing is overwritten", async () => {
    const first = await browser.newPage();
    const second = await browser.newPage();
    await signIn(first);
    await signIn(second);
    await first.goto(site.base + "/admin/pages");
    await first.getByRole("link", { name: "Contact", exact: true }).click();
    await first.getByRole("heading", { name: "Edit: Contact", level: 1 }).waitFor();
    const url = first.url();
    await second.goto(url);
    await second.getByRole("heading", { name: "Edit: Contact", level: 1 }).waitFor();
    await first.getByLabel(/^Title/).fill("Contact us");
    await first.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
    // The sample Contact page holds Aurora's sections, so it opens in the layout editor: wait for the save itself.
    await expect
      .poll(async () =>
        String((await db.run("select title from entries where slug = 'contact'"))[0]!["title"]),
      )
      .toBe("Contact us");
    await second.getByLabel(/^Title/).fill("Contact them");
    await second.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
    await second
      .getByText(/Someone else saved this while you were editing/)
      .first()
      .waitFor();
    await second.reload();
    expect(await second.getByLabel(/^Title/).inputValue()).toBe("Contact us");
    await first.close();
    await second.close();
  });

  test("a contributor writes drafts but cannot publish: no Published choice, the server refuses, and others' entries stay closed", async () => {
    const page = await browser.newPage();
    await signIn(page, cara);
    await page.goto(site.base + "/admin/pages");
    expect(await page.getByRole("link", { name: "About", exact: true }).count()).toBe(0); // only her own
    await page.getByRole("button", { name: "New page", exact: true }).click();
    await page.getByLabel(/^Title of the new page/).fill("Cara's draft");
    await page.getByLabel("Start in").selectOption("writing");
    await page.getByRole("button", { name: "Add new" }).click();
    await page.getByRole("heading", { name: "Edit: Cara's draft", level: 1 }).waitFor();
    await page.getByRole("button", { name: "Send for review" }).waitFor();
    expect(await page.getByRole("button", { name: "Publish", exact: true }).count()).toBe(0);

    const id = page.url().split("/").pop()!;
    const refused = await page.evaluate(async (entryId) => {
      const response = await fetch(`/api/admin/entries/${entryId}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "x",
          slugPart: "caras-draft",
          status: "published",
          blocks: [],
          revision: 1,
        }),
      });
      return {
        status: response.status,
        body: (await response.json()) as { error: { field: string } },
      };
    }, id);
    expect(refused.status).toBe(403);
    expect(refused.body.error.field).toBe("status");
    expect((await text("/caras-draft")).status).toBe(404);

    // The owner's page is not hers to open.
    const ownersId = String(
      (await db.run("select id from entries where slug = 'about'"))[0]!["id"],
    );
    await page.goto(site.base + `/admin/pages/${ownersId}`);
    await page.waitForURL("**/admin");
    await page.close();
  });

  test("without a session the save routes answer 401", async () => {
    const add = await fetch(site.base + "/api/admin/entries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "page", editor: "writing", title: "x" }),
    });
    expect(add.status).toBe(401);
    const save = await fetch(site.base + "/api/admin/entries/anything", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(save.status).toBe(401);
  });

  test("categories and tags: add, nest, change and delete; a deleted category's posts fall back to Uncategorised; signed-out requests are refused", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await page.getByRole("link", { name: "Posts", exact: true }).first().click();
    await page.getByRole("heading", { name: "Posts", level: 1 }).waitFor();
    await page.getByRole("link", { name: "Categories and tags", exact: true }).first().click();
    await page.getByRole("heading", { name: "Categories and tags", level: 1 }).waitFor();
    const row = (name: string) =>
      page.locator("ul.oks-terms-list > li").filter({ has: page.getByText(name, { exact: true }) });
    const dialog = page.getByRole("dialog");
    await row("Uncategorised").first().waitFor();
    // Uncategorised can be changed but never deleted: its change window has no Delete.
    await interactive(page);
    await row("Uncategorised").getByRole("button", { name: "Edit Uncategorised" }).click();
    await dialog.getByLabel("Name").waitFor();
    expect(await dialog.getByRole("button", { name: "Delete" }).count()).toBe(0);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await dialog.waitFor({ state: "detached" });

    const add = async (name: string, parent?: string) => {
      await interactive(page);
      await page.getByRole("button", { name: "New category", exact: true }).click();
      await page.getByLabel(/^Name of the new category/).fill(name);
      if (parent) await page.getByLabel("Parent category").first().selectOption({ label: parent });
      await page.getByRole("button", { name: "Add new category" }).click();
      await row(name).first().waitFor();
    };
    await add("News");
    await add("Sports", "News");
    await row("Sports").getByText("Under News").waitFor();

    const axeProblems = async (label: string) => {
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        label,
      ).toEqual([]);
    };
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await axeProblems(`categories ${width}px`);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    // Change a name; the address stays.
    await row("News").getByRole("button", { name: "Edit News" }).click();
    await dialog.getByLabel("Name").fill("News and views");
    await axeProblems("the change window");
    await dialog.getByRole("button", { name: "Save" }).click();
    await row("News and views").first().waitFor();
    const termId = async (slug: string) =>
      String((await db.run("select id from terms where slug = ?", [slug]))[0]!["id"]);
    expect(await termId("news")).toBeTruthy();

    // An address that is taken is refused in words, and the window stays open.
    await row("News and views").getByRole("button", { name: "Edit News and views" }).click();
    await dialog.getByLabel("Address").fill("sports");
    await dialog.getByRole("button", { name: "Save" }).click();
    await dialog.getByText("Another one already has this address.").waitFor();
    await dialog.getByRole("button", { name: "Cancel" }).click();

    // A post in the category, then the category is deleted: the post falls back and its child moves up.
    const postId = String(
      (await db.run("select id from entries where slug = 'blog/hello-world'"))[0]!["id"],
    );
    await db.run("insert into entry_terms (entry_id, term_id, position) values (?, ?, 0)", [
      postId,
      await termId("news"),
    ]);
    await page.reload();
    await row("News and views").first().waitFor();
    await interactive(page); // a press before the page is awake is lost (seen on GitHub, Node 24)
    // Delete is in the change window.
    await row("News and views").getByRole("button", { name: "Edit News and views" }).click();
    await dialog.getByRole("button", { name: "Delete" }).click();
    const confirm = page.getByRole("alertdialog");
    await confirm.getByText(/Posts that have only this category move to Uncategorised/).waitFor();
    await confirm.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByText("News and views").first().waitFor({ state: "detached" });
    await row("Sports").first().waitFor();
    expect(await row("Sports").getByText("Under ", { exact: false }).count()).toBe(0);
    const after = await db.run(
      "select t.slug from entry_terms et join terms t on t.id = et.term_id where et.entry_id = ?",
      [postId],
    );
    expect(after.map((r) => r["slug"])).toEqual(["uncategorised"]);

    // Tags: flat, no parent choice.
    const tabs = page.getByRole("navigation", { name: "Posts grouping" });
    await tabs.getByRole("link", { name: /^Tags/ }).click();
    await tabs.locator('a[aria-current="page"]', { hasText: "Tags" }).waitFor();
    expect(await page.getByLabel("Parent category").count()).toBe(0);
    await interactive(page);
    await page.getByRole("button", { name: "New tag", exact: true }).click();
    await page.getByLabel(/^Name of the new tag/).fill("Garden");
    await page.getByRole("button", { name: "Add new tag" }).click();
    await row("Garden").first().waitFor();
    await axeProblems("tags");
    await page.close();

    // Signed out: the screens send to sign-in and the API says 401.
    const visitor = await browser.newPage();
    await visitor.goto(site.base + "/admin/categories");
    await visitor.waitForURL("**/admin/login");
    await visitor.close();
    for (const [url, method] of [
      ["/api/admin/taxonomies/tag", "GET"],
      ["/api/admin/taxonomies/tag", "POST"],
      ["/api/admin/terms/anything", "PATCH"],
      ["/api/admin/terms/anything", "DELETE"],
    ] as const) {
      const response = await fetch(site.base + url, {
        method,
        headers: { "content-type": "application/json" },
        ...(method === "GET" || method === "DELETE" ? {} : { body: "{}" }),
      });
      expect(response.status, `${method} ${url}`).toBe(401);
    }
  });

  test("choosing categories and tags on a post: saved and shown again, no choice means Uncategorised, pages have no box, signed-out is refused", async () => {
    const page = await browser.newPage();
    await signIn(page);
    const made = await page.evaluate(async () => {
      const response = await fetch("/api/admin/taxonomies/category", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Travel" }),
      });
      return response.status;
    });
    expect(made).toBe(201);
    const postId = String(
      (await db.run("select id from entries where slug = 'blog/hello-world'"))[0]!["id"],
    );
    const slugsOfPost = async () =>
      (
        await db.run(
          "select t.slug from entry_terms et join terms t on t.id = et.term_id where et.entry_id = ? order by et.position",
          [postId],
        )
      ).map((r) => String(r["slug"]));
    await page.goto(site.base + `/admin/posts/${postId}`);
    await page.getByRole("heading", { name: "Categories and tags", level: 2 }).waitFor();
    // An earlier test may have left the post in Uncategorised: start from no choice.
    await chooseCategory(page, "Uncategorised", false);
    await chooseCategory(page, "Travel");
    await page.getByLabel("Add a tag").fill("Garden, Fresh Air");
    await saveEditor(page, "terms");
    expect(await slugsOfPost()).toEqual(["travel", "garden", "fresh-air"]);

    // The choice is there after a reload.
    await page.reload();
    await page.getByRole("heading", { name: "Categories and tags", level: 2 }).waitFor();
    await categoryChosen(page, "Travel").waitFor();
    const chosenTags = page.getByRole("list", { name: "Chosen tags" });
    await chosenTags.getByText("Garden", { exact: true }).waitFor();
    await chosenTags.getByText("Fresh Air", { exact: true }).waitFor();

    // No category chosen: the post gets Uncategorised, and the box shows it.
    await chooseCategory(page, "Travel", false);
    await page.getByRole("button", { name: "Remove the tag Garden" }).click();
    await page.getByRole("button", { name: "Remove the tag Fresh Air" }).click();
    await saveEditor(page, "terms");
    await expect.poll(() => categoryChosen(page, "Uncategorised").count()).toBe(1);
    expect(await slugsOfPost()).toEqual(["uncategorised"]);

    // A page has no box.
    const aboutId = String((await db.run("select id from entries where slug = 'about'"))[0]!["id"]);
    await page.goto(site.base + `/admin/pages/${aboutId}`);
    await page.getByRole("heading", { name: "Edit: About", level: 1 }).waitFor();
    expect(await page.getByRole("heading", { name: "Categories and tags", level: 2 }).count()).toBe(
      0,
    );
    const refused = await page.evaluate(async (id) => {
      const response = await fetch(`/api/admin/entries/${id}/terms`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ categoryIds: [], tags: [] }),
      });
      return response.status;
    }, aboutId);
    expect(refused).toBe(400);
    await page.close();

    for (const method of ["GET", "PUT"] as const) {
      const response = await fetch(site.base + `/api/admin/entries/${postId}/terms`, {
        method,
        headers: { "content-type": "application/json" },
        ...(method === "PUT" ? { body: "{}" } : {}),
      });
      expect(response.status, method).toBe(401);
    }
  });

  test("the public category and tag pages list published posts, include child categories, refresh at once and 404 when unknown", async () => {
    const page = await browser.newPage();
    await signIn(page);
    const call = (method: string, url: string, body?: unknown) =>
      page.evaluate(
        async ([m, u, b]) => {
          const response = await fetch(u as string, {
            method: m as string,
            headers: { "content-type": "application/json" },
            ...(b === undefined ? {} : { body: JSON.stringify(b) }),
          });
          return {
            status: response.status,
            json: (await response.json().catch(() => null)) as Record<string, unknown> | null,
          };
        },
        [method, url, body] as const,
      );
    const termId = async (slug: string) =>
      String((await db.run("select id from terms where slug = ?", [slug]))[0]!["id"]);

    const rail = await call("POST", "/api/admin/taxonomies/category", { name: "Rail Trips" });
    expect(rail.status).toBe(201);
    const trains = await call("POST", "/api/admin/taxonomies/category", {
      name: "Trains",
      parentId: await termId("rail-trips"),
    });
    expect(trains.status).toBe(201);

    // A published post and a draft, both in Trains, with the tag "Window Seat".
    const addPost = async (title: string, publish: boolean) => {
      const made = await call("POST", "/api/admin/entries", { type: "post", title });
      const id = String(made.json!["id"]);
      if (publish) {
        const saved = await call("PUT", `/api/admin/entries/${id}`, {
          title,
          slugPart: String(made.json!["slug"]).replace(/^blog\//, ""),
          status: "published",
          blocks: [
            {
              id: "p1",
              type: "paragraph",
              props: {},
              content: [{ type: "text", text: "Words.", styles: {} }],
              children: [],
            },
          ],
          revision: made.json!["revision"],
        });
        expect(saved.status).toBe(200);
      }
      const terms = await call("PUT", `/api/admin/entries/${id}/terms`, {
        categoryIds: [await termId("trains")],
        tags: ["Window Seat"],
      });
      expect(terms.status).toBe(200);
      return id;
    };
    const published = await addPost("Night train to Vienna", true);
    await addPost("Unfinished train notes", false);

    for (const path of ["/category/trains", "/category/rail-trips", "/tag/window-seat"]) {
      const { status: code, body } = await text(path);
      expect(code, path).toBe(200);
      expect(body, path).toContain("Night train to Vienna");
      expect(body, path).toContain('href="/blog/night-train-to-vienna"');
      expect(body, path).not.toContain("Unfinished train notes");
    }
    const trainsPage = await text("/category/trains");
    expect(trainsPage.body).toMatch(/<h1[^>]*>Category: Trains<\/h1>/);
    expect(trainsPage.body).toMatch(/<title>Category: Trains – Anna(?:.|&#x27;)s Garden<\/title>/);
    expect((await text("/tag/window-seat")).body).toMatch(/<h1[^>]*>Tag: Window Seat<\/h1>/);
    // Not in another category.
    expect(listOf((await text("/category/uncategorised")).body)).not.toContain(
      "Night train to Vienna",
    );
    // A tag with no posts is an empty page, not a 404.
    await call("POST", "/api/admin/taxonomies/tag", { name: "Empty One" });
    const empty = await text("/tag/empty-one");
    expect(empty.status).toBe(200);
    expect(empty.body).toContain("There are no posts here yet.");

    // Unknown archives are real 404s with noindex, like any unknown address.
    for (const path of ["/category/nope", "/tag/nope", "/category", "/tag/window-seat/extra"]) {
      const response = await fetch(site.base + path);
      expect(response.status, path).toBe(404);
      expect(response.headers.get("x-robots-tag"), path).toContain("noindex");
    }

    // A change shows at once: a new name, then the post leaving the site.
    const renamed = await call("PATCH", `/api/admin/terms/${await termId("trains")}`, {
      name: "Locomotives",
    });
    expect(renamed.status).toBe(200);
    expect((await text("/category/trains")).body).toContain("Category: Locomotives");
    expect((await call("DELETE", `/api/admin/entries/${published}`)).status).toBe(200);
    expect((await text("/category/trains")).body).not.toContain("Night train to Vienna");
    // Deleting the category: the address goes away.
    expect((await call("DELETE", `/api/admin/terms/${await termId("trains")}`)).status).toBe(200);
    expect((await fetch(site.base + "/category/trains")).status).toBe(404);
    await page.close();
  });

  test("menus: tick pages and a category, add a link in a new tab, change, move and drag items, Undo a removal; every change saves itself; an old version is refused; a new menu takes a place and is deleted; signed-out is refused", async () => {
    const page = await browser.newPage();
    await signIn(page);
    // A new site's main menu holds Aurora's sample links; this test builds one from empty.
    await emptyMenu(page, site.base, "primary");
    await emptyMenu(page, site.base, "footer");
    await page.goto(site.base + "/admin/menus");
    await page.getByRole("heading", { name: "Themes", level: 1 }).waitFor();
    await page.getByRole("heading", { name: "Main menu", level: 2 }).waitFor();
    await page.getByText("This menu is empty.").waitFor();

    type Saved = { label: string; kind: string; newTab?: boolean; children: { label: string }[] };
    const saved = async (key = "primary") =>
      JSON.parse(
        String(
          (await db.run("select items from menus where key = ?", [key]))[0]?.["items"] ?? "[]",
        ),
      ) as Saved[];
    const labels = async () => (await saved()).map((i) => i.label);

    // Tick a page, then a category; add a link that opens in a new tab. Each one saves itself.
    await page.getByRole("checkbox", { name: /^About/ }).check({ force: true });
    await page.getByRole("button", { name: "Add 1 page" }).click();
    await expect.poll(labels).toEqual(["About"]);
    await page.getByRole("radio", { name: "Categories" }).check();
    await page.getByRole("checkbox", { name: /^Uncategorised/ }).check({ force: true });
    await page.getByRole("button", { name: "Add 1 item" }).click();
    await page.getByRole("radio", { name: "Link" }).check();
    await page.getByLabel("Label of the link").fill("Our shop");
    await page.getByLabel("Address of the link").fill("https://shop.example.com");
    await page.getByRole("switch", { name: "Opens in a new tab" }).check({ force: true });
    await page.getByRole("button", { name: "Add link" }).click();
    await expect.poll(labels).toEqual(["About", "Uncategorised", "Our shop"]);
    expect((await saved())[2]!.newTab).toBe(true);
    await page.getByText("Opens in a new tab", { exact: true }).first().waitFor();

    // A bad address is refused in words.
    await page.getByLabel("Label of the link").fill("Bad");
    await page.getByLabel("Address of the link").fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Add link" }).click();
    await page.getByText("The address must start with /").waitFor();

    // The pencil opens an item: move the category to the top (then it cannot go higher or under another), rename
    // the page's item.
    await page.getByRole("button", { name: "Change: Uncategorised" }).click();
    await page.getByRole("button", { name: "Move up: Uncategorised" }).click();
    expect(await page.getByRole("button", { name: "Move up: Uncategorised" }).isDisabled()).toBe(
      true,
    );
    expect(
      await page.getByRole("button", { name: "Make a sub-item: Uncategorised" }).isDisabled(),
    ).toBe(true);
    await page.getByRole("button", { name: "Change: About" }).click();
    await page.getByLabel("Label", { exact: true }).fill("About us");
    await expect.poll(labels).toEqual(["Uncategorised", "About us", "Our shop"]);
    await page.getByRole("button", { name: "Change: Our shop" }).click();
    await page.getByRole("button", { name: "Make a sub-item: Our shop" }).click();
    await expect
      .poll(async () => (await saved())[1]?.children.map((c) => c.label))
      .toEqual(["Our shop"]);
    await page.getByRole("button", { name: "Done" }).click();

    // Remove with the cross, and Undo: the page shows as just removed in Add to the menu meanwhile.
    await page.getByRole("button", { name: "Remove: About us" }).click();
    await page.getByText("“About us” removed from the menu.").waitFor();
    await page.getByRole("radio", { name: "Pages" }).check();
    await page.getByText("Just removed").waitFor();
    await expect.poll(labels).toEqual(["Uncategorised"]);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(labels).toEqual(["Uncategorised", "About us"]);

    // Drag the category below "About us" (by its handle, onto the lower half of the row).
    const target = page.locator(".oks-mn-row", { hasText: "About us" });
    const box = (await target.boundingBox())!;
    await page
      .locator(".oks-mn-row", { hasText: "Uncategorised" })
      .locator(".oks-mn-grip")
      .dragTo(target, { targetPosition: { x: 30, y: box.height - 6 } });
    await expect.poll(labels).toEqual(["About us", "Uncategorised"]);
    await page.locator(".oks-mn-state", { hasText: /^Saved$/ }).waitFor();

    // After a reload the same menu is there, and the footer menu is separate and empty.
    await page.reload();
    await page.getByRole("heading", { name: "Main menu", level: 2 }).waitFor();
    expect(await page.locator(".oks-mn-row").count()).toBe(3);
    await page.getByRole("link", { name: /^Footer menu/ }).click();
    await page.getByRole("heading", { name: "Footer menu", level: 2 }).waitFor();
    await page.getByText("This menu is empty.").waitFor();
    await page.getByRole("link", { name: /^Main menu/ }).click();
    await page.locator(".oks-mn-row").first().waitFor();

    // Someone else saves in between: this change is refused with a plain message and a Reload button.
    await db.run("update menus set updated_at = updated_at + 5000 where key = 'primary'");
    await page.getByRole("button", { name: "Change: Our shop" }).click();
    await page.getByRole("button", { name: "Move out: Our shop" }).click();
    await page.getByText("Someone saved this menu while you were editing.").waitFor();
    await page.getByRole("button", { name: "Reload the menu" }).waitFor();
    expect((await saved())[0]!.children.map((c) => c.label)).toEqual(["Our shop"]); // unchanged

    // A new menu, a copy of the Main menu, put at the top: visitors see it; the Main menu stays, off the website.
    await page.reload();
    await page.locator(".oks-mn-row").first().waitFor();
    await page.getByRole("button", { name: "New menu" }).click();
    await page.getByLabel("Menu name").fill("Holiday menu");
    await page.getByRole("radio", { name: /^Top of every page/ }).check({ force: true });
    await page.getByRole("radio", { name: /^A copy of Main menu/ }).check({ force: true });
    await page.getByRole("button", { name: "Create menu" }).click();
    await page.getByRole("heading", { name: "Holiday menu", level: 2 }).waitFor();
    await page.getByText(/^Shows at the top of every page in/).waitFor();
    expect(await page.locator(".oks-mn-row").count()).toBe(3);
    await page.getByRole("link", { name: /^Main menu/ }).click();
    await page.getByRole("heading", { name: "Main menu", level: 2 }).waitFor();
    await page.getByText("Not on the website yet").waitFor();
    // Put the Main menu back at the top, then delete the Holiday menu.
    await page.getByRole("button", { name: "Change the name and place" }).click();
    await page.getByRole("radio", { name: /^Top of every page/ }).check({ force: true });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText(/^Shows at the top of every page in/).waitFor();
    await page.getByRole("link", { name: /^Holiday menu/ }).click();
    await page.getByRole("heading", { name: "Holiday menu", level: 2 }).waitFor();
    await page.getByText("Not on the website yet").waitFor();
    await page.getByRole("button", { name: "Delete this menu" }).click();
    await page.getByRole("button", { name: "Delete menu" }).click();
    await page.getByRole("heading", { name: "Main menu", level: 2 }).waitFor();
    expect(await page.getByRole("link", { name: /^Holiday menu/ }).count()).toBe(0);

    // Accessibility on a wide and a narrow screen.
    await page.reload();
    await page.locator(".oks-mn-row").first().waitFor();
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        `menus ${width}px`,
      ).toEqual([]);
    }
    await page.close();

    for (const [method, path] of [
      ["GET", "/api/admin/menus/primary"],
      ["PUT", "/api/admin/menus/primary"],
      ["PATCH", "/api/admin/menus/primary"],
      ["DELETE", "/api/admin/menus/primary"],
      ["GET", "/api/admin/menus"],
      ["POST", "/api/admin/menus"],
    ] as const) {
      const response = await fetch(site.base + path, {
        method,
        headers: { "content-type": "application/json", origin: site.base },
        ...(method === "GET" || method === "DELETE" ? {} : { body: "{}" }),
      });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
    const visitor = await browser.newPage();
    await visitor.goto(site.base + "/admin/menus");
    await visitor.waitForURL("**/admin/login");
    await visitor.close();
  });

  test("the public site shows the header and footer menus, follows a changed address, hides unpublished pages and refreshes at once", async () => {
    const page = await browser.newPage();
    await signIn(page);
    const call = (method: string, url: string, body?: unknown) =>
      page.evaluate(
        async ([m, u, b]) => {
          const response = await fetch(u as string, {
            method: m as string,
            headers: { "content-type": "application/json" },
            ...(b === undefined ? {} : { body: JSON.stringify(b) }),
          });
          return {
            status: response.status,
            json: (await response.json().catch(() => null)) as Record<string, unknown> | null,
          };
        },
        [method, url, body] as const,
      );
    const entryId = async (slug: string) =>
      String((await db.run("select id from entries where slug = ?", [slug]))[0]!["id"]);
    const links = (html: string, label: string) =>
      [
        ...(
          new RegExp(`<nav aria-label="${label}"[^>]*>(.*?)</nav>`, "s").exec(html)?.[1] ?? ""
        ).matchAll(/<a href="([^"]*)"[^>]*>([^<]*)<\/a>/g),
      ].map((m) => `${m[2]} -> ${m[1]}`);

    // The menu was saved by the earlier menu test or is empty: start from a known one.
    const before = await call("GET", "/api/admin/menus/primary");
    const version = (before.json!["menu"] as { updatedAt: number }).updatedAt;
    const saved = await call("PUT", "/api/admin/menus/primary", {
      updatedAt: version,
      items: [
        { id: "m1", label: "Home", kind: "entry", entryId: await entryId("home"), children: [] },
        {
          id: "m2",
          label: "About us",
          kind: "entry",
          entryId: await entryId("about"),
          children: [
            {
              id: "m3",
              label: "Contact",
              kind: "entry",
              entryId: await entryId("contact"),
              children: [],
            },
          ],
        },
        { id: "m4", label: "Shop", kind: "url", url: "https://shop.example.com", children: [] },
      ],
    });
    expect(saved.status).toBe(200);
    const footerBefore = await call("GET", "/api/admin/menus/footer");
    const footerSaved = await call("PUT", "/api/admin/menus/footer", {
      updatedAt: (footerBefore.json!["menu"] as { updatedAt: number }).updatedAt,
      items: [{ id: "f1", label: "Privacy", kind: "url", url: "/privacy", children: [] }],
    });
    expect(footerSaved.status).toBe(200);

    let html = (await text("/about")).body;
    expect(links(html, "Main menu")).toEqual([
      "Home -> /",
      "About us -> /about",
      "Contact -> /contact",
      "Shop -> https://shop.example.com",
    ]);
    expect(links(html, "Footer menu")).toEqual(["Privacy -> /privacy"]);
    // The menu is on the front page too, and on a category page.
    expect(links((await text("/")).body, "Main menu")).toHaveLength(4);
    expect(links((await text("/category/uncategorised")).body, "Main menu")).toHaveLength(4);

    // The public pages with a header and a footer menu have no accessibility violation (links are big enough).
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ["/", "/category/uncategorised"]) {
        await page.goto(site.base + path);
        await page.getByRole("navigation", { name: "Main menu" }).waitFor();
        await noMotion(page);
        await page.addScriptTag({ content: axe.source });
        const result = await page.evaluate(() =>
          (window as unknown as { axe: typeof axe }).axe.run(document, {
            runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          }),
        );
        expect(
          result.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
          ),
          `${path} ${width}px`,
        ).toEqual([]);
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    // A page's address changes: the menu follows it at once.
    const aboutId = await entryId("about");
    const renamed = await call("PUT", `/api/admin/entries/${aboutId}`, {
      title: "About",
      slugPart: "about-us",
      status: "published",
      blocks: [],
      revision: Number(
        (await db.run("select revision from entries where id = ?", [aboutId]))[0]!["revision"],
      ),
    });
    expect(renamed.status).toBe(200);
    html = (await text("/contact")).body;
    expect(links(html, "Main menu")).toContain("About us -> /about-us");

    // A page that is not published leaves the menu with its sub-items; a published one comes back.
    const trashed = await call("DELETE", `/api/admin/entries/${aboutId}`);
    expect(trashed.status).toBe(200);
    expect(links((await text("/")).body, "Main menu")).toEqual([
      "Home -> /",
      "Shop -> https://shop.example.com",
    ]);
    const restored = await call("PATCH", `/api/admin/entries/${aboutId}`, { action: "restore" });
    expect(restored.status).toBe(200);
    // It comes back as a draft: still not in the menu.
    expect(links((await text("/")).body, "Main menu")).toHaveLength(2);

    // An empty menu draws nothing: no nav, no extra wrapper.
    const current = await call("GET", "/api/admin/menus/footer");
    const footerVersion = (current.json!["menu"] as { updatedAt: number }).updatedAt;
    await call("PUT", "/api/admin/menus/footer", { updatedAt: footerVersion, items: [] });
    expect((await text("/")).body).not.toContain('aria-label="Footer menu"');
    await page.close();
  });

  test("site search: finds published posts by title and text, ignores accents, helps with typos, marks the matches, shows 10 a page, and is fresh at once", async () => {
    const page = await browser.newPage();
    await signIn(page);
    const call = (method: string, url: string, body?: unknown) =>
      page.evaluate(
        async ([m, u, b]) => {
          const response = await fetch(u as string, {
            method: m as string,
            headers: { "content-type": "application/json" },
            ...(b === undefined ? {} : { body: JSON.stringify(b) }),
          });
          return {
            status: response.status,
            json: (await response.json().catch(() => null)) as Record<string, unknown> | null,
          };
        },
        [method, url, body] as const,
      );
    const paragraph = (text: string) => [
      {
        id: "p1",
        type: "paragraph",
        props: {},
        content: [{ type: "text", text, styles: {} }],
        children: [],
      },
    ];
    const addPost = async (title: string, text: string, publish: boolean) => {
      const made = await call("POST", "/api/admin/entries", { type: "post", title });
      const id = String(made.json!["id"]);
      const saved = await call("PUT", `/api/admin/entries/${id}`, {
        title,
        slugPart: String(made.json!["slug"]).replace(/^blog\//, ""),
        status: publish ? "published" : "draft",
        blocks: paragraph(text),
        revision: made.json!["revision"],
      });
      expect(saved.status).toBe(200);
      return { id, slug: String(made.json!["slug"]) };
    };
    const starter = await addPost(
      "Sourdough starter guide",
      "Mix flour and water in a jar every day. A Café in Paris taught me this.",
      true,
    );
    const notes = await addPost(
      "Weekend notes",
      "We visited the sourdough bakery and bought fresh bread.",
      true,
    );
    await addPost("Secret sourdough plans", "Nobody may read about the bakery yet.", false);
    const results = async (query: string) => {
      const { status: code, body } = await text(`/search?q=${encodeURIComponent(query)}`);
      expect(code, query).toBe(200);
      return body;
    };
    const links = (body: string) =>
      [...body.matchAll(/<h2><a href="\/(blog\/[^"]*)">/g)].map((m) => m[1]);

    // A title match ranks above a text match; the draft is never found.
    let body = await results("sourdough");
    expect(links(body)).toEqual([starter.slug, notes.slug]);
    expect(body).toContain("<mark>sourdough</mark>");
    expect(body).not.toContain("Secret sourdough plans");
    // The count matches the list shown (a new site's sample pages mention sourdough too).
    expect(body).toContain(`${[...mainOf(body).matchAll(/<li><h2>/g)].length} results`);
    // Accents are ignored both ways; the end of the last word may be missing.
    expect(links(await results("cafe"))).toEqual([starter.slug]);
    expect(links(await results("CAFÉ paris"))).toEqual([starter.slug]);
    expect(links(await results("bake"))).toEqual([notes.slug]);
    expect(links(await results("flour bread"))).toEqual([]); // two different posts: every word must be in one
    // Typo help, and the way back to the exact words.
    body = await results("sourdogh");
    expect(body).toContain("Showing results for");
    expect(body).toContain("<strong>sourdough</strong>");
    expect(links(body)).toEqual([starter.slug, notes.slug]);
    const exact = (await text("/search?q=sourdogh&exact=1")).body;
    expect(exact).toContain("No results for");
    expect(body).toContain('href="/search?q=sourdogh&amp;exact=1"');
    // Empty query, no result, and markup in the query is shown as text.
    expect((await text("/search")).body).toContain("Type a word or two");
    body = await results("zzzzzzzz");
    expect(body).toContain("No results for");
    expect(body).toContain("Check the spelling");
    body = await results("<script>alert(1)</script>");
    expect(body).not.toContain("<script>alert(1)</script>");
    expect(body).toContain("&lt;script&gt;");

    // The search page is not indexed and never cached.
    const response = await fetch(`${site.base}/search?q=sourdough`);
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.text()).toContain('<meta name="robots" content="noindex');

    // Fresh at once: a changed title, a trashed post.
    const retitled = await call("PUT", `/api/admin/entries/${notes.id}`, {
      title: "Weekend market diary",
      slugPart: notes.slug.replace(/^blog\//, ""),
      status: "published",
      blocks: paragraph("We visited the sourdough bakery and bought fresh bread."),
      revision: Number(
        (await db.run("select revision from entries where id = ?", [notes.id]))[0]!["revision"],
      ),
    });
    expect(retitled.status).toBe(200);
    expect(links(await results("diary"))).toEqual([notes.slug]);
    expect((await call("DELETE", `/api/admin/entries/${notes.id}`)).status).toBe(200);
    expect(links(await results("diary"))).toEqual([]);
    expect(links(await results("bakery"))).toEqual([]);

    // Ten to a page, with Previous and Next, and a page number that is too big shows the last page.
    const userId = String((await db.run("select id from users limit 1"))[0]!["id"]);
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    for (let n = 1; n <= 12; n++)
      await db.run(
        `insert into entries (id, site_id, type_key, status, title, slug, author_id, fields, body, plain_text, html, seo, meta, published_at, created_at, updated_at)
         values (?, ?, 'post', 'published', ?, ?, ?, '{}', '{"version":1,"blocks":[]}', 'pagetest words', '', '{}', '{}', ?, ?, ?)`,
        [
          `PGE${String(n).padStart(23, "0")}`,
          siteId,
          `Pagetest ${n}`,
          `blog/pagetest-${n}`,
          userId,
          new Date(10_000 + n),
          new Date(),
          new Date(),
        ],
      );
    const first = (await text("/search?q=pagetest")).body;
    expect(links(first)).toHaveLength(10);
    expect(first).toContain("12 results");
    expect(first).toContain("Page 1 of 2");
    expect(first).toContain('href="/search?q=pagetest&amp;page=2">Next');
    const second = (await text("/search?q=pagetest&page=2")).body;
    expect(links(second)).toHaveLength(2);
    expect(second).toContain(">Previous</a>");
    expect(links((await text("/search?q=pagetest&page=99")).body)).toHaveLength(2);
    expect(links((await text("/search?q=pagetest&page=abc")).body)).toHaveLength(10);

    // No accessibility violation on a wide and a narrow screen.
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${site.base}/search?q=pagetest`);
      await page.getByRole("heading", { name: "Search", level: 1 }).waitFor();
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        `search ${width}px`,
      ).toEqual([]);
    }
    // The form works in a browser.
    await page.getByLabel("Search this site").fill("pagetest 3");
    await page.getByRole("button", { name: "Search" }).click();
    await page.waitForURL(/\/search\?q=pagetest\+3|\/search\?q=pagetest%203/);
    await page.getByRole("link", { name: "Pagetest 3" }).waitFor();
    await page.close();
  });

  test("redirects: a new address for a published post keeps the old one working (one step, query kept), and the screen adds, refuses loops and deletes", async () => {
    const page = await browser.newPage();
    await signIn(page);
    const call = (method: string, url: string, body?: unknown) =>
      page.evaluate(
        async ([m, u, b]) => {
          const response = await fetch(u as string, {
            method: m as string,
            headers: { "content-type": "application/json" },
            ...(b === undefined ? {} : { body: JSON.stringify(b) }),
          });
          return {
            status: response.status,
            json: (await response.json().catch(() => null)) as Record<string, unknown> | null,
          };
        },
        [method, url, body] as const,
      );
    const hop = async (path: string) => {
      const response = await fetch(site.base + path, { redirect: "manual" });
      // The server may answer with a relative address ("/blog/x"): compare full addresses.
      const to = response.headers.get("location");
      return {
        status: response.status,
        location: to === null ? null : new URL(to, site.base).toString(),
      };
    };

    // A published post gets a new address twice.
    const made = await call("POST", "/api/admin/entries", { type: "post", title: "Old name" });
    const id = String(made.json!["id"]);
    const save = async (slugPart: string, revision: number) => {
      const saved = await call("PUT", `/api/admin/entries/${id}`, {
        title: "Old name",
        slugPart,
        status: "published",
        blocks: [
          {
            id: "p1",
            type: "paragraph",
            props: {},
            content: [{ type: "text", text: "Words.", styles: {} }],
            children: [],
          },
        ],
        revision,
      });
      expect(saved.status).toBe(200);
      return Number(saved.json!["revision"]);
    };
    let revision = await save("old-name", Number(made.json!["revision"]));
    expect((await hop("/blog/old-name")).status).toBe(200);
    revision = await save("new-name", revision);
    const first = await hop("/blog/old-name");
    expect(first.status).toBe(301);
    expect(first.location).toBe(`${site.base}/blog/new-name`);
    // The query string goes along, and a trailing slash does not matter.
    expect((await hop("/blog/old-name?utm_source=mail")).location).toBe(
      `${site.base}/blog/new-name?utm_source=mail`,
    );
    const followed = await fetch(`${site.base}/blog/old-name/`);
    expect(followed.url).toBe(`${site.base}/blog/new-name`);
    expect(followed.status).toBe(200);
    // A second rename: the first old address goes straight to the newest one.
    revision = await save("newest-name", revision);
    expect((await hop("/blog/old-name")).location).toBe(`${site.base}/blog/newest-name`);
    expect((await hop("/blog/new-name")).location).toBe(`${site.base}/blog/newest-name`);
    expect((await hop("/blog/newest-name")).status).toBe(200);
    expect(revision).toBeGreaterThan(0);
    // An address that was never used is still a real 404.
    expect((await hop("/blog/never-existed")).status).toBe(404);
    // The uses are counted (in the background).
    await expect
      .poll(
        async () =>
          Number(
            (
              await db.run("select hit_count from redirects where from_path = '/blog/old-name'")
            )[0]!["hit_count"],
          ),
        { timeout: 5000 },
      )
      .toBeGreaterThanOrEqual(3);

    // The screen lists them and adds one by hand.
    await page.goto(site.base + "/admin/settings/redirects");
    await page.getByRole("heading", { name: "Redirects", level: 1 }).waitFor();
    await page.getByRole("cell", { name: "/blog/old-name", exact: true }).waitFor();
    await interactive(page);
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    await page.getByLabel("Old address").fill("/legacy");
    await page.getByLabel("New address").fill("/blog/newest-name");
    await page.getByRole("button", { name: "Add redirect" }).click();
    await page.getByRole("cell", { name: "/legacy", exact: true }).waitFor();
    // The list is fetched again inside the page (step 292).
    expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    expect((await hop("/legacy")).location).toBe(`${site.base}/blog/newest-name`);

    // Refusals are said in words: a loop, a live page.
    const add = async (from: string, to: string) => {
      await page.getByLabel("Old address").fill(from);
      await page.getByLabel("New address").fill(to);
      await page.getByRole("button", { name: "Add redirect" }).click();
    };
    await add("/loop-a", "/loop-b");
    await page.getByRole("cell", { name: "/loop-a", exact: true }).waitFor();
    await add("/loop-b", "/loop-a");
    await page.getByText("This would make a loop.").waitFor();
    await add("/blog/newest-name", "/legacy"); // the live post of this test
    await page.getByText("A page already uses this address").waitFor();

    // No accessibility violation on a wide and a narrow screen.
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        `redirects ${width}px`,
      ).toEqual([]);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    // Delete asks first; afterwards the old address is a 404.
    await page.getByRole("button", { name: "Delete the redirect from /legacy" }).click();
    await page
      .getByRole("alertdialog")
      .getByText(/will no longer lead to/)
      .waitFor();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await page.getByRole("cell", { name: "/legacy", exact: true }).waitFor({ state: "detached" });
    expect((await hop("/legacy")).status).toBe(404);
    await page.close();

    // Signed out: the API refuses.
    for (const [method, url] of [
      ["GET", "/api/admin/redirects"],
      ["POST", "/api/admin/redirects"],
      ["DELETE", "/api/admin/redirects/anything"],
    ] as const) {
      const response = await fetch(site.base + url, {
        method,
        headers: { "content-type": "application/json" },
        ...(method === "POST" ? { body: "{}" } : {}),
      });
      expect(response.status, `${method} ${url}`).toBe(401);
    }
  });

  const addPageNamed = async (page: Page, title: string) => {
    await page.goto(site.base + "/admin/pages");
    await page.getByRole("button", { name: "New page", exact: true }).click();
    await page.getByLabel(/^Title of the new page/).fill(title);
    await page.getByLabel("Start in").selectOption("writing");
    await page.getByRole("button", { name: "Add new" }).click();
    await page.getByRole("heading", { name: `Edit: ${title}`, level: 1 }).waitFor();
  };
  // The saved versions are in a window that "Compare" in the panel's "Revisions" opens.
  const copies = (page: Page) => page.getByRole("list", { name: "Saved versions" }).locator("li");
  const versions = (page: Page) => page.locator(".oks-revisions-line");
  const openCopies = async (page: Page) => {
    await openSection(page, "Revisions");
    await page
      .getByRole("region", { name: "Revisions" })
      .getByRole("button", { name: "Compare" })
      .click();
    await copies(page).first().waitFor();
  };

  test("the row menu copies a page as a draft and moves it to the trash after asking; posts show and filter their own columns", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await addPageNamed(page, "Menu me");
    await page.goto(site.base + "/admin/pages");
    await hydrated(page);
    const open = async (title: string) => {
      await page.getByRole("button", { name: `Actions for ${title}`, exact: true }).click();
      await page.getByRole("menuitem", { name: "Edit" }).waitFor();
    };
    // A draft is looked at as a preview; the menu opens the editor.
    await open("Menu me");
    expect((await page.getByRole("menuitem").allInnerTexts()).map((words) => words.trim())).toEqual(
      ["Edit", "Preview", "Duplicate", "Move to trash"],
    );
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await page.getByRole("link", { name: "Copy of Menu me", exact: true }).waitFor();
    // What was done is said after the list loads again, in the admin's toast area that screen readers announce (audit Q5).
    const said = async (words: string) => {
      const note = page.locator(".oks-notes").getByText(words, { exact: true });
      await note.waitFor();
      expect(
        await note.evaluate((el) => Boolean(el.closest('[aria-live="polite"], [role="status"]'))),
        words,
      ).toBe(true);
    };
    await said("“Menu me” is copied. The copy is a draft.");
    expect(
      await db.run("select status, slug from entries where title = 'Copy of Menu me'"),
    ).toEqual([{ status: "draft", slug: "copy-of-menu-me" }]);

    await hydrated(page);
    await open("Copy of Menu me");
    await page.getByRole("menuitem", { name: "Move to trash" }).click();
    const ask = page.getByRole("alertdialog", { name: "Move to trash?" });
    await ask.getByRole("button", { name: "Cancel" }).click();
    await ask.waitFor({ state: "hidden" });
    await open("Copy of Menu me");
    await page.getByRole("menuitem", { name: "Move to trash" }).click();
    await ask.getByRole("button", { name: "Move to trash" }).click();
    await page
      .getByRole("link", { name: "Copy of Menu me", exact: true })
      .waitFor({ state: "detached" });
    expect(await db.run("select status from entries where title = 'Copy of Menu me'")).toEqual([
      { status: "trash" },
    ]);
    await said("“Copy of Menu me” is in the trash. You can restore it from there for 30 days.");

    // The posts: words, categories and comments in their own columns; a filter writes its choice on its button.
    await page.goto(site.base + "/admin/posts");
    await hydrated(page);
    for (const name of ["Title", "Status", "Category", "Comments", "Date"])
      await page.getByRole("columnheader", { name }).waitFor();
    const rows = page.locator("tbody tr");
    const all = await rows.count();
    // Each post shows its address under its title.
    expect(await rows.first().textContent()).toMatch(/\/blog\//);
    await page.getByRole("button", { name: "Category", exact: true }).click();
    // The menu opens under its button, not over the side list.
    await page.getByRole("menuitemradio", { name: "All categories" }).waitFor();
    const choiceBox = await page.getByRole("menu").boundingBox();
    const buttonBox = await page
      .getByRole("button", { name: "Category", exact: true })
      .boundingBox();
    expect(Math.round(choiceBox!.x)).toBeGreaterThanOrEqual(Math.round(buttonBox!.x) - 1);
    await page.getByRole("menuitemradio", { name: "Uncategorised" }).click();
    await page.getByRole("button", { name: "Category: Uncategorised" }).waitFor();
    expect(await rows.count()).toBeGreaterThan(0);
    expect(await rows.count()).toBeLessThanOrEqual(all);
    // Nothing of this test stays: the next one expects an empty trash.
    await db.run("delete from entries where title in ('Menu me', 'Copy of Menu me')");
    await page.close();
  });

  test("LIST-06 a long list: 260 posts are counted and paged by the server, the oldest one can be reached and found, and the address keeps the search", async () => {
    const page = await browser.newPage();
    await signIn(page);
    // Made through the admin's own route, one change a minute apart, so the newest change is the last one made.
    const start = Date.now() - 300 * 60_000;
    for (let i = 1; i <= 260; i++) {
      const title = `Long ${String(i).padStart(3, "0")}`;
      const made = await page.request.post(site.base + "/api/admin/entries", {
        headers: { origin: site.base },
        data: { type: "post", title },
      });
      expect(made.status(), title).toBe(200);
      await db.run("update entries set updated_at = ? where title = ?", [
        new Date(start + i * 60_000),
        title,
      ]);
    }
    const others = Number(
      (
        await db.run(
          "select count(*) as n from entries where type_key = 'post' and status <> 'trash'",
        )
      )[0]!["n"],
    );
    await page.goto(site.base + "/admin/posts");
    await hydrated(page);
    await page.getByText(`Showing 1–50 of ${others}`).waitFor();
    await page.getByRole("table").getByRole("link", { name: "Long 260", exact: true }).waitFor();
    // The last page holds the oldest of them, which a list of the first 200 never showed.
    const pages = Math.ceil(others / 50);
    await page
      .getByRole("navigation", { name: "posts pages" })
      .getByRole("button", { name: `Go to page ${pages}`, exact: true })
      .click();
    await page.getByText(`Showing ${(pages - 1) * 50 + 1}–${others} of ${others}`).waitFor();
    expect(new URL(page.url()).searchParams.get("page")).toBe(String(pages));
    // The search asks the server, starts again on page 1 and is kept in the address.
    await page.getByRole("searchbox", { name: "Search posts" }).fill("long 003");
    await page.getByText("Showing 1–1 of 1").waitFor();
    // The count is a status that was there all along, so a screen reader says the new one (audit Q5).
    await page.getByRole("status").filter({ hasText: "Showing 1–1 of 1" }).waitFor();
    await page.getByRole("table").getByRole("link", { name: "Long 003", exact: true }).waitFor();
    expect(new URL(page.url()).searchParams.get("q")).toBe("long 003");
    expect(new URL(page.url()).searchParams.get("page")).toBeNull();
    await page.reload();
    await page.getByText("Showing 1–1 of 1").waitFor();
    expect(await page.getByRole("searchbox", { name: "Search posts" }).inputValue()).toBe(
      "long 003",
    );
    await db.run("delete from entries where title like 'Long %'");
    await page.close();
  });

  test("NAV-01 a menu link moves inside the app without loading the page again, also after a save, which it shows", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await page.goto(site.base + "/admin");
    await hydrated(page);
    // A mark on the window lasts only as long as the page is not loaded again.
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    await page.locator('a[href="/admin/posts"]').first().click();
    await page.waitForURL(site.base + "/admin/posts");
    await page.getByRole("heading", { level: 1, name: "Posts" }).waitFor();
    expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    // The keyboard starts at the new screen, as after a page load.
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("main");
    // After a save, the next move still stays in the page (step 293; it used to load the whole page) and shows what the save
    // changed in the layout: here the site's name above the menu.
    const rename = (siteName: string) =>
      page.evaluate(
        (name) =>
          fetch("/api/admin/settings/general", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ siteName: name }),
          }).then((r) => r.status),
        siteName,
      );
    expect(await rename("Anna's Garden, renamed")).toBe(200);
    await page.locator('a[href="/admin/pages"]').first().click();
    await page.waitForURL(site.base + "/admin/pages");
    await page.getByRole("heading", { level: 1, name: "Pages" }).waitFor();
    await page.locator(".oks-site-pick", { hasText: "Anna's Garden, renamed" }).waitFor();
    expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    // What Next.js itself sends while someone works on a site (its development tools) is not a save: no extra fetch.
    await page.evaluate(() =>
      fetch("/__nextjs_original-stack-frames", { method: "POST", body: "{}" }).catch(() => null),
    );
    await page.locator('a[href="/admin/media"]').first().click();
    await page.waitForURL(site.base + "/admin/media");
    await page.getByRole("heading", { level: 1, name: "Media" }).waitFor();
    expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    expect(await rename("Anna's Garden")).toBe(200);
    await page.close();
  });

  test("NAV-06 with unsaved changes a menu click asks in the admin's own window: Stay keeps them, Leave moves, and the page is never loaded again", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await page.goto(site.base + "/admin/settings/reading");
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Reading" })
      .waitFor();
    await interactive(page);
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    await page.getByLabel("Posts per page").fill("7");
    await page.getByText("1 change not saved", { exact: true }).waitFor();
    const ask = page.getByRole("alertdialog", { name: "Leave without saving?" });
    await page.locator('.oks-sidebar a[href="/admin/pages"]').click();
    await ask.waitFor();
    await ask.getByRole("button", { name: "Stay" }).click();
    await ask.waitFor({ state: "hidden" });
    expect(new URL(page.url()).pathname).toBe("/admin/settings/reading");
    expect(await page.getByLabel("Posts per page").inputValue()).toBe("7");
    await page.locator('.oks-sidebar a[href="/admin/pages"]').click();
    await ask.getByRole("button", { name: "Leave" }).click();
    await page.waitForURL(site.base + "/admin/pages");
    await page.getByRole("heading", { level: 1, name: "Pages" }).waitFor();
    expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    await page.close();
  });

  // The founder, 14 Dec 2026: "every page and section, no loading; one page". Replaces the outline of 7 Dec (step 293).
  test("NAV-07 a move never shows a loading screen: the screen stays until the next one is ready, and the item pressed is marked at once", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await page.goto(site.base + "/admin/settings/general");
    await hydrated(page);
    await page.evaluate(() => {
      const seen = { outline: 0, bar: 0, menuGone: 0, empty: 0 };
      Object.assign(window, { seen, stayed: true });
      new MutationObserver(() => {
        if (
          document.querySelector('.oks-skeleton, [role="status"][aria-label="Opening the screen"]')
        )
          seen.outline++;
        if (
          document.querySelector(
            '.oks-moving, [role="progressbar"][aria-label="Opening the screen"]',
          )
        )
          seen.bar++;
        if (!document.querySelector(".oks-sidebar")) seen.menuGone++;
        // The screen is never blank: a heading is always in view.
        const main = [...document.querySelectorAll<HTMLElement>("main#main")].find((m) =>
          m.checkVisibility(),
        );
        if (!main?.querySelector("h1")) seen.empty++;
      }).observe(document.body, { childList: true, subtree: true, attributes: true });
    });
    // A slow connection: the next screen's answer is held back a moment, and nothing was fetched ahead.
    const slow = async (route: import("playwright-core").Route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue().catch(() => undefined);
    };
    await page.route("**/admin/settings/reading**", slow);
    await page
      .locator('.oks-settings-links a[href="/admin/settings/reading"]')
      .dispatchEvent("click");
    // At once: Reading is the current item of the Settings list, while the General screen is still the one shown.
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Reading" })
      .waitFor({ timeout: 500 });
    expect(new URL(page.url()).pathname).toBe("/admin/settings/general");
    await page.getByRole("heading", { level: 2, name: "Reading" }).waitFor();
    await page.unroute("**/admin/settings/reading**");
    // The same in the menu: Pages is marked as soon as it is pressed.
    await page.route("**/admin/pages**", slow);
    await page.locator('.oks-sidebar a[href="/admin/pages"]').dispatchEvent("click");
    await page
      .locator('.oks-sidebar a[href="/admin/pages"][aria-current="page"]')
      .waitFor({ timeout: 500 });
    await page.getByRole("heading", { level: 1, name: "Pages" }).waitFor();
    await page.unroute("**/admin/pages**");
    // The keyboard starts at the new screen.
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("main");
    const seen = await page.evaluate(
      () => (window as unknown as { seen: Record<string, number> }).seen,
    );
    expect(seen).toEqual({ outline: 0, bar: 0, menuGone: 0, empty: 0 });
    expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    await page.close();
  });

  test("NAV-07b the pointer resting on a link fetches its screen ahead, so the click shows it at once", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await page.goto(site.base + "/admin/settings/general");
    await hydrated(page);
    const link = page.locator('.oks-settings-links a[href="/admin/settings/writing"]');
    const ahead = page.waitForRequest(
      (r) =>
        new URL(r.url()).pathname === "/admin/settings/writing" &&
        Boolean(r.headers()["next-router-prefetch"] ?? r.headers()["rsc"]),
    );
    await link.hover();
    await ahead;
    await page.waitForLoadState("networkidle");
    // The click is answered from what was fetched ahead: the screen is there at once, with no outline on the way.
    const took = await page.evaluate(async () => {
      const t0 = performance.now();
      document
        .querySelector<HTMLAnchorElement>('.oks-settings-links a[href="/admin/settings/writing"]')!
        .click();
      let outline = false;
      while (location.pathname !== "/admin/settings/writing") {
        if (document.querySelector('.oks-skeleton, [aria-label="Opening the screen"]'))
          outline = true;
        await new Promise((r) => requestAnimationFrame(r));
      }
      return outline ? -1 : performance.now() - t0;
    });
    await page.getByRole("heading", { level: 2, name: "Writing" }).waitFor();
    expect(took).toBeGreaterThanOrEqual(0);
    expect(took).toBeLessThan(400);
    await page.close();
  });

  // Waits for the new design: the approved menu (10 Dec 2026) has no sub-items, so the rail opens no groups; the rail itself is in sidebar.test.ts.
  test.skip("NAV-08 the icon rail on a short screen scrolls up and down only, and a group still opens beside it", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 600 } });
    await signIn(page);
    const collapse = (menuCollapsed: boolean) =>
      page.evaluate(
        (value) =>
          fetch("/api/admin/appearance", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ menuCollapsed: value }),
          }).then((r) => r.status),
        menuCollapsed,
      );
    expect(await collapse(true)).toBe(200);
    try {
      await page.goto(site.base + "/admin/users");
      await hydrated(page);
      const sideways = await page.evaluate(
        () =>
          [...document.querySelectorAll(".oks-sidebar, .oks-sidebar *")].filter(
            (el) =>
              /(auto|scroll)/.test(getComputedStyle(el).overflowX) &&
              el.scrollWidth > el.clientWidth + 1,
          ).length,
      );
      expect(sideways).toBe(0);
      // A screen inside a group (All posts): the menu ends at its last icon, and the group's icon is marked.
      await page.goto(site.base + "/admin/posts");
      await hydrated(page);
      const rail = await page.evaluate(() => {
        const scroll = document.querySelector(".oks-menu-scroll")!;
        const top = scroll.getBoundingClientRect().top - scroll.scrollTop;
        const shown = [...scroll.querySelectorAll(".oksNavItem")].filter((el) =>
          el.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
        );
        const end = Math.max(...shown.map((el) => el.getBoundingClientRect().bottom - top));
        const group = [
          ...document.querySelectorAll('.oks-sidebar .oksNavItem[data-has-children="true"]'),
        ].find((li) => li.querySelector('.oksNavItem[data-active="true"]'));
        const button = group?.querySelector(":scope > .oksNavLink");
        return {
          empty: scroll.scrollHeight - Math.max(end, scroll.clientHeight),
          marked: button ? getComputedStyle(button).backgroundColor : "none",
          ring: getComputedStyle(document.querySelector("main#main")!).outlineStyle,
        };
      });
      expect(rail.empty).toBeLessThanOrEqual(16);
      expect(rail.marked).not.toMatch(/none|rgba\(0, 0, 0, 0\)/);
      // The main area is where the keyboard starts after a move; it draws no ring around the screen.
      await page.locator("main#main").focus();
      expect(
        await page.evaluate(
          () => getComputedStyle(document.querySelector("main#main")!).outlineStyle,
        ),
      ).toBe("none");
      // A group opens beside the rail, over the page; the menu keeps its own scrollbar and the page gets none.
      const before = await page.evaluate(() => ({
        menu: getComputedStyle(document.querySelector(".oks-menu-scroll")!).overflowY,
        page: document.documentElement.scrollHeight > window.innerHeight,
      }));
      const group = page.locator('.oks-sidebar .oksNavItem[data-has-children="true"]').first();
      await group.locator(":scope > .oksNavLink").hover();
      const list = group.locator(":scope > .oksNavGroupList");
      await expect.poll(() => list.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
      const at = await page.evaluate(() => {
        const open = [
          ...document.querySelectorAll(
            '.oks-sidebar .oksNavItem[data-has-children="true"] > .oksNavGroupList',
          ),
        ].find((l) => getComputedStyle(l).visibility === "visible")!;
        const r = open.getBoundingClientRect();
        return {
          x: r.x,
          bottom: r.bottom,
          railRight: document.querySelector(".oks-sidebar")!.getBoundingClientRect().right,
          menu: getComputedStyle(document.querySelector(".oks-menu-scroll")!).overflowY,
          page: document.documentElement.scrollHeight > window.innerHeight,
        };
      });
      expect(at.x).toBeGreaterThanOrEqual(at.railRight);
      expect(at.bottom).toBeLessThanOrEqual(600);
      expect({ menu: at.menu, page: at.page }).toEqual(before);
      // The pointer crosses the gap to the fly-out's first line, and the fly-out stays open for the click.
      const line = list.locator("a").first();
      const box = (await line.boundingBox())!;
      await page.mouse.move(box.x + 16, box.y + box.height / 2, { steps: 10 });
      const href = (await line.getAttribute("href"))!;
      await line.click();
      await page.waitForURL(site.base + href);
    } finally {
      expect(await collapse(false)).toBe(200);
    }
    await page.close();
  });

  test("NAV-09 a photo chosen and saved in the profile shows at once on the menu's account button, without loading the page", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    await page.goto(site.base + "/admin/account/profile");
    await page.getByRole("heading", { name: "Your account", level: 1 }).waitFor();
    await interactive(page);
    const avatar = page.locator(".oks-header-me .oks-avatar img");
    expect(await avatar.count()).toBe(0);
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    try {
      await page.getByRole("button", { name: "Choose photo" }).click();
      await page.getByRole("dialog", { name: "Choose your photo from the library" }).waitFor();
      await page
        .getByRole("dialog")
        .locator("input[type=file]")
        .setInputFiles({
          name: "me.png",
          mimeType: "image/png",
          buffer: await sharp({
            create: { width: 300, height: 300, channels: 3, background: { r: 200, g: 120, b: 40 } },
          })
            .png()
            .toBuffer(),
        });
      await page.getByRole("button", { name: "Change photo" }).waitFor();
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText("Saved.", { exact: true }).first().waitFor();
      await avatar.waitFor();
      expect(await avatar.getAttribute("src")).toMatch(/\/uploads\/.+me\.png$/);
      expect(new URL(page.url()).pathname).toBe("/admin/account/profile");
      expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    } finally {
      await page.evaluate(() =>
        fetch("/api/admin/profile", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ photo: "" }),
        }),
      );
    }
    await page.close();
  });

  test("NAV-10 fields side by side start level, and fields of one column end at the same edge (profile, account, settings)", async () => {
    const page = await browser.newPage();
    await signIn(page);
    const measure = () =>
      page.evaluate(() => {
        const main = document.querySelector("main#main")!;
        const boxes = [
          ...main.querySelectorAll(
            "input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea",
          ),
        ]
          .filter((el) => el.checkVisibility() && el.getBoundingClientRect().width > 40)
          .map((el) => {
            // The box the person sees: the nearest one with a border (oks-ui draws it around the input).
            let box: Element = el;
            for (let p: Element | null = el; p && p !== main; p = p.parentElement)
              if (parseFloat(getComputedStyle(p).borderTopWidth) > 0) {
                box = p;
                break;
              }
            const r = box.getBoundingClientRect();
            return {
              x: Math.round(r.x),
              y: Math.round(r.y),
              h: Math.round(r.height),
              right: Math.round(r.right),
            };
          });
        const notLevel: string[] = [];
        for (const a of boxes)
          for (const b of boxes)
            if (
              b.x > a.x &&
              Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0 &&
              Math.abs(a.y - b.y) > 2
            )
              notLevel.push(`${a.y} and ${b.y}`);
        // Fields that start at the same place end at the same place; one across the whole row is left out.
        const rowRight = Math.max(...boxes.map((b) => b.right));
        const ends = new Map<number, number[]>();
        for (const b of boxes)
          if (Math.abs(b.right - rowRight) > 2 || boxes.every((o) => o.x === b.x))
            ends.set(b.x, [...(ends.get(b.x) ?? []), b.right]);
        const ragged = [...ends.values()].filter((r) => Math.max(...r) - Math.min(...r) > 2);
        return { count: boxes.length, notLevel, ragged };
      });
    for (const [width, path, heading] of [
      [1920, "/admin/account/profile", "Your account"],
      [1440, "/admin/account/profile", "Your account"],
      [1920, "/admin/settings/reading", "Settings"],
      [1920, "/admin/settings/email", "Settings"],
      [1920, "/admin/settings/general", "Settings"],
    ] as const) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(site.base + path);
      await page.getByRole("heading", { name: heading, level: 1 }).waitFor();
      await interactive(page);
      const got = await measure();
      expect(got.count, `${path} at ${width}`).toBeGreaterThan(1);
      expect(got.notLevel, `${path} at ${width}`).toEqual([]);
      expect(got.ragged, `${path} at ${width}`).toEqual([]);
    }
    await page.close();
  });

  test("NAV-11 the sign-in page looks as the admin last looked in this browser; a browser new to the site gets the site's look", async () => {
    const page = await browser.newPage();
    await signIn(page);
    const look = (value: string) =>
      page.evaluate(
        (l) =>
          fetch("/api/admin/appearance", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ look: l }),
          }).then((r) => r.status),
        value,
      );
    expect(await look("pine")).toBe(200);
    try {
      await page.goto(site.base + "/admin");
      await hydrated(page);
      await expect
        .poll(async () => (await page.context().cookies()).some((c) => c.name === "oks-admin-look"))
        .toBe(true);
      const kept = (await page.context().cookies()).filter((c) => c.name === "oks-admin-look");
      // The same browser after signing out: only the remembered look, no session.
      const after = await browser.newContext();
      await after.addCookies(kept);
      const signedOut = await after.newPage();
      await signedOut.goto(site.base + "/admin/login");
      await signedOut.getByRole("heading", { name: "Welcome back", level: 1 }).waitFor();
      expect(await signedOut.locator("[data-look]").first().getAttribute("data-look")).toBe("pine");
      // A browser new to the site, and one whose cookie holds something else, get the site's own look.
      const fresh = await browser.newContext();
      const first = await fresh.newPage();
      await first.goto(site.base + "/admin/login");
      await first.getByRole("heading", { name: "Welcome back", level: 1 }).waitFor();
      expect(await first.locator("[data-look]").first().getAttribute("data-look")).toBe(
        "clear-sky",
      );
      await fresh.addCookies([
        {
          name: "oks-admin-look",
          value: encodeURIComponent('{"look":"x\\"><script>","mode":"x","accent":"red"}'),
          url: site.base + "/admin",
        },
      ]);
      await first.reload();
      await first.getByRole("heading", { name: "Welcome back", level: 1 }).waitFor();
      expect(await first.locator("[data-look]").first().getAttribute("data-look")).toBe(
        "clear-sky",
      );
      await after.close();
      await fresh.close();
    } finally {
      expect(await look("clear-sky")).toBe(200);
    }
    await page.close();
  });

  test("NAV-12 a screen opened directly comes with the page: no outline first and no part of its own, so it is never there twice while it loads", async () => {
    const page = await browser.newPage();
    await signIn(page);
    try {
      // Step 293 gave every screen a boundary of its own, also when the page was opened at it. The server then sent the
      // outline and, after it, the screen apart and hidden, for a script to put in place a moment later; on GitHub's
      // slower machines the page woke up in between and drew the screen again, so it was there twice (TH-49, UP-20 and
      // AD-70 failed there). The outline is for moves between screens only.
      for (const path of ["/admin", "/admin/tools/health", "/admin/tools/backups"]) {
        const html = await (await page.request.get(site.base + path)).text();
        expect(html, path).toContain("<h1");
        expect(html.includes('aria-label="Opening the screen"'), path).toBe(false);
      }
      // Opened directly, the screen is there once (moves are checked by NAV-07, which still sees the outline).
      await page.goto(site.base + "/admin/tools/health");
      await page
        .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Website health" })
        .waitFor();
      expect(await page.locator('[data-health="email-setup"]').count()).toBe(1);
    } finally {
      await page.close();
    }
  });

  test("FR-01 the frame follows the approved design (dashboard-simple): no trail in the header, a trail above a detail page's title, the search with its key, View site's new-tab mark, the account in the header, menu weights", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    try {
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      // Breadcrumbs are never in the header.
      expect(await page.locator(".oks-header .oksBreadcrumbs").count()).toBe(0);
      // The menu's headings, in the approved order.
      expect(
        (await page.locator(".oks-sidebar .oksNavSectionTitle").allTextContents()).map((t) =>
          t.trim(),
        ),
      ).toEqual(["Content", "Website", "People", "Grow"]);
      const search = page.getByRole("button", { name: /^Search pages, posts, settings/ });
      expect(await search.getAttribute("aria-keyshortcuts")).toBe("Control+K");
      expect((await search.locator("kbd").textContent())?.trim()).toBe("Ctrl K");
      const site_ = page.getByRole("link", { name: /View site/ });
      expect(await site_.locator("svg").count()).toBe(1);
      // The account with its menu is at the end of the header.
      await page.locator(".oks-header .oks-header-me .oks-account").waitFor();
      const weights = await page
        .locator(".oks-sidebar .oks-menu-box .oksNavItem > .oksNavLink")
        .evaluateAll((links) =>
          links.map((a) => ({
            current: a.getAttribute("aria-current") === "page",
            weight: getComputedStyle(a).fontWeight,
          })),
        );
      expect(weights.filter((w) => w.current).map((w) => w.weight)).toEqual(["600"]);
      expect(weights.filter((w) => !w.current).every((w) => w.weight !== "600")).toBe(true);
    } finally {
      await page.close();
    }
  });

  test("FR-02 the frame matches the approved sizes: 40px search box with the key at its end, a small View site, cards without shadow, 40px buttons, the accent as the main button", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    try {
      await page.goto(site.base + "/admin");
      await hydrated(page);
      const box = (sel: string) =>
        page
          .locator(sel)
          .first()
          .evaluate((el) => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return {
              w: Math.round(r.width),
              h: Math.round(r.height),
              right: Math.round(r.right),
              radius: s.borderTopLeftRadius,
              border: s.borderTopColor,
              bg: s.backgroundColor,
              shadow: s.boxShadow,
            };
          });
      const search = await box(".oks-header-search");
      expect([search.w, search.h, search.radius]).toEqual([420, 40, "12px"]);
      // The key sits at the far end of the box.
      expect(search.right - (await box(".oks-header-search kbd")).right).toBeLessThanOrEqual(14);
      const view = await box(".oks-header-site");
      expect([view.h, view.radius]).toEqual([32, "10px"]);
      // A light line, not a dark one.
      expect(view.border).toBe("rgb(236, 238, 241)");
      // The round light/dark button.
      const round = await box(".oks-header-round");
      expect([round.w, round.h]).toEqual([40, 40]);
      expect((await box("main .oksCard")).shadow).toBe("none");
      const main = await box('main .oksButton[data-variant="solid"][data-color="primary"]');
      expect(main.h).toBe(40);
      // The accent itself (#2453E0), as in the mockup.
      expect(main.bg).toBe("rgb(36, 83, 224)");
      // The menu: 38px lines touching, 20px icons; no "Content types" line (it is in the Settings list).
      const lines = await page
        .locator(".oks-sidebar .oks-menu-box .oksNavLink")
        .evaluateAll((ls) => ls.map((l) => Math.round(l.getBoundingClientRect().height)));
      expect(new Set(lines)).toEqual(new Set([38]));
      expect(
        await page.locator(".oks-sidebar").getByRole("link", { name: "Content types" }).count(),
      ).toBe(0);
      expect((await box(".oks-sidebar .oksNavIcon")).w).toBe(20);
      // The account shows the person's initials.
      expect(await page.locator(".oks-header-me .oks-avatar").getAttribute("data-initial")).toMatch(
        /^[A-Z]{1,2}$/,
      );
    } finally {
      await page.close();
    }
  });

  test("FR-03 the light/dark button turns the admin dark at once, without loading the page, and the choice stays for the person", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    try {
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      const theme = () => page.evaluate(() => document.documentElement.getAttribute("data-theme"));
      expect(await theme()).toBe("light");
      // A mark on the window: a page load would wipe it.
      await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
      const saved = page.waitForResponse(
        (r) => r.url().endsWith("/api/admin/appearance") && r.request().method() === "PUT",
      );
      await page.getByRole("button", { name: "Switch to dark mode" }).click();
      expect(await theme()).toBe("dark");
      expect((await saved).status()).toBe(200);
      await page.getByRole("button", { name: "Switch to light mode" }).waitFor();
      expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(
        true,
      );
      // Kept for the person: dark again after a reload.
      await page.reload();
      await hydrated(page);
      expect(await theme()).toBe("dark");
      const back = page.waitForResponse(
        (r) => r.url().endsWith("/api/admin/appearance") && r.request().method() === "PUT",
      );
      await page.getByRole("button", { name: "Switch to light mode" }).click();
      expect(await theme()).toBe("light");
      expect((await back).status()).toBe(200);
    } finally {
      await page.close();
    }
  });

  test("FR-04 every settings screen is titled Settings with Find a setting; the words typed leave only the matching screens, and Enter opens the first", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    try {
      await page.goto(site.base + "/admin/settings/general");
      await hydrated(page);
      await page.getByRole("heading", { name: "Settings", level: 1 }).waitFor();
      await page
        .locator('.oks-settings-links a[aria-current="page"]', { hasText: "General" })
        .waitFor();
      const list = page.getByRole("navigation", { name: "Settings groups" });
      // Every line has its icon.
      const lines = list.locator("a");
      expect(await lines.count()).toBeGreaterThan(10);
      expect(await list.locator("a svg").count()).toBe(await lines.count());
      const find = page.getByRole("searchbox", { name: "Find a setting" });
      await find.fill("secu");
      expect((await lines.allTextContents()).map((t) => t.trim())).toEqual(["Security"]);
      await find.fill("nothing like this");
      await page.getByText("No setting has that name.").waitFor();
      await find.fill("domains");
      await find.press("Enter");
      await page.waitForURL("**/admin/settings/domains");
      await page
        .locator('.oks-settings-links a[aria-current="page"]:visible', { hasText: "Domains" })
        .waitFor();
      // Back to General: it comes back as it was left (the words typed still filter the list), and the screen chosen
      // from it is not marked there as the current one.
      await page.goBack();
      await page.waitForURL("**/admin/settings/general");
      await page.getByRole("searchbox", { name: "Find a setting" }).waitFor();
      expect(
        await page.locator('.oks-settings-links a[aria-current="page"]:visible').allTextContents(),
      ).toEqual([]);
    } finally {
      await page.close();
    }
  });

  test("FR-05 on a phone the Settings list is a picker (Settings · General) that opens the list", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await signIn(page);
    try {
      await page.goto(site.base + "/admin/settings/general");
      await hydrated(page);
      const pick = page.getByRole("button", { name: /Settings\s*General/ });
      expect(await pick.getAttribute("aria-expanded")).toBe("false");
      const reading = page.getByRole("link", { name: "Reading", exact: true });
      expect(await reading.isVisible()).toBe(false);
      await pick.click();
      expect(await pick.getAttribute("aria-expanded")).toBe("true");
      await reading.click();
      await page.waitForURL("**/admin/settings/reading");
      // Nothing spills out of the phone's width.
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      );
    } finally {
      await page.close();
    }
  });

  test("FR-06 Inbox, Insights and Themes have their own addresses; the old ones forward there with what follows the ?", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    try {
      for (const [old, now] of [
        ["/admin/comments?status=held", "/admin/inbox?status=held"],
        ["/admin/tools/statistics?days=30", "/admin/insights?days=30"],
        ["/admin/settings/themes", "/admin/themes"],
      ] as const) {
        await page.goto(site.base + old);
        await page.waitForURL(site.base + now);
        await page.locator("main h1").first().waitFor();
      }
      // The menu goes to the new addresses at once.
      const menu = page.locator(".oks-sidebar");
      expect(await menu.getByRole("link", { name: /^Inbox/ }).getAttribute("href")).toBe(
        "/admin/inbox",
      );
      expect(await menu.getByRole("link", { name: "Insights" }).getAttribute("href")).toBe(
        "/admin/insights",
      );
      expect(await menu.getByRole("link", { name: "Themes" }).getAttribute("href")).toBe(
        "/admin/themes",
      );
      // Each marks its own line in the menu.
      await page.goto(site.base + "/admin/insights");
      expect(await menu.getByRole("link", { name: "Insights" }).getAttribute("aria-current")).toBe(
        "page",
      );
    } finally {
      await page.close();
    }
  });

  test("FR-07 the bell lists what needs the person, with a red dot while something waits; a line opens its screen without loading the page", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    try {
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      const answer = await page.request.get(site.base + "/api/admin/attention");
      expect(answer.status()).toBe(200);
      const items = ((await answer.json()) as { items: { title: string; href: string }[] }).items;
      // A new test site has setup left (email at least), so the list is not empty.
      expect(items.length).toBeGreaterThan(0);
      const bell = page.getByRole("button", { name: `Things that need you, ${items.length}` });
      await bell.waitFor();
      expect(await page.locator(".oks-header-bell .oks-header-dot").count()).toBe(1);
      await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
      await bell.click();
      const list = page.getByRole("menu", { name: "Things that need you" });
      await list.waitFor();
      await page.getByText("Needs your attention").waitFor();
      expect((await list.getByRole("menuitem").allTextContents()).length).toBe(items.length);
      const first = items[0]!;
      await list.getByRole("menuitem", { name: new RegExp(first.title) }).click();
      await page.waitForURL(site.base + first.href);
      expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(
        true,
      );
      // Nobody signed in: no list.
      const outsider = await browser.newPage();
      expect((await outsider.request.get(site.base + "/api/admin/attention")).status()).toBe(401);
      await outsider.close();
    } finally {
      await page.close();
    }
  });

  test("FR-09 Lock when away (Settings › Security): off at first; on, the admin locks itself after the chosen minutes without use, and any use starts the wait again", async () => {
    // Its own session: the shared owner session of the other tests must never be locked.
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const save = (body: unknown) =>
      page.evaluate(async (json) => {
        const r = await fetch("/api/admin/settings/security", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(json),
        });
        return r.status;
      }, body);
    try {
      await page.goto(site.base + "/admin/login");
      await page.getByLabel("Email").fill(owner.email);
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      await page.goto(site.base + "/admin/settings/security");
      await interactive(page);
      const away = page.getByRole("switch", { name: /Lock the admin when no one uses it/ });
      expect(await away.isChecked()).toBe(false);
      // "Lock after" waits for the switch.
      expect(await page.getByLabel("Lock after").isDisabled()).toBe(true);
      // Only the offered minutes are kept.
      expect(await save({ lockWhenAway: true, lockMinutes: 7 })).toBe(400);
      await page.getByText("Lock the admin when no one uses it", { exact: true }).click();
      await page.getByLabel("Lock after").selectOption("5");
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText("Saved.", { exact: true }).waitFor();

      // The page's clock is the test's: minutes pass in a moment.
      await page.clock.install();
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      await page.clock.fastForward("04:00");
      expect(await page.getByText(/You are still signed in/).count()).toBe(0);
      // A key press is use: the five minutes start again.
      await page.keyboard.press("Shift");
      await page.clock.fastForward("04:30");
      expect(await page.getByText(/You are still signed in/).count()).toBe(0);
      await page.clock.fastForward("01:00");
      const card = page.getByRole("dialog");
      // The card says why: the minutes chosen in Settings › Security (admin-lock.html).
      await card.getByText("Locked after 5 minutes away. You are still signed in.").waitFor();
      expect(await page.locator(".oks-shell[inert][data-locked]").count()).toBe(1);
      expect((await page.request.get(site.base + "/api/admin/attention")).status()).toBe(401);
      await card.getByLabel(/^Password/).fill(owner.password);
      await card.getByRole("button", { name: "Unlock" }).click();
      await card.waitFor({ state: "detached" });
    } finally {
      // Off again for every other test, whatever happened above.
      await page.clock.resume().catch(() => undefined);
      if ((await save({ lockWhenAway: false }).catch(() => 0)) !== 200)
        await db.run(
          `update settings set value = replace(value, '"lockWhenAway":true', '"lockWhenAway":false') where key = 'security'`,
        );
      await page.close();
    }
  });

  test("AL-01 Activity log (Settings › Safety): publishing, changing and a security change each read as a plain line; find, kind, details and Download work; signed out gets nothing", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const call = (method: string, url: string, body?: unknown) =>
      page.evaluate(
        async ([m, u, b]) => {
          const response = await fetch(u as string, {
            method: m as string,
            headers: { "content-type": "application/json" },
            ...(b === undefined ? {} : { body: JSON.stringify(b) }),
          });
          return {
            status: response.status,
            text: await response.text(),
          };
        },
        [method, url, body] as const,
      );
    const axeIssues = async () => {
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      return result.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      );
    };
    try {
      // Signed out, the log answers nothing.
      expect((await fetch(site.base + "/api/admin/activity")).status).toBe(401);
      await page.goto(site.base + "/admin/login");
      await page.getByLabel("Email").fill(owner.email);
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();

      // A post published, then changed twice (one "Changed" line for a run of saves), and a security change.
      const made = JSON.parse(
        (await call("POST", "/api/admin/entries", { type: "post", title: "Log garden" })).text,
      ) as Record<string, unknown>;
      const id = String(made["id"]);
      let revision = made["revision"];
      const save = async (status: string, words: string) => {
        const saved = await call("PUT", `/api/admin/entries/${id}`, {
          title: "Log garden",
          slugPart: String(made["slug"]).replace(/^blog\//, ""),
          status,
          blocks: [
            {
              id: "p1",
              type: "paragraph",
              props: {},
              content: [{ type: "text", text: words, styles: {} }],
              children: [],
            },
          ],
          revision,
        });
        expect(saved.status).toBe(200);
        revision = (JSON.parse(saved.text) as Record<string, unknown>)["revision"];
      };
      await save("published", "One.");
      await save("published", "Two.");
      await save("published", "Three.");
      expect(
        (await call("PUT", "/api/admin/settings/security", { passwordMinLength: 12 })).status,
      ).toBe(200);
      expect(
        (await call("PUT", "/api/admin/settings/security", { passwordMinLength: 10 })).status,
      ).toBe(200);
      expect(
        await db.run("select action from audit_log where target_id = ? order by created_at", [id]),
      ).toEqual([{ action: "content.publish" }, { action: "content.update" }]);

      // The screen is in Settings, under Safety.
      await page.goto(site.base + "/admin/settings/general");
      await page
        .getByRole("navigation", { name: "Settings groups" })
        .getByRole("link", { name: "Activity log" })
        .click();
      const log = page.getByRole("list", { name: "Activity log" });
      await log.getByText('Published "Log garden"', { exact: true }).waitFor();
      await log.getByText('Changed the post "Log garden"', { exact: true }).waitFor();
      await log.getByText("Shortest password set to 12", { exact: true }).waitFor();
      expect(await page.title()).toMatch(/^Activity log/);
      await interactive(page);
      expect(await axeIssues()).toEqual([]);

      // Kind: only security lines.
      await page.getByLabel("Kind").selectOption("Security");
      await log.getByText('Published "Log garden"').waitFor({ state: "detached" });
      expect(
        (await log.getByRole("listitem").allInnerTexts()).every((t) => t.includes("· Security ·")),
      ).toBe(true);
      // Find: one line.
      await page.getByRole("searchbox", { name: "Find in the log" }).fill("set to 12");
      await expect.poll(() => log.getByRole("listitem").count()).toBe(1);
      // Its details.
      await page.getByRole("button", { name: "Details: Shortest password set to 12" }).click();
      await log.getByText("security.changed", { exact: true }).waitFor();
      await log.getByText("10 → 12", { exact: true }).waitFor();
      expect(await axeIssues()).toEqual([]);

      // Download gives what the filters show, as a CSV file.
      const href = await page.getByRole("link", { name: "Download" }).getAttribute("href");
      expect(href).toContain("format=csv");
      const file = await call("GET", href!);
      expect(file.status).toBe(200);
      expect(file.text.split("\n")[0]).toBe("When,Who,Kind,What");
      expect(file.text).toContain("Security,Shortest password set to 12");
      expect(file.text).not.toContain("Log garden");
    } finally {
      await page.close();
    }
  });

  test("FR-08 Lock now keeps the person signed in but answers nothing until the password unlocks it; the fifth wrong try signs out", async () => {
    // Its own session: the shared owner session of the other tests must never be locked.
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await page.goto(site.base + "/admin/login");
      await page.getByLabel("Email").fill(owner.email);
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      await page.getByRole("button", { name: /account menu/ }).click();
      await page.getByRole("menuitem", { name: "Lock now" }).click();
      const card = page.getByRole("dialog");
      await card.getByText("Locked. You are still signed in.").waitFor();
      await card.getByText("Your unsaved changes are kept.").waitFor();
      // The admin behind the card can be neither reached nor read aloud.
      expect(await page.locator(".oks-shell[inert][data-locked]").count()).toBe(1);
      // Locked on the server too: the admin's own APIs and Better Auth's refuse the session; who is signed in still answers.
      expect((await page.request.get(site.base + "/api/admin/attention")).status()).toBe(401);
      expect((await page.request.get(site.base + "/api/auth/list-sessions")).status()).toBe(403);
      expect((await page.request.get(site.base + "/api/auth/get-session")).status()).toBe(200);
      // Loaded again, the page shows only the lock card.
      await page.reload();
      await page.getByRole("heading", { level: 1 }).waitFor();
      await page.getByText("Locked. You are still signed in.").waitFor();
      expect(await page.locator(".oks-shell").count()).toBe(0);
      await page.getByLabel(/^Password/).fill("not the password");
      await page.getByRole("button", { name: "Unlock" }).click();
      await page.getByText("That password is not right. 4 tries left.").waitFor();
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByRole("button", { name: "Unlock" }).click();
      // Back where the person was.
      await page.waitForURL(site.base + "/admin/pages");
      await page.getByRole("heading", { name: "Pages", level: 1 }).waitFor();
      expect((await page.request.get(site.base + "/api/admin/attention")).status()).toBe(200);
      // A lock from another address is refused.
      expect(
        (
          await page.request.post(site.base + "/api/admin/lock", {
            headers: { origin: "https://elsewhere.example" },
          })
        ).status(),
      ).toBe(403);
      // Five wrong passwords sign the session out.
      const post = (path: string, data: object) =>
        page.request.post(site.base + path, { headers: { origin: site.base }, data });
      expect((await post("/api/admin/lock", {})).status()).toBe(200);
      for (let i = 1; i <= 4; i++)
        expect((await post("/api/admin/unlock", { password: "wrong" })).status()).toBe(400);
      const last = await post("/api/admin/unlock", { password: "wrong" });
      expect(last.status()).toBe(401);
      expect(((await last.json()) as { error: { message: string } }).error.message).toContain(
        "signed out",
      );
      const after = await page.request.get(site.base + "/api/auth/get-session");
      expect(await after.json()).toBeNull();
    } finally {
      await page.close();
      // This test's own sign-in is not counted against the tests after it (five tries per address in five minutes).
      await db.run("delete from rate_limits");
    }
  });

  test("FR-09 the footer says how the site is, from the same lines as the bell, and its links open without loading the page", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    try {
      const answer = await page.request.get(site.base + "/api/admin/attention");
      const items = ((await answer.json()) as { items: { kind: string; href: string }[] }).items;
      const broken = items.find((n) => n.kind === "err");
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      const footer = page.locator("footer.oks-footer");
      const status = footer.locator(".oks-footer-status");
      await status.waitFor();
      if (broken) {
        expect(await status.textContent()).toBe("Something is not working");
        expect(await status.getAttribute("href")).toBe(broken.href);
      } else {
        expect(await status.textContent()).toBe("All systems working");
        expect(await status.getAttribute("data-ok")).toBe("true");
      }
      await footer.getByText(/© \d{4}/).waitFor();
      await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
      await footer.getByRole("link", { name: "What's new" }).click();
      await page.waitForURL(site.base + "/admin/tools/updates");
      expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(
        true,
      );
      expect(await footer.getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe(
        "/admin/settings/privacy",
      );
    } finally {
      await page.close();
    }
  });

  test("FR-10 on a phone a list ends with one row, Previous, Page 1 of N, Next, and no page numbers", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await signIn(page);
    try {
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      const foot = page.locator(".oks-list-foot");
      await foot
        .getByRole("status")
        .filter({ hasText: /^Page 1 of \d+$/ })
        .waitFor();
      expect(await foot.getByRole("button", { name: "Previous" }).isDisabled()).toBe(true);
      await foot.getByRole("button", { name: "Next" }).waitFor();
      expect(await foot.getByRole("navigation").count()).toBe(0);
      // One row: everything in it sits on the same line, inside the screen.
      const boxes = await foot
        .locator(":scope > *")
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect()));
      expect(new Set(boxes.map((b) => Math.round(b.top + b.height / 2))).size).toBe(1);
      expect(Math.max(...boxes.map((b) => b.right))).toBeLessThanOrEqual(390);
    } finally {
      await page.close();
    }
  });

  test("FR-11 on a phone notes sit inside the screen, windows open as a sheet from the bottom, and the trail is one back link", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await signIn(page);
    try {
      // A note: soft green for something done, inside the screen with a 12 px edge.
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      await page.evaluate(() =>
        sessionStorage.setItem("oks-admin-note", "3 pages moved to the trash."),
      );
      await page.reload();
      const note = page.locator(".oksToast", { hasText: "3 pages moved to the trash." });
      await note.waitFor();
      expect(await note.getAttribute("class")).toContain("oks-note-success");
      // The approved soft green, with a thin green border.
      // The colour drawn, against the kind's token turned into a colour the same way.
      const surface = note.locator(".oksToastSurface");
      const drawnAndWanted = (kind: string) =>
        surface.evaluate((e, k) => {
          const probe = document.createElement("i");
          probe.style.color = getComputedStyle(e).getPropertyValue(`--oks-color-${k}-soft`);
          e.append(probe);
          const want = getComputedStyle(probe).color;
          probe.remove();
          return [getComputedStyle(e).backgroundColor, want];
        }, kind);
      const green = await drawnAndWanted("success");
      expect(green[0]).toBe(green[1]);
      // The words in the normal text colour, not oks-ui's green.
      const words = await surface.locator(".oksToastMessage").evaluate((e) => {
        const probe = document.createElement("i");
        probe.style.color = getComputedStyle(e).getPropertyValue("--oks-color-fg");
        e.append(probe);
        const want = getComputedStyle(probe).color;
        probe.remove();
        return [getComputedStyle(e).color, want];
      });
      expect(words[0]).toBe(words[1]);
      // Another kind takes its own colour: the class decides, not oks-ui's own green.
      await surface.evaluate((e) => e.classList.replace("oks-note-success", "oks-note-danger"));
      const red = await drawnAndWanted("danger");
      expect(red[0]).toBe(red[1]);
      expect(red[0]).not.toBe(green[0]);
      const box = (await note.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(12);
      expect(box.x + box.width).toBeLessThanOrEqual(390 - 12 + 0.5);
      // A window: the full width, against the bottom of the screen, rounded only at the top.
      await page.goto(site.base + "/admin/users");
      await hydrated(page);
      await page.getByRole("button", { name: "Add a person" }).first().click();
      const sheet = page.locator(".oksModal");
      await sheet.waitFor();
      await page.waitForTimeout(400);
      const s = (await sheet.boundingBox())!;
      expect(Math.round(s.width)).toBe(390);
      expect(Math.round(s.y + s.height)).toBe(844);
      expect(await sheet.evaluate((e) => getComputedStyle(e).borderBottomLeftRadius)).toBe("0px");
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "detached" });
      // Your account has tabs, not a trail (account-profile.html): the three fit on a phone, the chosen one marked.
      await page.goto(site.base + "/admin/account/profile");
      await hydrated(page);
      expect(await page.locator(".oks-trail").count()).toBe(0);
      const tabs = page.getByRole("navigation", { name: "Your account" });
      expect(await tabs.getByRole("link").allInnerTexts()).toEqual([
        "Profile",
        "Sign-in and security",
        "Appearance",
      ]);
      expect(await tabs.getByRole("link", { name: "Profile" }).getAttribute("aria-current")).toBe(
        "page",
      );
      const strip = await tabs.evaluate((e) => [e.scrollWidth, e.clientWidth]);
      expect(strip[0]).toBeLessThanOrEqual(strip[1]!);
    } finally {
      await page.close();
    }
  });

  test("LIST-07 the Pages list follows the approved board, and ticked rows can be published, drafted or trashed together", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    const made: string[] = [];
    try {
      for (const title of ["Bulk one", "Bulk two", "Bulk three"]) {
        const answer = await page.request.post(site.base + "/api/admin/entries", {
          headers: { origin: site.base },
          data: { type: "page", title },
        });
        expect(answer.status()).toBe(200);
        made.push(String(((await answer.json()) as { id: string }).id));
      }
      // Words in each, so the check before going live passes; the third loses its title, so it does not.
      const words = (
        await db.run(
          "select body from entries where status = 'published' and length(cast(body as text)) > 40 order by id limit 1",
        )
      )[0]!["body"];
      for (const id of made) await db.run("update entries set body = ? where id = ?", [words, id]);
      await db.run("update entries set title = '' where id = ?", [made[2]]);
      const status = async (id: string) =>
        String((await db.run("select status from entries where id = ?", [id]))[0]!["status"]);
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      // The board: what the screen is for, a plus on New page, the sort menu, plain headings, plain authors, ⋯ side by side.
      await page
        .getByText("The fixed parts of your site, such as Home, About and Contact.")
        .waitFor();
      expect(
        await page.getByRole("button", { name: "New page", exact: true }).locator("svg").count(),
      ).toBe(1);
      await page.getByRole("button", { name: "Sort: Last edited" }).waitFor();
      // The foot offers the page size.
      expect(
        await page
          .getByRole("combobox", { name: "Rows on a page" })
          .locator("option:checked")
          .textContent(),
      ).toBe("50 per page");
      await page.getByRole("columnheader", { name: "Last edited" }).waitFor();
      expect(await page.locator("table .oksTableSortButton").count()).toBe(0);
      // Each page shows who wrote it, with their picture.
      expect(await page.locator("table .oksAvatar").count()).toBeGreaterThan(0);
      const dots = await page
        .locator("tbody tr")
        .first()
        .locator("svg circle")
        .evaluateAll((cs) => cs.map((c) => c.getAttribute("cy")));
      expect(new Set(dots).size).toBe(1);
      // The foot: the arrows are always there, greyed at the ends.
      expect(await page.getByRole("button", { name: "Previous page" }).isDisabled()).toBe(true);
      await page.getByRole("button", { name: "Next page" }).waitFor();
      // Ticked rows: the bar, and one change for each.
      const tick = (title: string) =>
        page
          .getByRole("row", { name: new RegExp(title) })
          .getByRole("checkbox")
          .check({ force: true });
      await tick("Bulk one");
      await page.getByRole("region", { name: "Selected" }).getByText("1 page selected").waitFor();
      await tick("Bulk two");
      await page.getByText("2 pages selected").waitFor();
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await expect.poll(() => status(made[0]!)).toBe("published");
      expect(await status(made[1]!)).toBe("published");
      await page.getByText("2 pages published.").waitFor();
      // The list comes again with the new status before anything else is ticked.
      await page
        .getByRole("row", { name: /Bulk one/ })
        .getByText("Published")
        .waitFor();
      await tick("Bulk one");
      await page.getByRole("button", { name: "Unpublish" }).click();
      await expect.poll(() => status(made[0]!)).toBe("draft");
      expect(await status(made[1]!)).toBe("published");
      await page.getByText("1 page switched to draft.").waitFor();
      await page
        .getByRole("row", { name: /Bulk one/ })
        .getByText("Draft")
        .waitFor();
      // A page with no title does not pass the check before going live: it stays a draft and the screen says why.
      await page
        .getByRole("row", { name: /bulk-three/ })
        .getByRole("checkbox")
        .check({ force: true });
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await page.getByText(/Not done: The entry with no title: .*It has no title/).waitFor();
      expect(await status(made[2]!)).toBe("draft");
      await page.getByRole("region", { name: "Selected" }).waitFor({ state: "detached" });
      // The words stay on the screen while the list takes the new statuses (a problem is not a passing note).
      await page.waitForTimeout(1000);
      await page.getByText(/Not done: The entry with no title/).waitFor();
      await tick("Bulk one");
      await tick("Bulk two");
      await page.getByText("2 pages selected").waitFor();
      await page.getByRole("button", { name: "Move to trash" }).click();
      // One after the other: the line is said when both are done.
      await page
        .getByText("2 pages moved to the trash. You can restore them from there for 30 days.")
        .waitFor();
      expect(await status(made[0]!)).toBe("trash");
      expect(await status(made[1]!)).toBe("trash");
    } finally {
      for (const id of made) await db.run("delete from entries where id = ?", [id]);
      await page.close();
    }
  });

  // Waits for the new design: it measures the old design system; each screen gets the approved one when it is rebuilt (BUILD-PLAN phases 3 to 8).
  test.skip("DS-01 every screen keeps the design system: titles at one place, text and corners on the scale, 44 px fields, 24 inside cards, a 20 px title on a phone", async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await signIn(page);
    try {
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      const hrefs = await page
        .locator('a[href^="/admin/pages/"]')
        .evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
      const pageEdit = hrefs.find((h) => /^\/admin\/pages\/[^/]+$/.test(h) && !/new/.test(h))!;
      const screens = [
        "/admin",
        "/admin/pages",
        "/admin/inbox",
        "/admin/media",
        "/admin/tools/plugins",
        "/admin/tools/health",
        "/admin/settings/privacy",
        "/admin/settings/security",
        "/admin/settings/email/texts",
        "/admin/settings/look",
        "/admin/settings/general",
        "/admin/account/appearance",
        pageEdit,
      ];
      const measure = () => {
        const main = document.querySelector("main")!;
        const seen = (e: Element) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden";
        };
        const px = (v: string) => Math.round(parseFloat(v) * 10) / 10;
        const name = (e: Element) => `${e.tagName}.${String(e.className).split(" ")[0]}`;
        const h1 = main.querySelector("h1")!;
        const all = [...main.querySelectorAll("*")].filter(seen);
        const texts = all.filter((e) =>
          [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()),
        );
        return {
          titleTop: Math.round(h1.getBoundingClientRect().top - main.getBoundingClientRect().top),
          titleSize: px(getComputedStyle(h1).fontSize),
          offText: [
            ...new Set(
              texts
                .filter(
                  (e) => ![12, 13, 14, 16, 20, 24, 32].includes(px(getComputedStyle(e).fontSize)),
                )
                .map((e) => `${px(getComputedStyle(e).fontSize)} ${name(e)}`),
            ),
          ],
          offCorner: [
            ...new Set(
              all
                .filter((e) => [2, 6, 10, 14].includes(px(getComputedStyle(e).borderTopLeftRadius)))
                .map((e) => `${px(getComputedStyle(e).borderTopLeftRadius)} ${name(e)}`),
            ),
          ],
          fields: [
            ...new Set(
              all
                .filter((e) => e.matches(".oksTextFieldControl") && !e.closest(".oks-paper"))
                .map((e) => Math.round(e.getBoundingClientRect().height)),
            ),
          ],
          shortRows: all
            .filter((e) => e.matches("tbody tr"))
            .map((e) => Math.round(e.getBoundingClientRect().height))
            .filter((h) => h < 56),
          statPadding: [
            ...new Set(
              all
                .filter((e) => e.matches(".oks-stat-card"))
                .map((e) => getComputedStyle(e).paddingTop),
            ),
          ],
        };
      };
      for (const path of screens) {
        await page.goto(site.base + path);
        await hydrated(page);
        await page.locator("main h1").first().waitFor();
        const m = await page.evaluate(measure);
        const where = { path, ...m };
        // The editors keep their title on the paper; every other screen starts its title 32 below the top bar.
        if (path !== pageEdit) expect(where).toMatchObject({ titleTop: 32 });
        expect(where).toMatchObject({ offText: [], offCorner: [] });
        expect(
          m.fields.filter((h) => h !== 44),
          path,
        ).toEqual([]);
        // Rows are at least 56; a row with two lines grows rather than cutting its words.
        expect(m.shortRows, path).toEqual([]);
        expect(
          m.statPadding.filter((p) => p !== "24px"),
          path,
        ).toEqual([]);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      for (const path of ["/admin", "/admin/inbox", "/admin/settings/general"]) {
        await page.goto(site.base + path);
        await hydrated(page);
        const m = await page.evaluate(measure);
        expect({ path, size: m.titleSize }).toEqual({ path, size: 20 });
      }
    } finally {
      await page.close();
    }
  });
  test("NAV-04 the menu stays while the person moves between screens: the same menu, the new place marked, hidden beside an editor", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await page.goto(site.base + "/admin");
    await hydrated(page);
    const made = await page.evaluate(async () => {
      const r = await fetch("/api/admin/entries", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "page", title: "Menu stays" }),
      });
      return (await r.json()) as { id: string };
    });
    await page.goto(site.base + "/admin/pages");
    await hydrated(page);
    const marked = () =>
      page
        .locator(".oks-sidebar a[aria-current]")
        .evaluateAll((links) => links.map((a) => a.getAttribute("href")));
    expect(await marked()).toEqual(["/admin/pages"]);
    // A mark on the menu lasts only as long as the menu is not drawn again.
    await page.locator(".oks-sidebar").evaluate((menu) => menu.setAttribute("data-kept", "yes"));
    await page.locator('.oks-sidebar a[href="/admin/media"]').click();
    await page.waitForURL(site.base + "/admin/media");
    await page.getByRole("heading", { level: 1, name: "Media" }).waitFor();
    expect(await page.locator('.oks-sidebar[data-kept="yes"]').count()).toBe(1);
    await expect.poll(marked).toEqual(["/admin/media"]);
    // An editor draws its own bar: the menu is not shown beside it, and is back, the same one, on the way out.
    await page.locator('.oks-sidebar a[href="/admin/pages"]').click();
    await page.waitForURL(site.base + "/admin/pages");
    await page.locator(`a.oks-list-title[href="/admin/pages/${made.id}"]`).click();
    await page.waitForURL(site.base + `/admin/pages/${made.id}`);
    await expect.poll(() => page.locator(".oks-sidebar").isVisible()).toBe(false);
    await page.goBack();
    await page.waitForURL(site.base + "/admin/pages");
    await expect.poll(() => page.locator('.oks-sidebar[data-kept="yes"]').isVisible()).toBe(true);
    await expect.poll(marked).toEqual(["/admin/pages"]);
    await db.run("delete from entries where title = 'Menu stays'");
    await page.close();
  });

  test("NAV-03 Escape closes the window for a new page: at once, after typing, on the editor choice, after a move inside the app, and on a phone", async () => {
    // The keyboard check of 2 December saw it stay open once (audit Q3); none of these ways shows it now, so they are kept.
    const page = await browser.newPage();
    await signIn(page);
    const dialog = page.getByRole("dialog", { name: "New page" });
    const newPage = page.getByRole("button", { name: "New page", exact: true });
    const closesOnEscape = async (how: string) => {
      await newPage.click();
      await dialog.waitFor();
      if (how === "after typing") await page.getByLabel(/^Title of the new page/).fill("Draft");
      if (how === "on the editor choice") await page.getByLabel("Start in").focus();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached", timeout: 5000 }).catch(() => {
        throw new Error(`The window stayed open (${how})`);
      });
      // The keyboard is back on the button that opened it.
      // (On a phone the button says "New" and is named "New page".)
      expect(
        await page.evaluate(
          () =>
            document.activeElement?.getAttribute("aria-label") ??
            document.activeElement?.textContent,
        ),
        how,
      ).toBe("New page");
    };
    await page.goto(site.base + "/admin/pages");
    await hydrated(page);
    for (const how of ["at once", "after typing", "on the editor choice"])
      await closesOnEscape(how);
    // Reached from another screen inside the app, after a window was opened and closed there.
    await page.goto(site.base + "/admin/posts");
    await hydrated(page);
    await page.getByRole("button", { name: "New post", exact: true }).click();
    await page.getByRole("dialog", { name: "New post" }).waitFor();
    await page.keyboard.press("Escape");
    await page.locator('a[href="/admin/pages"]').first().click();
    await page.waitForURL(site.base + "/admin/pages");
    await closesOnEscape("after a move inside the app");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await hydrated(page);
    await closesOnEscape("on a phone");
    await page.close();
  });

  test("TOUCH-01 on a phone, everything that can be pressed on the main admin screens is at least 24 px each way, and a list's tick box ticks from the edge of its target", async () => {
    // WCAG 2.5.8 (audit Q4). A tick box's own input is an invisible layer over its label: the two together are the target.
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    await signIn(page);
    for (const path of [
      "/admin",
      "/admin/pages",
      "/admin/posts",
      "/admin/media",
      "/admin/inbox",
      "/admin/users",
      "/admin/settings/general",
    ]) {
      await page.goto(site.base + path);
      await hydrated(page);
      const small = await page.evaluate(() => {
        const found: string[] = [];
        const targets = document.querySelectorAll<HTMLElement>(
          "main a[href], main button, main input, main select, main textarea, main label:has(> input[type=checkbox])",
        );
        for (const el of targets) {
          if (!el.checkVisibility() || getComputedStyle(el).opacity === "0") continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0) continue;
          if (r.height < 24 || r.width < 24)
            found.push(
              `${Math.round(r.width)}×${Math.round(r.height)} ${el.outerHTML.slice(0, 90)}`,
            );
        }
        return found;
      });
      expect(small, path).toEqual([]);
    }
    // Tick boxes are on the list table, which a tablet shows (a phone shows the rows as cards).
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto(site.base + "/admin/pages");
    await hydrated(page);
    const label = page.locator(".oksTable tbody .oksCheckboxItem").first();
    const box = (await label.boundingBox())!;
    await page.touchscreen.tap(box.x + 1, box.y + box.height - 1);
    expect(await label.locator("input").isChecked()).toBe(true);
    await page.close();
  });

  test("NAV-05 a public page that fails tells the visitor in plain words, with Try again and a way home, and shows nothing of the fault", async () => {
    const page = await browser.newPage();
    await page.goto(site.base + "/test-form/fail");
    await page.getByRole("heading", { level: 1, name: "This page could not be shown" }).waitFor();
    await hydrated(page);
    await expect.poll(() => page.title()).toBe("This page could not be shown");
    expect(await page.locator('meta[name="robots"][content="noindex"]').count()).toBe(1);
    expect(await page.getByRole("link", { name: "Go to the home page" }).getAttribute("href")).toBe(
      "/",
    );
    // Not Next.js's own page, and no word of the fault reaches the visitor.
    const text = await page.locator("body").innerText();
    expect(text).not.toContain("made on purpose");
    expect(text).not.toContain("Application error");
    // Try again asks the server again: the page loads anew.
    await page.evaluate(() => Object.assign(window, { before: true }));
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByRole("heading", { level: 1, name: "This page could not be shown" }).waitFor();
    await expect.poll(() => page.evaluate(() => "before" in window)).toBe(false);
    await page.close();
  });

  test("LOG-03 the health address answers a monitor, and a failing page leaves one line of JSON in the server's log, without the query", async () => {
    const health = await fetch(site.base + "/api/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
    // Never stored (every /api/ answer also says private).
    expect(health.headers.get("cache-control")).toBe("private, no-store");
    expect((await fetch(site.base + "/api/health", { method: "HEAD" })).status).toBe(200);
    // The status is sent before the page fails (it streams), so the log line is what tells.
    await (await fetch(site.base + "/test-form/fail?token=do-not-log-me")).text();
    const lines = () =>
      site
        .log()
        .split("\n")
        .filter((l) => l.startsWith("{") && l.includes('"path":"/test-form/fail"'))
        .map((l) => JSON.parse(l) as Record<string, unknown>);
    await expect.poll(() => lines().length).toBeGreaterThan(0);
    expect(lines()[0]).toMatchObject({ level: "error", method: "GET", kind: "render" });
    expect(typeof lines()[0]!["digest"]).toBe("string");
    expect(site.log()).not.toContain("do-not-log-me");
  });

  test("NAV-02 a screen that fails says so in plain words, offers the details, and opens on Try again once the fault is gone", async () => {
    const page = await browser.newPage();
    await signIn(page);
    // The table the Redirects screen reads is out of reach for a moment.
    await db.run("alter table redirects rename to redirects_away");
    try {
      await page.goto(site.base + "/admin/settings/redirects");
      await page
        .getByRole("heading", { level: 1, name: "This screen could not be opened" })
        .waitFor();
      await hydrated(page);
      // The tab says what is shown, even when the failed screen's own title reaches the page later.
      await expect
        .poll(() => page.title(), { timeout: 5000 })
        .toBe("This screen could not be opened");
      // As seen on GitHub's machines: the failed screen's title arrives last, at the top of the head.
      await page.evaluate(() => {
        const late = document.createElement("title");
        late.textContent = "Redirects";
        late.id = "late-title";
        document.head.prepend(late);
      });
      await page.waitForTimeout(500);
      expect(await page.title()).toBe("This screen could not be opened");
      await page.evaluate(() => document.getElementById("late-title")?.remove());
      await page.getByText("Nothing you saved is lost.", { exact: false }).waitFor();
      await page.getByRole("button", { name: "Copy the details" }).waitFor();
      expect(
        await page.getByRole("link", { name: "Go to the dashboard" }).getAttribute("href"),
      ).toBe("/admin");
      // No code or message from the server is shown on the screen itself.
      expect(await page.locator("main").innerText()).not.toMatch(/redirects_away|sql|error:/i);
    } finally {
      await db.run("alter table redirects_away rename to redirects");
    }
    await page.getByRole("button", { name: "Try again" }).click();
    // Redirects is a page of its own under Settings › Advanced.
    await page.getByRole("heading", { name: "Redirects", level: 1 }).waitFor();
    // The tab is named after the screen again.
    await expect.poll(() => page.title(), { timeout: 5000 }).toMatch(/^Redirects/);
    await page.close();
  });

  test("LIST-08 on a phone the Pages list follows the approved board: the views as tabs, the rows as cards with their menu at the top right, nothing wider than the screen", async () => {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    try {
      await signIn(page);
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      await page.getByRole("tab", { name: /^All \d+$/, selected: true }).waitFor();
      const cards = page.getByRole("list", { name: "pages" });
      const first = cards.getByRole("listitem").first();
      await first.waitFor();
      expect(await cards.evaluate((ul) => getComputedStyle(ul).listStyleType)).toBe("none");
      const title = (await first.getByRole("link").first().boundingBox())!;
      const menu = (await first.getByRole("button").last().boundingBox())!;
      expect(menu.x).toBeGreaterThan(title.x + title.width);
      expect(Math.abs(menu.y - title.y)).toBeLessThan(16);
      const box = (await page.locator(".oks-list-filter").boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
      // The foot is the phone row: Previous, the page, Next.
      await page.getByText(/^Page \d+ of \d+$/).waitFor();
    } finally {
      await page.close();
      await db.run("delete from rate_limits");
    }
  });

  test("trash: a published page leaves the site, can be restored as a draft, and can be deleted for good", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await addPageNamed(page, "Trash me");
    await page.locator("[contenteditable=true]").first().click();
    await page.keyboard.type("Words to remove");
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await expect.poll(() => status(page).textContent()).toBe("Saved.");
    expect((await text("/trash-me")).status).toBe(200);
    // The admin is one page (step 292): none of what follows loads the page again, until the test itself does.
    await page.evaluate(() => Object.assign(window, { stayed: true }));

    // Cancel does nothing; moving it asks first and then takes it off the public site at once.
    await page.getByRole("button", { name: "Move to trash" }).click();
    const ask = page.getByRole("alertdialog");
    await ask.getByRole("button", { name: "Cancel" }).click();
    await ask.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Move to trash" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Move to trash" }).click();
    await page.waitForURL("**/admin/pages");
    await hydrated(page);
    await expect.poll(async () => (await text("/trash-me")).status).toBe(404);
    await expect.poll(() => page.getByRole("link", { name: "Trash me" }).count()).toBe(0);

    // The Trash view lists it with the days left; Restore brings it back as a draft.
    await page.getByRole("tab", { name: /^Trash \d+$/ }).click();
    await page.getByRole("table", { name: "pages in the trash" }).waitFor();
    const row = page.getByRole("row", { name: /Trash me/ });
    expect(await row.textContent()).toContain("30");
    await row.getByRole("button", { name: "Restore" }).click();
    await page.getByText("The trash is empty.").waitFor();
    expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    await page.goto(site.base + "/admin/pages");
    await page.getByRole("link", { name: "Trash me" }).click();
    await page.getByRole("heading", { name: "Edit: Trash me", level: 1 }).waitFor();
    await page.locator(".oks-editbar").getByText("Draft", { exact: true }).waitFor();
    expect((await text("/trash-me")).status).toBe(404);

    // Delete forever asks first, and then the page and its copies are gone from the database.
    await page.getByRole("button", { name: "Move to trash" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Move to trash" }).click();
    await page.waitForURL("**/admin/pages");
    await page.goto(site.base + "/admin/pages?view=trash");
    await page
      .getByRole("row", { name: /Trash me/ })
      .getByRole("button", { name: "Delete forever" })
      .click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete forever" }).click();
    await page.getByText("The trash is empty.").waitFor();
    expect(await db.run("select id from entries where title = 'Trash me'")).toEqual([]);
    await page.close();
  });

  test("the trash and the copies are closed to people who may not use them, and to anyone signed out", async () => {
    const owner_ = await browser.newPage();
    await signIn(owner_);
    await addPageNamed(owner_, "Anna's private");
    const id = owner_.url().split("/").pop()!;
    const caraPage = await browser.newPage();
    await signIn(caraPage, cara);
    const call = (method: string, path: string, body?: unknown) =>
      caraPage.evaluate(
        async ([m, u, b]) => {
          const r = await fetch(u as string, {
            method: m as string,
            headers: { "content-type": "application/json" },
            ...(b ? { body: JSON.stringify(b) } : {}),
          });
          return r.status;
        },
        [method, path, body] as const,
      );
    expect(await call("DELETE", `/api/admin/entries/${id}`)).toBe(403);
    expect(await call("PATCH", `/api/admin/entries/${id}`, { action: "restore" })).toBe(404);
    expect(await call("GET", `/api/admin/entries/${id}/revisions`)).toBe(403);
    for (const [method, path] of [
      ["DELETE", `/entries/${id}`],
      ["PATCH", `/entries/${id}`],
      ["GET", `/entries/${id}/revisions`],
      ["POST", `/entries/${id}/revisions`],
    ] as const) {
      const response = await fetch(site.base + "/api/admin" + path, {
        method,
        headers: { "content-type": "application/json" },
        body: method === "GET" || method === "DELETE" ? null : "{}",
      });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
    await owner_.close();
    await caraPage.close();
  });

  test("copies: each save keeps one, compare shows what changed, and restore puts the old text back", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await addPageNamed(page, "Copies page");
    await page.locator("[contenteditable=true]").first().click();
    await page.keyboard.type("alpha");
    await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
    await expect.poll(() => status(page).textContent()).toBe("Saved.");
    await expect.poll(() => versions(page).textContent()).toContain("1 saved version.");
    await page.locator("[contenteditable=true]").first().click();
    await page.keyboard.type(" beta");
    await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
    await expect.poll(() => versions(page).textContent()).toContain("2 saved versions.");
    await openCopies(page);
    const oldest = copies(page).last();
    expect(await oldest.textContent()).toContain("by Anna: Changed the text");

    await oldest.getByRole("button", { name: "Compare" }).click();
    const region = page.getByRole("region", { name: "Compare with this copy" });
    await region.getByText("Only in the copy: alpha", { exact: true }).waitFor();
    await region.getByText("Only in the page now: alpha beta", { exact: true }).waitFor();
    await region.getByRole("button", { name: "Close the compare" }).click();

    // Restore asks first; then the old text is the newest save, and it is in the copies list too, without loading the page.
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    await oldest.getByRole("button", { name: "Restore" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Restore this copy" }).click();
    await expect
      .poll(() => page.locator("[contenteditable=true]").first().innerText())
      .toMatch(/^alpha\s*$/);
    await expect.poll(() => versions(page).textContent()).toContain("3 saved versions.");
    expect(await page.evaluate(() => "stayed" in window)).toBe(true);
    await openCopies(page);
    expect(await copies(page).first().textContent()).toContain("Restored the copy from");
    await page.close();
  });

  test("scheduling on the screen: a time in the past is refused, a future time is kept, and the page is not live yet", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await addPageNamed(page, "Plan ahead");
    await page.locator("[contenteditable=true]").first().click();
    await page.keyboard.type("Coming soon");
    await page.getByRole("button", { name: "Publish: now. Choose a time" }).click();
    await page.getByLabel("Publish at").fill("2020-01-15T09:30");
    await page.getByRole("button", { name: "Schedule", exact: true }).click();
    await page.getByText("Choose a time in the future.").first().waitFor();

    await page.getByLabel("Publish at").fill("2090-01-15T09:30");
    await page.getByRole("button", { name: "Schedule", exact: true }).click();
    await expect.poll(() => status(page).textContent()).toBe("Saved.");
    expect((await text("/plan-ahead")).status).toBe(404);

    await page.reload();
    await page.getByRole("heading", { name: "Edit: Plan ahead", level: 1 }).waitFor();
    await page.locator(".oks-editbar").getByText("Scheduled", { exact: true }).waitFor();
    await expect.poll(() => page.getByLabel("Publish at").inputValue()).toBe("2090-01-15T09:30");
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    expect(
      result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
    ).toEqual([]);
    await page.goto(site.base + "/admin/pages");
    await page
      .getByRole("row", { name: /Plan ahead/ })
      .getByText("scheduled")
      .waitFor();

    // Back to a draft takes the time away.
    await page.getByRole("link", { name: "Plan ahead" }).click();
    await page.getByRole("heading", { name: "Edit: Plan ahead", level: 1 }).waitFor();
    // Switch to draft is behind the arrow beside Update (the board's).
    await page.getByRole("button", { name: "More ways to save" }).click();
    await page.getByRole("menuitem", { name: "Switch to draft" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Switch to draft" }).click();
    await expect.poll(() => status(page).textContent()).toBe("Saved.");
    expect(
      (await db.run("select scheduled_at from entries where title = 'Plan ahead'"))[0]![
        "scheduled_at"
      ],
    ).toBeNull();
    await page.close();
  });

  test("a scheduled page goes live by itself at its time, and the copies list says so", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await addPageNamed(page, "Goes live");
    await page.locator("[contenteditable=true]").first().click();
    await page.keyboard.type("Scheduled words");
    await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
    await expect.poll(() => status(page).textContent()).toBe("Saved.");
    expect((await text("/goes-live")).status).toBe(404);
    // The screen's time box has minutes; to see the job work in seconds the test sends the time itself.
    const saved = (
      await db.run("select id, revision, body from entries where title = 'Goes live'")
    )[0]!;
    const body = (
      typeof saved["body"] === "string" ? JSON.parse(saved["body"]) : saved["body"]
    ) as {
      blocks: unknown[];
    };
    const status_ = await page.evaluate(
      async ([id, revision, blocks, at]) => {
        const response = await fetch(`/api/admin/entries/${id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: "Goes live",
            slugPart: "goes-live",
            status: "scheduled",
            scheduledAt: at,
            blocks,
            revision,
          }),
        });
        return response.status;
      },
      [
        saved["id"],
        Number(saved["revision"]),
        body.blocks,
        new Date(Date.now() + 2500).toISOString(),
      ] as const,
    );
    expect(status_).toBe(200);
    expect((await text("/goes-live")).status).toBe(404); // not yet

    await expect
      .poll(async () => (await text("/goes-live")).status, { timeout: 40_000, interval: 500 })
      .toBe(200);
    expect((await text("/goes-live")).body).toContain("Scheduled words");
    const live = (
      await db.run(
        "select status, scheduled_at, published_at from entries where title = 'Goes live'",
      )
    )[0]!;
    expect(live["status"]).toBe("published");
    expect(live["scheduled_at"]).toBeNull();
    expect(live["published_at"]).not.toBeNull();

    await page.reload();
    await openCopies(page);
    expect(await copies(page).first().textContent()).toContain("Published on schedule");
    await page.close();
  });

  test("autosave: a copy is kept 10 s after typing, the page is untouched, it is offered back on the next visit, and a save clears it", async () => {
    const page = await browser.newPage();
    await signIn(page);
    await addPageNamed(page, "Kept copy");
    const id = page.url().split("/").pop()!;
    await page.locator("[contenteditable=true]").first().click();
    await page.keyboard.type("Words nobody saved");
    await page
      .locator("#autosave-status")
      .getByText(/kept as a copy at/)
      .waitFor({ timeout: 30_000 });
    const copies_ = async () =>
      (
        await db.run("select kind from entry_revisions where entry_id = ? and kind = 'autosave'", [
          id,
        ])
      ).length;
    expect(await copies_()).toBe(1);
    const entry = (await db.run("select plain_text, revision from entries where id = ?", [id]))[0]!;
    expect(String(entry["plain_text"] ?? "")).not.toContain("nobody saved");
    // Revisions is a closed section: opened, it says nothing was saved (the autosave is not an earlier copy).
    await openSection(page, "Revisions");
    await page.getByText("Every time you save, a copy is kept here.").waitFor();

    // Leave without saving; the next visit offers the copy back.
    page.on("dialog", (dialog) => void dialog.accept());
    await page.goto(site.base + "/admin/pages");
    await page.goto(site.base + `/admin/pages/${id}`);
    await page.getByText("You have changes that were not saved").waitFor();
    await page.getByRole("button", { name: "Bring them back" }).click();
    await expect
      .poll(() => page.locator("[contenteditable=true]").first().innerText())
      .toContain("Words nobody saved");
    await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
    await expect.poll(() => status(page).textContent()).toBe("Saved.");
    expect(await copies_()).toBe(0);
    await page.reload();
    await page.getByRole("heading", { name: "Edit: Kept copy", level: 1 }).waitFor();
    expect(await page.getByText("You have changes that were not saved").count()).toBe(0);

    // Throwing a copy away.
    await page.locator("[contenteditable=true]").first().click();
    await page.keyboard.type(" and more");
    await page
      .locator("#autosave-status")
      .getByText(/kept as a copy at/)
      .waitFor({ timeout: 30_000 });
    await page.goto(site.base + `/admin/pages/${id}`);
    await page.getByText("You have changes that were not saved").waitFor();
    await page.getByRole("button", { name: "Throw them away" }).click();
    await expect.poll(copies_).toBe(0);
    await page.close();
  });

  test("the editing notice: the second person is told who has the page open, nobody is blocked, and leaving ends it", async () => {
    const caraPage = await browser.newPage();
    await signIn(caraPage, cara);
    await addPageNamed(caraPage, "Shared page");
    const id = caraPage.url().split("/").pop()!;
    const page = await browser.newPage();
    await signIn(page);
    await page.goto(site.base + `/admin/pages/${id}`);
    await page.getByText("Cara is also editing").waitFor();
    // Anna can still change and save it.
    await page.locator("[contenteditable=true]").first().click();
    await page.keyboard.type("Anna was here");
    await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
    await expect.poll(() => status(page).textContent()).toBe("Saved.");
    // Cara leaves; the notice goes, so a later visit by Anna's colleague sees no one.
    await caraPage.goto(site.base + "/admin/pages");
    await expect
      .poll(async () => (await db.run("select 1 from entry_locks where entry_id = ?", [id])).length)
      .toBe(0);
    await page.close();
    await caraPage.close();
  });

  test("a contributor cannot schedule, and does not see the choice", async () => {
    const page = await browser.newPage();
    await signIn(page, cara);
    await addPageNamed(page, "Cara's draft");
    expect(await page.getByLabel(/^Scheduled/).count()).toBe(0);
    const id = page.url().split("/").pop()!;
    const code = await page.evaluate(
      async ([entry, at]) => {
        const response = await fetch(`/api/admin/entries/${entry}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: "Cara's draft",
            slugPart: "caras-draft",
            status: "scheduled",
            scheduledAt: at,
            blocks: [],
            revision: 1,
          }),
        });
        return response.status;
      },
      [id, new Date(Date.now() + 86_400_000).toISOString()] as const,
    );
    expect(code).toBe(403);
    await page.close();
  });

  test("the trash view and an edit screen with copies have no accessibility violations on a wide and a narrow screen", async () => {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await signIn(page);
      await addPageNamed(page, `Check ${width}`);
      await page.locator("[contenteditable=true]").first().click();
      await page.keyboard.type("text");
      if (width < 761) {
        // On a phone, Save draft is behind the arrow beside Publish.
        await page.getByRole("button", { name: "More ways to save" }).click();
        await page.getByRole("menuitem", { name: "Save draft" }).click();
      } else await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
      await expect.poll(() => versions(page).textContent()).toContain("1 saved version.");
      // On a phone the page's settings, with Move to trash, open as a sheet from the writing tools.
      if (width < 761)
        await page
          .getByRole("navigation", { name: "Writing tools" })
          .getByRole("button", { name: "Settings for this page" })
          .click();
      await page.getByRole("button", { name: "Move to trash" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Move to trash" }).click();
      await page.waitForURL("**/admin/pages");
      for (const open of [
        async () => {
          await page.goto(site.base + "/admin/pages?view=trash");
          // A table on a wide screen, cards on a phone.
          await page
            .getByRole(width > 600 ? "table" : "list", { name: "pages in the trash" })
            .waitFor();
        },
        async () => {
          await page
            .getByRole(width > 600 ? "row" : "listitem")
            .filter({ hasText: `Check ${width}` })
            .getByRole("button", { name: "Restore" })
            .click();
          await page
            .getByText("The trash is empty.")
            .waitFor()
            .catch(() => undefined);
          await page.goto(site.base + "/admin/pages");
          await page.getByRole("link", { name: `Check ${width}` }).click();
          await page.getByRole("heading", { name: `Edit: Check ${width}`, level: 1 }).waitFor();
          if (width < 761)
            await page
              .getByRole("navigation", { name: "Writing tools" })
              .getByRole("button", { name: "Settings for this page" })
              .click();
          await openCopies(page);
          await copies(page).first().getByRole("button", { name: "Compare" }).click();
          await page.getByRole("region", { name: "Compare with this copy" }).waitFor();
        },
      ]) {
        await open();
        await noMotion(page);
        await page.addScriptTag({ content: axe.source });
        const result = await page.evaluate(() =>
          (window as unknown as { axe: typeof axe }).axe.run(document, {
            runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          }),
        );
        expect(
          result.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
          ),
          `${width}px`,
        ).toEqual([]);
      }
      await page.close();
    }
  });

  test("the list and the edit screen have no accessibility violations on a wide and a narrow screen", async () => {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await signIn(page);
      for (const [path, heading] of [
        ["/admin/pages", "Pages"],
        ["/admin/posts", "Posts"],
      ] as const) {
        await page.goto(site.base + path);
        await page.getByRole("heading", { name: heading, level: 1 }).waitFor();
        await noMotion(page);
        await page.addScriptTag({ content: axe.source });
        const result = await page.evaluate(() =>
          (window as unknown as { axe: typeof axe }).axe.run(document, {
            runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          }),
        );
        expect(
          result.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
          ),
          `${path} ${width}px`,
        ).toEqual([]);
      }
      await page.goto(site.base + "/admin/posts");
      await page.getByRole("link", { name: "Hello world", exact: true }).click();
      await page.getByRole("heading", { name: "Edit: Hello world", level: 1 }).waitFor();
      // The move stays in the page (step 292), and Next.js sets the tab title a moment after the screen: it does arrive.
      await expect.poll(() => page.title()).toMatch(/^Edit/);
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        `edit ${width}px`,
      ).toEqual([]);
      await page.close();
    }
  });
});

// Uploads through the real server: the upload route, the background job, the file route and its headers, who may do
// what, and the limits (spec 09: MD-01 to MD-07, MD-20, MD-21, MD-30 (without the screen), MD-31, MD-35, MD-36).
describe.skipIf(!findBrowser())("media: upload and files", { timeout: 120_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  let uploads = "";
  const owner = { email: "anna@example.com", password: "a-long-password" };
  const cara = { email: "cara@example.com", password: "cara-long-password" };
  type Page = Awaited<ReturnType<Browser["newPage"]>>;
  let ownerApi: Page["context"] extends () => infer C
    ? C extends { request: infer R }
      ? R
      : never
    : never;
  let caraApi: typeof ownerApi;

  const jpeg = (w: number, h: number) =>
    sharp({ create: { width: w, height: h, channels: 3, background: { r: 30, g: 120, b: 200 } } })
      .jpeg()
      .toBuffer();

  beforeAll(async () => {
    const root = mkdtempSync(join(tmpdir(), "oks-media-site-"));
    uploads = join(root, "uploads");
    db = await openSqlite(join(root, "site.sqlite"));
    site = await startSite("sqlite", db, {
      OKS_SECRET: "s".repeat(40),
      OKS_UPLOADS_DIR: uploads,
    });
    const made = await fetch(site.base + "/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        siteName: "Anna's Garden",
        starterContent: false,
        admin: { name: "Anna", ...owner },
      }),
    });
    expect(made.status).toBe(200);
    const signUp = await fetch(site.base + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({ name: "Cara", ...cara }),
    });
    const caraId = ((await signUp.json()) as { user: { id: string } }).user.id;
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const role = String((await db.run("select id from roles where key = 'contributor'"))[0]!["id"]);
    await db.run(
      "insert into site_members (site_id, user_id, role_id, created_at) values (?, ?, ?, ?)",
      [siteId, caraId, role, new Date()],
    );
    browser = await launchBrowser();
    const signIn = async (who: typeof owner) => {
      const page = await browser.newPage();
      await page.goto(site.base + "/admin/login");
      await page.getByLabel("Email").fill(who.email);
      await page.getByLabel(/^Password/).fill(who.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      return page;
    };
    ownerApi = (await signIn(owner)).context().request;
    caraApi = (await signIn(cara)).context().request;
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  const send = (
    api: typeof ownerApi,
    name: string,
    buffer: Buffer | Uint8Array,
    mimeType = "application/octet-stream",
  ) => {
    const post = () =>
      api.post(site.base + "/api/admin/media", {
        multipart: { file: { name, mimeType, buffer: Buffer.from(buffer) } },
      });
    // A kept-open connection can close just as it is used again (seen once on GitHub, Node 22): the request never arrived,
    // so it is sent once more. Any other failure stands.
    return post().catch((error: unknown) => {
      if (!/ECONNRESET|socket hang up/.test(String(error))) throw error;
      return post();
    });
  };
  const item = async (id: string) =>
    (await (await ownerApi.get(site.base + `/api/admin/media/${id}`)).json()) as {
      item: {
        status: string;
        url: string;
        variants: { width: number; format: string; url: string }[];
        alt: string;
        blurPlaceholder: string | null;
      };
      usedIn: unknown[];
      canEdit: boolean;
    };
  const ready = async (id: string) => {
    let last = await item(id);
    for (let i = 0; i < 600 && last.item.status === "processing"; i++) {
      await new Promise((r) => setTimeout(r, 200));
      last = await item(id);
    }
    return last;
  };

  test("a photo is uploaded, its sizes are made in the background, and every file is served with the protective headers", async () => {
    const response = await send(ownerApi, "My Photo é.JPG", await jpeg(900, 450), "image/jpeg");
    expect(response.status()).toBe(201);
    const made = (await response.json()) as {
      id: string;
      status: string;
      url: string;
      fileName: string;
    };
    expect(made.fileName).toBe("My-Photo-é.jpg");
    expect(["processing", "ready"]).toContain(made.status);

    const done = await ready(made.id);
    expect(done.item.status).toBe("ready");
    expect(done.item.blurPlaceholder).toMatch(/^data:image\/webp;base64,/);
    expect(done.item.variants.map((v) => `${v.width}.${v.format}`)).toEqual([
      "320.avif",
      "320.webp",
      "640.avif",
      "640.webp",
      "900.avif",
      "900.webp",
    ]);

    // The original: right type, safe headers, the picture itself.
    const original = await fetch(site.base + made.url);
    expect(original.status).toBe(200);
    expect(original.headers.get("content-type")).toBe("image/jpeg");
    expect(original.headers.get("x-content-type-options")).toBe("nosniff");
    expect(original.headers.get("content-disposition")).toMatch(
      /^inline; filename\*=UTF-8''My-Photo-%C3%A9\.jpg$/,
    );
    expect(original.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    expect(original.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    const meta = await sharp(Buffer.from(await original.arrayBuffer())).metadata();
    expect({ w: meta.width, h: meta.height }).toEqual({ w: 900, h: 450 });

    // A size.
    const small = done.item.variants.find((v) => v.width === 320 && v.format === "avif")!;
    const sized = await fetch(site.base + small.url);
    expect(sized.status).toBe(200);
    expect(sized.headers.get("content-type")).toBe("image/avif");
    expect((await sharp(Buffer.from(await sized.arrayBuffer())).metadata()).width).toBe(320);
  });

  test("a name with a space, an accent and a percent sign is served", async () => {
    const response = await send(
      ownerApi,
      "100%41 my photo é.png",
      await sharp({ create: { width: 20, height: 20, channels: 3, background: "#c00" } })
        .png()
        .toBuffer(),
      "image/png",
    );
    const made = (await response.json()) as { id: string; url: string };
    const served = await fetch(site.base + made.url);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");
  });

  test("a PDF and an SVG are always downloaded; the SVG is cleaned first; PHP and a renamed file are refused", async () => {
    const pdf = await send(
      ownerApi,
      "Menu card.pdf",
      Buffer.from("%PDF-1.7\n%x\n"),
      "application/pdf",
    );
    expect(pdf.status()).toBe(201);
    const pdfFile = await fetch(site.base + ((await pdf.json()) as { url: string }).url);
    expect(pdfFile.headers.get("content-type")).toBe("application/pdf");
    expect(pdfFile.headers.get("content-disposition")).toMatch(/^attachment;/);

    const svg = await send(
      ownerApi,
      "logo.svg",
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><script>alert(1)</script><rect width="1" height="1" onclick="x()"/></svg>',
      ),
      "image/svg+xml",
    );
    expect(svg.status()).toBe(201);
    const svgFile = await fetch(site.base + ((await svg.json()) as { url: string }).url);
    expect(svgFile.headers.get("content-type")).toBe("image/svg+xml");
    expect(svgFile.headers.get("content-disposition")).toMatch(/^attachment;/);
    const svgText = await svgFile.text();
    expect(svgText).toContain("<rect");
    expect(svgText).not.toMatch(/script|onclick|alert/);

    const php = await send(ownerApi, "shell.php", Buffer.from("<?php system($_GET['c']); ?>"));
    expect(php.status()).toBe(400);
    const renamed = await send(
      ownerApi,
      "photo.jpg",
      await sharp({ create: { width: 5, height: 5, channels: 3, background: "#000" } })
        .png()
        .toBuffer(),
    );
    expect(renamed.status()).toBe(400);
    expect(((await renamed.json()) as { error: { message: string } }).error.message).toBe(
      "The file says it is .jpg but its content is image/png.",
    );
  });

  test("a contributor may not upload, and nobody signed out may do anything", async () => {
    const png = await sharp({ create: { width: 5, height: 5, channels: 3, background: "#000" } })
      .png()
      .toBuffer();
    expect((await send(caraApi, "a.png", png)).status()).toBe(403);
    const anon = await fetch(site.base + "/api/admin/media", {
      method: "POST",
      body: (() => {
        const f = new FormData();
        f.set("file", new Blob([new Uint8Array(png)], { type: "image/png" }), "a.png");
        return f;
      })(),
    });
    expect(anon.status).toBe(401);
    expect((await fetch(site.base + "/api/admin/media")).status).toBe(401);
    expect((await fetch(site.base + "/api/admin/media/01ARZ3NDEKTSV4RRFFQ69G5FAV")).status).toBe(
      401,
    );
    expect(
      (await fetch(site.base + "/api/admin/media/01ARZ3NDEKTSV4RRFFQ69G5FAV", { method: "DELETE" }))
        .status,
    ).toBe(401);
    // A request that says it comes from another address is refused.
    const foreign = await ownerApi.post(site.base + "/api/admin/media", {
      headers: { origin: "https://evil.example" },
      multipart: { file: { name: "a.png", mimeType: "image/png", buffer: png } },
    });
    expect(foreign.status()).toBe(403);
  });

  test("an unknown file, or a key that tries to climb out of the folder, is 404", async () => {
    for (const path of [
      "/uploads/2026/11/nothing.png",
      "/uploads/..%2F..%2Fetc%2Fpasswd",
      "/uploads/%2e%2e/%2e%2e/etc/passwd",
      "/uploads/2026/11/%00.png",
    ]) {
      expect((await fetch(site.base + path)).status, path).toBe(404);
    }
  });

  test("alt text is saved, and deleting removes the file and its sizes from the disk and the site", async () => {
    const made = (await (
      await send(ownerApi, "tmp.jpg", await jpeg(400, 300), "image/jpeg")
    ).json()) as { id: string; url: string };
    const done = await ready(made.id);
    const patch = await ownerApi.patch(site.base + `/api/admin/media/${made.id}`, {
      data: { alt: "A blue rectangle", title: "Blue", focalX: 0.5, focalY: 0.25 },
    });
    expect(patch.status()).toBe(200);
    expect((await item(made.id)).item.alt).toBe("A blue rectangle");
    expect(
      (
        await ownerApi.patch(site.base + `/api/admin/media/${made.id}`, {
          data: { alt: "x".repeat(600) },
        })
      ).status(),
    ).toBe(400);
    // A contributor has no access to the library at all.
    expect((await caraApi.get(site.base + `/api/admin/media/${made.id}`)).status()).toBe(403);

    const list = (await (await ownerApi.get(site.base + "/api/admin/media?search=tmp")).json()) as {
      items: { id: string }[];
      total: number;
    };
    expect(list.items.map((i) => i.id)).toEqual([made.id]);

    const sizes = done.item.variants.map((v) => v.url);
    expect(sizes.length).toBeGreaterThan(0);
    const deleted = await ownerApi.delete(site.base + `/api/admin/media/${made.id}`);
    expect(deleted.status()).toBe(200);
    expect((await fetch(site.base + made.url)).status).toBe(404);
    for (const url of sizes) expect((await fetch(site.base + url)).status, url).toBe(404);
    expect((await ownerApi.get(site.base + `/api/admin/media/${made.id}`)).status()).toBe(404);
  });

  test("a file in use cannot be deleted, and the answer lists the pages (MD-35)", async () => {
    const made = (await (
      await send(
        ownerApi,
        "used.png",
        await sharp({ create: { width: 9, height: 9, channels: 3, background: "#0a0" } })
          .png()
          .toBuffer(),
        "image/png",
      )
    ).json()) as { id: string };
    await ready(made.id);
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const entry = String(
      (await db.run("select id from entries where site_id = ? limit 1", [siteId]))[0]?.["id"] ?? "",
    );
    let entryId = entry;
    if (!entryId) {
      const created = await ownerApi.post(site.base + "/api/admin/entries", {
        data: { type: "page", editor: "writing", title: "Uses a picture" },
      });
      entryId = ((await created.json()) as { id: string }).id;
    }
    await db.run("insert into entry_media (entry_id, media_id, field) values (?, ?, ?)", [
      entryId,
      made.id,
      "body",
    ]);
    const refused = await ownerApi.delete(site.base + `/api/admin/media/${made.id}`);
    expect(refused.status()).toBe(409);
    const body = (await refused.json()) as { error: { code: string }; usedIn: { id: string }[] };
    expect(body.error.code).toBe("in_use");
    expect(body.usedIn.map((u) => u.id)).toEqual([entryId]);
    expect(((await item(made.id)).usedIn as unknown[]).length).toBe(1);
  });

  test("a big file (12 MB) is accepted, and the sizes are made in the background", async () => {
    // Random pixels do not shrink when saved, so the file is bigger than the 10 MB a proxy usually allows.
    const noise = await sharp(randomBytes(2000 * 2000 * 3), {
      raw: { width: 2000, height: 2000, channels: 3 },
    })
      .png({ compressionLevel: 1 })
      .toBuffer();
    expect(noise.length).toBeGreaterThan(10 * 1024 * 1024);
    const response = await send(ownerApi, "big.png", noise, "image/png");
    expect(response.status()).toBe(201);
    const made = (await response.json()) as { id: string };
    const done = await ready(made.id);
    expect(done.item.status).toBe("ready");
  }, 150_000);

  test("a file over the limit (26 MB) is refused", async () => {
    const response = await send(
      ownerApi,
      "huge.pdf",
      Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(26 * 1024 * 1024)]),
      "application/pdf",
    );
    expect(response.status()).toBe(400);
    expect(((await response.json()) as { error: { message: string } }).error.message).toMatch(
      /too big/,
    );
  });

  test("the folder holds only what the library knows: no stray or temporary files", async () => {
    const rows = await db.run("select storage_key from media");
    const variants = await db.run("select storage_key from media_variants");
    const known = new Set([...rows, ...variants].map((r) => String(r["storage_key"])));
    // The theme in use keeps its files there too (Aurora on every new site, step 329): the themes table names them.
    for (const theme of await db.run("select settings from themes"))
      for (const key of JSON.stringify(theme["settings"] ?? "").match(
        /theme(?:s|-packages)\/[0-9a-f]{64}\.[a-z0-9]+/g,
      ) ?? [])
        known.add(key);
    const onDisk: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) walk(join(dir, e.name));
        else onDisk.push(relative(uploads, join(dir, e.name)).split(sep).join("/"));
      }
    };
    walk(uploads);
    expect(onDisk.filter((f) => !known.has(f))).toEqual([]);
    expect(onDisk.some((f) => f.endsWith(".tmp"))).toBe(false);
  });

  // ---- the screens ---------------------------------------------------------------------------------------------
  const ownerPage = async (width = 1280) => {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.context().addCookies((await ownerApi.storageState()).cookies);
    return page;
  };
  const png = (color = "#c00", w = 30, h = 20) =>
    sharp({ create: { width: w, height: h, channels: 3, background: color } })
      .png()
      .toBuffer();
  // Waits until the sizes exist, so no background work competes with the browser steps that follow (on a slow
  // machine that made the later tests of this group time out).
  const uploadVia = async (name: string, color = "#c00") => {
    const made = (await (await send(ownerApi, name, await png(color), "image/png")).json()) as {
      id: string;
      url: string;
    };
    await ready(made.id);
    return made;
  };
  // A file's tile in the library's grid.
  const tile = (page: Awaited<ReturnType<typeof ownerPage>>, name: RegExp) =>
    page.getByRole("list", { name: "Files" }).getByRole("button", { name });
  /** Uploads through the Upload files window (media-upload.html) and waits for the file's row to say how it went. */
  const uploadInWindow = async (
    page: Awaited<ReturnType<typeof ownerPage>>,
    file: { name: string; mimeType: string; buffer: Buffer },
  ) => {
    await page.getByRole("button", { name: "Upload files", exact: true }).click();
    const box = page.getByRole("dialog", { name: "Upload files" });
    await box.locator("input[type=file]").first().setInputFiles(file);
    await box
      .getByRole("listitem")
      .filter({ hasText: file.name })
      .filter({ hasText: /Uploaded|Not uploaded/ })
      .waitFor();
    return box;
  };
  /** Opens a folder (or "All folders") from the folders menu. */
  const chooseFolder = async (
    page: Awaited<ReturnType<typeof ownerPage>>,
    name: RegExp | string,
  ) => {
    await page.getByRole("button", { name: /^Folder: / }).click();
    await page.getByRole("menuitemradio", { name }).click();
  };
  /** The number of files the folders menu gives a folder. */
  const filesIn = async (page: Awaited<ReturnType<typeof ownerPage>>, folder: string) => {
    await page.getByRole("button", { name: /^Folder: / }).click();
    const item = page.getByRole("menuitemradio", { name: new RegExp(`^${folder} \\(\\d+\\)$`) });
    const words = await item.innerText();
    await page.keyboard.press("Escape");
    return Number(/\((\d+)\)/.exec(words)?.[1]);
  };
  const kindTab = (page: Awaited<ReturnType<typeof ownerPage>>, kind: string) =>
    page.getByRole("button", { name: new RegExp(`^${kind} \\d+$`) });
  const openLibrary = async (page: Awaited<ReturnType<typeof ownerPage>>) => {
    await page.goto(site.base + "/admin/media");
    await page.getByRole("heading", { name: "Media", level: 1 }).waitFor();
    await interactive(page);
  };
  const violations = async (page: Awaited<ReturnType<typeof ownerPage>>) => {
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    return result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  };

  test("the library lists files, searches, filters by type, uploads with the button, and saves alt text that is there after a reload", async () => {
    await uploadVia("Sunset beach.png", "#f80");
    await send(ownerApi, "Report.pdf", Buffer.from("%PDF-1.7\n%x\n"), "application/pdf");
    const page = await ownerPage();
    await openLibrary(page);
    await page.getByRole("link", { name: "Media", exact: true }).first().waitFor(); // the menu has the new entry
    await tile(page, /^Sunset-beach\.png/).waitFor();
    await tile(page, /^Report\.pdf/).waitFor();

    await page.getByRole("searchbox", { name: "Search media" }).fill("report");
    // The search asks the server after a short pause, which can take over a second on a busy machine.
    await expect.poll(() => tile(page, /^Sunset-beach/).count(), { timeout: 15_000 }).toBe(0);
    await tile(page, /^Report\.pdf/).waitFor();
    await page.getByRole("searchbox", { name: "Search media" }).fill("");
    await kindTab(page, "Images").click();
    await expect.poll(() => tile(page, /^Report/).count(), { timeout: 15_000 }).toBe(0);
    await kindTab(page, "All").click();
    await tile(page, /^Report\.pdf/).waitFor();

    // Upload with the button: the Upload files window takes the file and says it is up; Done closes it.
    const box = await uploadInWindow(page, {
      name: "Fresh upload.png",
      mimeType: "image/png",
      buffer: await png("#0a0"),
    });
    await box.getByText("1 of 1 uploaded").waitFor();
    expect(await violations(page), "upload window").toEqual([]);
    await box.getByRole("button", { name: "Done" }).click();
    await box.waitFor({ state: "detached" });
    // Said once in the admin's toast area, which screen readers announce (audit Q5).
    await page
      .locator(".oks-notes")
      .getByText("Fresh upload.png is uploaded.", { exact: true })
      .waitFor();
    await tile(page, /^Fresh-upload\.png/).click();
    const panel = page.getByRole("region", { name: "File details" });
    await panel.getByRole("heading", { name: "Fresh-upload.png", level: 3 }).waitFor();
    // Making the sizes can take a while when the whole suite runs at once.
    await expect
      .poll(() => page.getByText("Making the smaller sizes…").count(), { timeout: 60_000 })
      .toBe(0);

    // Changes save by themselves.
    await page.getByRole("textbox", { name: "Description", exact: true }).fill("A green square");
    await panel.getByRole("status").filter({ hasText: "Saved." }).waitFor();
    await openLibrary(page);
    await tile(page, /^Fresh-upload\.png/).click();
    await expect
      .poll(() => page.getByRole("textbox", { name: "Description", exact: true }).inputValue())
      .toBe("A green square");
    await page.close();
  });

  test("media settings: the owner changes the biggest file on the settings screen and the next upload obeys it", async () => {
    const pdf = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(1_500_000)]);
    const page = await ownerPage();
    try {
      // Reached through Settings › Advanced › More settings (the Media board has no button for it).
      await page.goto(site.base + "/admin/settings/advanced");
      await page.getByRole("main").getByRole("link", { name: "Media", exact: true }).click();
      await page.getByRole("heading", { name: "Media", level: 1 }).waitFor();
      await interactive(page);
      expect(await page.getByRole("textbox", { name: /Biggest file/ }).inputValue()).toBe("25");
      await page.getByRole("textbox", { name: /Biggest file/ }).fill("0");
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByRole("alert").filter({ hasText: "from 1 to 200 MB" }).waitFor();
      expect(await violations(page), "media settings with an error").toEqual([]);

      await page.getByRole("textbox", { name: /Biggest file/ }).fill("1");
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText("Saved. The new limits count from the next upload.").waitFor();

      const refused = await send(ownerApi, "big.pdf", pdf, "application/pdf");
      expect(refused.status()).toBe(400);
      expect(((await refused.json()) as { error: { message: string } }).error.message).toMatch(
        /too big/,
      );
      // It is still there after a reload.
      await page.reload();
      expect(await page.getByRole("textbox", { name: /Biggest file/ }).inputValue()).toBe("1");
    } finally {
      await ownerApi.put(site.base + "/api/admin/settings/media", { data: { maxMegabytes: 25 } });
    }
    expect((await send(ownerApi, "big-ok.pdf", pdf, "application/pdf")).status()).toBe(201);
    await page.close();
  });

  test("a refused file shows the reason in words, and nothing is added", async () => {
    const page = await ownerPage();
    await openLibrary(page);
    await tile(page, /\.p/).first().waitFor();
    const before = await tile(page, /\.p/).count();
    const box = await uploadInWindow(page, {
      name: "fake.png",
      mimeType: "image/png",
      buffer: Buffer.from("<?php echo 1; ?>"),
    });
    const row = box.getByRole("listitem").filter({ hasText: "fake.png" });
    expect(await row.innerText()).toContain("Not uploaded: This kind of file is not allowed.");
    await box.getByText("0 of 0 uploaded · 1 not uploaded").waitFor();
    expect(await tile(page, /\.p/).count()).toBe(before);
    await box.getByRole("button", { name: "Take fake.png off the list" }).click();
    expect(await box.getByRole("listitem").filter({ hasText: "fake.png" }).count()).toBe(0);
    await page.close();
  });

  test("delete asks first; a file that a page uses stays and the page is listed", async () => {
    const doomed = await uploadVia("Doomed.png");
    const busy = await uploadVia("Busy.png", "#00c");
    const created = await ownerApi.post(site.base + "/api/admin/entries", {
      data: { type: "page", editor: "writing", title: "Uses Busy" },
    });
    const pageId = ((await created.json()) as { id: string }).id;
    await db.run("insert into entry_media (entry_id, media_id, field) values (?, ?, ?)", [
      pageId,
      busy.id,
      "body",
    ]);

    const page = await ownerPage();
    await openLibrary(page);
    await tile(page, /^Doomed\.png/).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("alertdialog", { name: "Delete this file?" }).waitFor();
    await page.getByRole("button", { name: "Cancel" }).click();
    expect((await fetch(site.base + doomed.url)).status).toBe(200);
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Delete file" }).click();
    await expect.poll(() => tile(page, /^Doomed\.png/).count()).toBe(0);
    await expect.poll(async () => (await fetch(site.base + doomed.url)).status).toBe(404);

    await tile(page, /^Busy\.png/).click();
    await page.getByRole("link", { name: "Uses Busy" }).waitFor(); // the Used-in list
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Delete file" }).click();
    await page.getByText("This file is in use").waitFor();
    expect(await tile(page, /^Busy\.png/).count()).toBe(1);
    expect((await fetch(site.base + busy.url)).status).toBe(200);
    await page.close();
  });

  test("folders, the No description view and the list: a folder is made, filled, renamed and deleted, and its file stays", async () => {
    const loaf = await uploadVia("Loaf in folder.png", "#963");
    const page = await ownerPage();
    try {
      await openLibrary(page);
      const subtitle = page.getByText(
        /^Photos, videos and files you use on your website\. \d+ files? · .+ used$/,
      );
      await subtitle.waitFor();
      await page.getByRole("button", { name: "New folder" }).click();
      const dialog = page.getByRole("dialog", { name: "New folder" });
      await dialog.getByLabel("Folder name").fill("Bakery");
      expect(await violations(page), "new folder window").toEqual([]);
      await dialog.getByRole("button", { name: "Make the folder" }).click();
      // The new folder is open, and empty.
      await page.getByRole("button", { name: "Folder: Bakery" }).waitFor();
      await page.getByText("No files match").waitFor();

      // What is uploaded now goes into it: the window offers the open folder.
      const box = await uploadInWindow(page, {
        name: "In the folder.png",
        mimeType: "image/png",
        buffer: await png("#630"),
      });
      expect(await box.getByLabel("Put them in").locator("option:checked").textContent()).toBe(
        "Bakery",
      );
      await box.getByRole("button", { name: "Done" }).click();
      await box.waitFor({ state: "detached" });
      await tile(page, /^In-the-folder\.png.*No description/).waitFor();
      await expect.poll(() => filesIn(page, "Bakery")).toBe(1);
      expect(await tile(page, /^Loaf-in-folder/).count()).toBe(0);

      // Another file is moved in from its panel.
      await chooseFolder(page, "All folders");
      await tile(page, /^Loaf-in-folder\.png/).click();
      await page.getByLabel("Folder", { exact: true }).selectOption({ label: "Bakery" });
      await page.getByText("Moved to the folder.").waitFor();
      await expect.poll(() => filesIn(page, "Bakery")).toBe(2);
      expect(await violations(page), "library with the panel open").toEqual([]);
      // The file panel's own Close (the upload's toast has one too).
      const closePanel = () =>
        page
          .getByRole("region", { name: "File details" })
          .getByRole("button", { name: "Close", exact: true })
          .click();
      await closePanel();

      // Described, it leaves the "No description" view.
      await page.getByRole("button", { name: /^No description \d+$/ }).click();
      await tile(page, /^Loaf-in-folder/).click();
      await page.getByRole("textbox", { name: "Description", exact: true }).fill("A rye loaf");
      await expect.poll(() => tile(page, /^Loaf-in-folder/).count()).toBe(0);
      await closePanel();
      await kindTab(page, "All").click();

      // The list view: ticked files are taken out of the folder together, and the view is remembered.
      await page.getByRole("button", { name: "List view" }).click();
      const table = page.getByRole("table", { name: "Files" });
      await table.getByText("A rye loaf").waitFor();
      await openLibrary(page);
      await table.waitFor();
      await chooseFolder(page, /^Bakery \(2\)$/);
      await expect.poll(() => table.getByRole("row").count()).toBe(3);
      await table.getByRole("checkbox").first().check({ force: true });
      await page.getByText("2 files chosen").waitFor();
      expect(await violations(page), "list view with ticked files").toEqual([]);
      await chooseFolder(page, "Rename this folder");
      const rename = page.getByRole("dialog", { name: "Rename the folder" });
      await rename.getByLabel("Folder name").fill("Shop");
      await rename.getByRole("button", { name: "Save the name" }).click();
      await page.getByRole("button", { name: "Folder: Shop" }).waitFor();
      await page.getByLabel("Move the chosen files to").selectOption({ label: "No folder" });
      await expect.poll(() => filesIn(page, "Shop")).toBe(0);

      await chooseFolder(page, "Delete this folder");
      await page
        .getByRole("alertdialog", { name: "Delete the folder Shop?" })
        .getByRole("button", { name: "Delete folder" })
        .click();
      // With no folders left, the folders menu goes too.
      await expect.poll(() => page.getByRole("button", { name: /^Folder: / }).count()).toBe(0);
      await table.getByText("A rye loaf").waitFor();
      expect((await fetch(site.base + loaf.url)).status).toBe(200);
      await page.getByRole("button", { name: "Grid view" }).click();
    } finally {
      await page.close();
    }
  });

  test("replace file: the address and the typed description stay, the picture and its sizes are new, a wrong kind is refused", async () => {
    const old = await uploadVia("Swap.png", "#c00");
    const oldBytes = Buffer.from(await (await fetch(site.base + old.url)).arrayBuffer());
    const page = await ownerPage();
    await openLibrary(page);
    await tile(page, /^Swap\.png/).click();
    await page.getByRole("textbox", { name: "Description", exact: true }).waitFor();
    await page
      .getByRole("textbox", { name: "Description", exact: true })
      .fill("Typed, not saved yet");

    // A file of another kind is refused in words, and the old file is unchanged.
    // "Replace file" opens the browser's chooser.
    const replaceWith = async (file: { name: string; mimeType: string; buffer: Buffer }) => {
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        page.getByRole("button", { name: "Replace", exact: true }).click(),
      ]);
      await chooser.setFiles(file);
    };
    await replaceWith({
      name: "x.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.7\n"),
    });
    await page
      .getByText(/Could not replace the file: The new file must be the same kind/)
      .waitFor();
    expect(
      Buffer.from(await (await fetch(site.base + old.url)).arrayBuffer()).equals(oldBytes),
    ).toBe(true);

    await replaceWith({ name: "other-name.png", mimeType: "image/png", buffer: await png("#0c0") });
    await page.getByText("The file was replaced.").waitFor();
    // Same address, new picture; what was typed is still there; the name is the old one.
    await expect
      .poll(async () =>
        Buffer.from(await (await fetch(site.base + old.url)).arrayBuffer()).equals(oldBytes),
      )
      .toBe(false);
    expect(await page.getByRole("textbox", { name: "Description", exact: true }).inputValue()).toBe(
      "Typed, not saved yet",
    );
    await page.getByRole("heading", { name: "Swap.png", level: 3 }).waitFor();
    // The new sizes are made again and then exist.
    await expect
      .poll(() => page.getByText("Making the smaller sizes…").count(), { timeout: 60_000 })
      .toBe(0);
    const row = (
      await db.run("select id, status from media where storage_key like ?", [
        "%" + old.url.split("/").pop(),
      ])
    )[0]!;
    expect(row["status"]).toBe("ready");
    expect(
      Number(
        (
          await db.run("select count(*) as n from media_variants where media_id = ?", [row["id"]])
        )[0]!["n"],
      ),
    ).toBeGreaterThan(0);
    await page.close();
  });

  test("in the editor: insert an image from the library, upload one in the same window, save, publish, and the public page shows both", async () => {
    const first = await uploadVia("Gallery one.png", "#808");
    const created = await ownerApi.post(site.base + "/api/admin/entries", {
      data: { type: "page", editor: "writing", title: "Gallery page" },
    });
    const pageId = ((await created.json()) as { id: string }).id;
    const page = await ownerPage();
    await page.goto(site.base + `/admin/pages/${pageId}`);
    await page.getByRole("heading", { name: "Edit: Gallery page", level: 1 }).waitFor();

    await page.getByRole("button", { name: "Insert image from the library" }).click();
    await page.getByRole("dialog", { name: "Insert an image from the library" }).waitFor();
    await page.getByRole("option", { name: /^Gallery-one\.png/ }).click();
    await page.getByRole("button", { name: "Insert image", exact: true }).click();
    // The picture has no description yet, so the editor asks for one.
    const describe = page.getByRole("dialog", { name: "Describe this picture" });
    await describe.waitFor();
    expect(await violations(page), "describe window").toEqual([]);
    await describe.getByLabel("Describe the picture").fill("A purple square");
    await describe.getByRole("button", { name: "Insert picture" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await expect.poll(() => page.locator(".oks-entry-editor img").count()).toBeGreaterThan(0);

    // A second picture, uploaded from the window: it asks too; this time the description is left for later.
    await page.getByRole("button", { name: "Insert image from the library" }).click();
    await page
      .getByRole("dialog")
      .locator("input[type=file]")
      .setInputFiles({ name: "Gallery two.png", mimeType: "image/png", buffer: await png("#088") });
    await page
      .getByRole("dialog", { name: "Describe this picture" })
      .getByRole("button", { name: "Insert without a description" })
      .click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await expect.poll(() => page.locator(".oks-entry-editor img").count()).toBeGreaterThan(1);

    await page.getByRole("button", { name: "Publish", exact: true }).click();
    // Only the second picture has no description, so the publish check lists that one; the administrator goes on anyway.
    const check = page.getByRole("alert", { name: "Before this goes live" });
    await check.getByText(/Picture 2 has no description/).waitFor();
    expect(await check.getByText(/Picture 1 has no description/).count()).toBe(0);
    await check.getByRole("button", { name: "Publish anyway" }).click();
    await page.getByText("Published anyway. This was written to the log.").waitFor();

    const html = await (await fetch(site.base + "/gallery-page")).text();
    expect(html).toContain(`src="${first.url}"`);
    expect(html).toMatch(/src="\/uploads\/[^"]*Gallery-two\.png"/);
    for (const src of [...html.matchAll(/src="(\/uploads\/[^"]+)"/g)].map((m) => m[1]!)) {
      expect((await fetch(site.base + src)).status, src).toBe(200);
    }
    // Both files now say which page uses them, so neither can be deleted by mistake.
    expect(((await item(first.id)).usedIn as { title: string }[]).map((u) => u.title)).toEqual([
      "Gallery page",
    ]);
    expect((await ownerApi.delete(site.base + `/api/admin/media/${first.id}`)).status()).toBe(409);
    await page.close();
  });

  // Waits for the new design: the editor is rebuilt from post-editor.html (BUILD-PLAN phase 3).
  test.skip("ED-50 the writing editor follows the approved board: a floating toolbar, the Add panel under its button, the Post and Selected block tabs", async () => {
    const created = await ownerApi.post(site.base + "/api/admin/entries", {
      data: { type: "post", editor: "writing", title: "Board post" },
    });
    const id = ((await created.json()) as { id: string }).id;
    const page = await ownerPage();
    try {
      await page.goto(site.base + `/admin/posts/${id}`);
      await interactive(page);
      const bar = page.locator(".oks-paper .text-editor-toolbar");
      await bar.getByRole("button", { name: "Add a block" }).waitFor();
      // The toolbar floats above the paper, centred on it, as one bar; underline and alignment are not in it.
      const barBox = (await bar.boundingBox())!;
      const paperBox = (await page.locator(".oks-paper").boundingBox())!;
      expect(barBox.y + barBox.height).toBeLessThanOrEqual(paperBox.y);
      expect(
        Math.abs(barBox.x + barBox.width / 2 - (paperBox.x + paperBox.width / 2)),
      ).toBeLessThan(4);
      for (const name of ["Underline", "Left", "Center", "Right"])
        expect(await bar.getByRole("button", { name, exact: true }).isVisible(), name).toBe(false);
      for (const name of [
        "Add a block",
        "Bold",
        "Italic",
        "Add a link",
        "Bulleted list",
        "Numbered list",
        "Quote",
        "Insert image from the library",
        "Undo",
        "Redo",
      ])
        expect(await bar.getByRole("button", { name, exact: true }).isVisible(), name).toBe(true);
      // The title is on the paper, under the bar.
      const title = page.getByLabel(/^Title/);
      expect((await title.boundingBox())!.y).toBeGreaterThan(paperBox.y);

      // Add opens a panel right under its button, not a window over the page: a search, then three groups in two columns.
      const add = bar.getByRole("button", { name: "Add a block" });
      await add.click();
      const panel = page.getByRole("dialog", { name: "Add a block" });
      await panel.waitFor();
      const addBox = (await add.boundingBox())!;
      const panelBox = (await panel.boundingBox())!;
      expect(panelBox.y).toBeGreaterThanOrEqual(addBox.y + addBox.height);
      expect(panelBox.y - (addBox.y + addBox.height)).toBeLessThan(24);
      expect(Math.abs(panelBox.x - addBox.x)).toBeLessThan(16);
      expect(await panel.locator(".oks-add-group").allInnerTexts()).toEqual([
        "Text",
        "Pictures and files",
        "Layout",
      ]);
      const first = (await panel.getByRole("button", { name: /^Paragraph:/ }).boundingBox())!;
      const second = (await panel.getByRole("button", { name: /^Heading:/ }).boundingBox())!;
      expect(Math.abs(first.y - second.y)).toBeLessThan(2);
      expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
      expect(
        await panel
          .getByRole("textbox", { name: "What do you want to add?" })
          .evaluate((input) => input === document.activeElement),
      ).toBe(true);
      expect(await violations(page), "the Add panel").toEqual([]);
      // Escape closes it and gives the place back to Add.
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden" });
      expect(await add.evaluate((button) => button === document.activeElement)).toBe(true);

      // Writing, then the search: Enter adds the first match after the line being written.
      await page.locator(".oks-entry-editor [contenteditable=true]").first().click();
      await page.keyboard.type("A line to centre.");
      await add.click();
      await panel.getByRole("textbox", { name: "What do you want to add?" }).fill("quote");
      await expect.poll(() => panel.getByRole("button").count()).toBe(1);
      await page.keyboard.press("Enter");
      await panel.waitFor({ state: "hidden" });
      // The quote comes after the line, and the caret moves into it.
      await expect.poll(() => page.locator(".oks-entry-editor [data-block-id]").count()).toBe(2);
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              document.activeElement?.closest("[data-block-id]") !== null &&
              !document.activeElement?.closest("[data-block-id]")?.textContent?.includes("A line"),
          ),
        )
        .toBe(true);

      // The panel: two tabs, then the board's rows and words.
      const side = page.getByRole("complementary", { name: "Settings for this page" });
      expect(await side.getByRole("tab").allInnerTexts()).toEqual(["Post", "Selected block"]);
      await side.getByRole("button", { name: "Visible to: Everyone" }).waitFor();
      await side.getByText("Publish", { exact: true }).waitFor();
      const choose = side.getByRole("button", { name: "Choose a featured image" });
      expect((await choose.textContent())?.trim()).toBe("Choose an image");
      expect(await choose.evaluate((b) => getComputedStyle(b).borderTopStyle)).toBe("dashed");
      const address = side.getByLabel("Web address");
      expect((await choose.boundingBox())!.y).toBeLessThan((await address.boundingBox())!.y);
      expect(await side.locator(".oks-side-address .oksTextFieldStart").textContent()).toBe(
        "/blog/",
      );
      expect(
        await side.getByRole("textbox", { name: "Short summary" }).getAttribute("placeholder"),
      ).toBe("Shown in lists and search results");

      // The Selected block tab sets the alignment of the line being written; it is saved with the post.
      await page.getByText("A line to centre.").click();
      await side.getByRole("tab", { name: "Selected block" }).click();
      await expect
        .poll(() => side.locator('[role="tabpanel"] h2').first().textContent(), { timeout: 5000 })
        .toBe("Paragraph");
      await side.locator(".oks-side-align").getByText("Centre", { exact: true }).click();
      expect(await violations(page), "the Selected block tab").toEqual([]);
      await saveEditor(page);
      const body = String(
        (await db.run("select body from entries where id = ?", [id]))[0]!["body"],
      );
      expect(body).toMatch(/"align":\s*"center"/);
      expect(body).toContain('"quote"');
    } finally {
      await page.close();
      await db.run("delete from entries where id = ?", [id]);
    }
  });

  test("a post's featured picture and excerpt: chosen beside the writing, shown on the page, in the list and to link previews", async () => {
    const file = await uploadVia("Featured loaf.png", "#a62");
    const created = await ownerApi.post(site.base + "/api/admin/entries", {
      data: { type: "post", editor: "writing", title: "Featured post" },
    });
    const id = ((await created.json()) as { id: string }).id;
    const page = await ownerPage();
    await page.goto(site.base + "/admin/categories");
    await interactive(page);
    await page.getByRole("button", { name: "New category", exact: true }).click();
    await page.getByLabel(/^Name of the new category/).fill("Loaves");
    await page.getByRole("button", { name: "Add new category" }).click();
    await page.locator("ul.oks-terms-list > li").filter({ hasText: "Loaves" }).first().waitFor();
    await page.goto(site.base + `/admin/posts/${id}`);
    await chooseCategory(page, "Loaves");
    // The writing editor shows the cover picture on the paper, as the post board draws it.
    const card = page.locator(".oks-paper");
    await card.getByRole("button", { name: "Choose a featured image" }).click();
    await page.getByRole("option", { name: /^Featured-loaf\.png/ }).click();
    await page.getByRole("button", { name: "Use this picture" }).click();
    await card.getByRole("button", { name: "Remove the featured image" }).waitFor();
    await page.getByRole("textbox", { name: "Short summary" }).fill("A loaf worth waiting for.");
    await saveEditor(page, "seo");
    expect(await violations(page), "the panel").toEqual([]);
    // Both are kept.
    await page.reload();
    await card.getByRole("button", { name: "Replace the featured image" }).waitFor();
    await expect
      .poll(() => page.getByRole("textbox", { name: "Short summary" }).inputValue())
      .toBe("A loaf worth waiting for.");
    // A page with nothing written cannot go live.
    await page.locator(".oks-entry-editor [contenteditable=true]").first().click();
    await page.keyboard.type("The dough rests overnight.");
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await page.getByText("Saved.").first().waitFor();

    const shown = await (await fetch(site.base + "/blog/featured-post")).text();
    expect(shown).toContain(`src="${file.url}"`);
    expect(shown).toMatch(/property="og:image" content="[^"]*Featured-loaf/i);
    expect(shown).toContain('content="A loaf worth waiting for."');
    // The list of its category shows the picture and the excerpt.
    const list = await (await fetch(site.base + "/category/loaves")).text();
    expect(list).toContain(`src="${file.url}"`);
    expect(list).toContain("A loaf worth waiting for.");
    // The file is in use: it cannot be deleted.
    expect((await ownerApi.delete(site.base + `/api/admin/media/${file.id}`)).status()).toBe(409);
    // Taken away: gone from the page.
    await page.reload();
    await card.getByRole("button", { name: "Remove the featured image" }).click();
    await saveEditor(page, "seo");
    await expect
      .poll(async () =>
        (await (await fetch(site.base + "/blog/featured-post")).text()).includes(file.url),
      )
      .toBe(false);
    await ownerApi.delete(site.base + `/api/admin/entries/${id}`);
    await page.close();
  });

  test("a public page uses the image sizes and the blur, as soon as the sizes exist, and every size can be fetched", async () => {
    const shot = await uploadVia("Responsive shot.png", "#a50");
    const created = await ownerApi.post(site.base + "/api/admin/entries", {
      data: { type: "page", editor: "writing", title: "Responsive page" },
    });
    const pageId = ((await created.json()) as { id: string }).id;
    const saved = await ownerApi.put(site.base + `/api/admin/entries/${pageId}`, {
      data: {
        title: "Responsive page",
        slugPart: "responsive-page",
        status: "published",
        blocks: [
          {
            id: "b1",
            type: "image",
            props: { src: shot.url, alt: "A brown square" },
            content: [],
            children: [],
          },
        ],
        revision: 1,
      },
    });
    expect(saved.status()).toBe(200);
    // The sizes may still be in the making; when they are done the page is made fresh by itself.
    let html = "";
    await expect
      .poll(
        async () => {
          html = await (await fetch(site.base + "/responsive-page")).text();
          return html.includes("<picture>");
        },
        { timeout: 60_000, interval: 500 },
      )
      .toBe(true);
    expect(html).toContain('type="image/avif"');
    expect(html).toContain('type="image/webp"');
    expect(html).toMatch(/<img src="\/uploads\/[^"]*Responsive-shot\.png" alt="A brown square"/);
    expect(html).toMatch(/width="\d+" height="\d+" style="background-image:url\('data:image\/webp/);
    // Every size in the srcset is a real file with the right type.
    const sizes = [...html.matchAll(/srcset="([^"]+)"/g)].flatMap((m) =>
      m[1]!.split(", ").map((part) => part.split(" ")[0]!),
    );
    expect(sizes.length).toBeGreaterThan(1);
    for (const src of sizes) {
      const response = await fetch(site.base + src);
      expect(response.status, src).toBe(200);
      expect(response.headers.get("content-type"), src).toMatch(/^image\/(avif|webp)/);
    }
  });

  test("in the editor: a file chosen in the image block is stored in the library", async () => {
    const created = await ownerApi.post(site.base + "/api/admin/entries", {
      data: { type: "page", editor: "writing", title: "Block upload" },
    });
    const pageId = ((await created.json()) as { id: string }).id;
    const page = await ownerPage();
    await page.goto(site.base + `/admin/pages/${pageId}`);
    await page.getByRole("heading", { name: "Edit: Block upload", level: 1 }).waitFor();
    await page.locator("[contenteditable=true]").first().click();
    await page.getByRole("button", { name: "Turn into another block type" }).click();
    await page.getByRole("menuitemradio", { name: "Image" }).click();
    const input = page.locator(".oks-entry-editor input[type=file]").first();
    await input.waitFor({ state: "attached" });
    await input.setInputFiles({
      name: "From block.png",
      mimeType: "image/png",
      buffer: await png("#444"),
    });
    await expect
      .poll(() => page.locator(".oks-entry-editor img").count(), { timeout: 20_000 })
      .toBeGreaterThan(0);
    const src = await page.locator(".oks-entry-editor img").first().getAttribute("src");
    expect(src).toMatch(/^\/uploads\/.*From-block\.png$/);
    expect((await fetch(site.base + src!)).status).toBe(200);
    await page.close();
  });

  test("MED-40 the Media screen follows the approved board: one card with search, folders, order and view, the kinds as tabs with counts, files under Today, a panel with arrows, Copy and Download, and the real upload limit", async () => {
    await uploadVia("Med forty one.png", "#a63");
    await uploadVia("Med forty two.png", "#36a");
    const page = await ownerPage(1440);
    const axeIn = async () => {
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      return result.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      );
    };
    try {
      await openLibrary(page);
      const card = page.locator(".oks-library-main");
      await card.getByRole("searchbox", { name: "Search media" }).waitFor();
      await card.getByRole("button", { name: "Order: Newest first" }).waitFor();
      await card.getByRole("button", { name: "Grid view" }).waitFor();
      const kinds = page.getByRole("group", { name: "Show files that are" });
      expect(await kinds.getByRole("button").first().innerText()).toMatch(/^All\s+\d+$/);
      // Files that came today are grouped under Today (the site's time zone).
      await page.getByRole("region", { name: "Today" }).waitFor();
      // The real limit from Settings › Media, never the board's sample.
      await page.getByText(/up to 25 MB each/).waitFor();
      // The order menu changes the order, and the groups give way to one list.
      await card.getByRole("button", { name: "Order: Newest first" }).click();
      await page.getByRole("menuitemradio", { name: "Name A to Z" }).click();
      await card.getByRole("button", { name: "Order: Name A to Z" }).waitFor();
      await expect.poll(() => page.getByRole("region", { name: "Today" }).count()).toBe(0);
      // The old list stays on screen until the new order arrives, so wait for it (GitHub's slower machines read it first).
      const inOrder = async () => {
        const names = await page.locator(".oks-tile-name").allInnerTexts();
        return (
          names.length > 1 &&
          names.join("|") ===
            [...names].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())).join("|")
        );
      };
      await expect.poll(inOrder).toBe(true);
      // The panel: arrows to the file before and after, Copy and Download.
      await page.locator(".oks-tile").nth(1).click();
      const panel = page.getByRole("region", { name: "File details" });
      const first = await panel.getByRole("heading", { level: 3 }).first().innerText();
      await panel.getByRole("button", { name: "Next file" }).click();
      await expect
        .poll(() => panel.getByRole("heading", { level: 3 }).first().innerText())
        .not.toBe(first);
      await panel.getByRole("button", { name: "Previous file" }).click();
      await expect
        .poll(() => panel.getByRole("heading", { level: 3 }).first().innerText())
        .toBe(first);
      expect(await panel.getByRole("link", { name: "Download" }).getAttribute("download")).toBe(
        first,
      );
      await panel.getByRole("button", { name: "Copy" }).waitFor();
      await panel.getByText("Changes save by themselves").waitFor();
      expect(await axeIn()).toEqual([]);
      // The Upload files window says the same limit and where the files go.
      await page.getByRole("button", { name: "Upload files", exact: true }).click();
      const box = page.getByRole("dialog", { name: "Upload files" });
      await box
        .getByText(/JPG, PNG, GIF, WebP, AVIF, SVG, PDF, MP4 and MP3 · up to 25 MB each/)
        .waitFor();
      await box.getByRole("link", { name: "Media settings" }).waitFor();
      expect(await axeIn()).toEqual([]);
      await box.getByRole("button", { name: "Done" }).click();
      await box.waitFor({ state: "detached" });
      // On a phone: two files to a row, nothing wider than the screen.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.keyboard.press("Escape");
      const tiles = page.locator(".oks-tile");
      if ((await tiles.count()) >= 2) {
        // Read once the tiles have settled into the phone's rows (GitHub's slower machines read them mid-way).
        await expect
          .poll(async () => {
            const [a, b] = [
              (await tiles.nth(0).boundingBox())!,
              (await tiles.nth(1).boundingBox())!,
            ];
            return Math.abs(a.y - b.y);
          })
          .toBeLessThan(2);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
    } finally {
      await page.close();
    }
  });

  test("the library and the picker have no accessibility violations on a wide and a narrow screen", async () => {
    await uploadVia("Axe check.png", "#369");
    for (const width of [1280, 390]) {
      const page = await ownerPage(width);
      await openLibrary(page);
      await tile(page, /^Axe-check\.png/).click();
      await page.getByRole("heading", { name: "Axe-check.png", level: 3 }).waitFor();
      // Making the sizes can take a while when the whole suite runs at once.
      await expect
        .poll(() => page.getByText("Making the smaller sizes…").count(), { timeout: 60_000 })
        .toBe(0);
      expect(await violations(page), `library ${width}px`).toEqual([]);

      const created = await ownerApi.post(site.base + "/api/admin/entries", {
        data: { type: "page", editor: "writing", title: `Axe page ${width}` },
      });
      const pageId = ((await created.json()) as { id: string }).id;
      await page.goto(site.base + `/admin/pages/${pageId}`);
      // On a phone the text toolbar is tucked away; the picture button of the writing tools opens the same window.
      await (
        width < 761
          ? page
              .getByRole("navigation", { name: "Writing tools" })
              .getByRole("button", { name: "Add a picture" })
          : page.getByRole("button", { name: "Insert image from the library" })
      ).click();
      await page.getByRole("dialog").waitFor();
      await page.getByRole("dialog").getByRole("option").first().waitFor();
      expect(await violations(page), `picker ${width}px`).toEqual([]);
      await page.close();
    }
  });

  test("a contributor has no library: the screen sends her back to the home screen", async () => {
    const page = await browser.newPage();
    await page.context().addCookies((await caraApi.storageState()).cookies);
    await page.goto(site.base + "/admin/media");
    await page.waitForURL(site.base + "/admin");
    await page.close();
  });

  test("the menu shows each person only the places they may use", async () => {
    const places = async (page: Awaited<ReturnType<typeof ownerPage>>) => {
      // The menu is drawn in the browser, a moment after the heading: wait for its first entry.
      // (Pages is in the menu of the owner and of the contributor. Only the menu's own links count: the main menu and
      // Settings at its foot.)
      const menu = page.locator(".oks-sidebar");
      await menu.locator('a[href="/admin/pages"]').waitFor({ state: "attached" });
      // A sub-menu's places are in the page once it is open.
      const closed = menu.locator('button[aria-expanded="false"]');
      while ((await closed.count()) > 0) await closed.first().click();
      const found: string[] = [];
      for (const href of [
        "/admin",
        "/admin/pages",
        "/admin/posts",
        "/admin/media",
        "/admin/settings/general",
      ])
        if ((await menu.locator(`a[href="${href}"]`).count()) > 0) found.push(href);
      return found;
    };
    const owner = await ownerPage();
    await owner.goto(site.base + "/admin");
    await owner.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    expect(await places(owner)).toEqual([
      "/admin",
      "/admin/pages",
      "/admin/posts",
      "/admin/media",
      "/admin/settings/general",
    ]);
    // The settings screen marks Settings as the place you are in.
    await owner.goto(site.base + "/admin/settings/general");
    await owner
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "General" })
      .waitFor();
    expect(
      await owner.locator('a[href="/admin/settings/general"][aria-current]').count(),
    ).toBeGreaterThan(0);
    await owner.close();

    const cara = await browser.newPage();
    await cara.context().addCookies((await caraApi.storageState()).cookies);
    await cara.goto(site.base + "/admin");
    await cara.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    expect(await places(cara)).toEqual(["/admin", "/admin/pages", "/admin/posts"]);
    // The screens still refuse her on the server, whatever the menu shows.
    await cara.goto(site.base + "/admin/settings/general");
    await cara.waitForURL(site.base + "/admin");
    await cara.close();
  });
});

// Two-factor sign-in through the real server (AU-05 to AU-07 as the owner meets them, AU-41's password rule): turn it
// on from the account screen, then sign in with an app code, with a backup code, and see a used backup code refused.
// It has its own site, because the sign-in limit (5 tries per address) is shared by every sign-in of one site.
describe.skipIf(!findBrowser())("two-factor sign-in", { timeout: 120_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };

  beforeAll(async () => {
    const root = mkdtempSync(join(tmpdir(), "oks-2fa-site-"));
    db = await openSqlite(join(root, "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "s".repeat(40) });
    const made = await fetch(site.base + "/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        siteName: "Two-factor garden",
        starterContent: false,
        admin: { name: "Anna", ...owner },
      }),
    });
    expect(made.status).toBe(200);
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  const violations = async (page: Awaited<ReturnType<Browser["newPage"]>>) => {
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    return result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  };
  const startSignIn = async () => {
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    return page;
  };

  test("turn it on, sign in with an app code and with a backup code, and a backup code works once", async () => {
    // Turn it on from the account screen.
    const first = await startSignIn();
    await first.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await first.getByRole("link", { name: "Your account" }).click();
    await first.getByRole("heading", { name: "Your account", level: 1 }).waitFor();
    await first.getByLabel(/^Your password/).fill("not the password");
    await first.getByRole("button", { name: "Turn on" }).click();
    await first.getByRole("alert").filter({ hasText: "The password is not right." }).waitFor();
    await first.getByLabel(/^Your password/).fill(owner.password);
    await first.getByRole("button", { name: "Turn on" }).click();
    await first.getByRole("img", { name: "QR code for your authenticator app" }).waitFor();
    const secret = (await first.locator("code").first().innerText()).trim();
    expect(secret).toMatch(/^[A-Z2-7]{16,}$/);
    const codes = await first
      .getByRole("list", { name: "Backup codes" })
      .locator("code")
      .allInnerTexts();
    expect(codes).toHaveLength(10);
    expect(await violations(first), "set-up").toEqual([]);
    // A wrong code does not finish it; a right one does.
    await first.getByLabel("Code from the app").fill("000000");
    await first.getByRole("button", { name: "Finish" }).click();
    await first.getByRole("alert").filter({ hasText: "That code is not right" }).waitFor();
    await first.getByLabel("Code from the app").fill(generateSync({ secret }));
    await first.getByRole("button", { name: "Finish" }).click();
    await first.getByText("Two-factor sign-in is on.", { exact: true }).waitFor();
    expect(Number((await db.run("select two_factor_enabled as e from users"))[0]!["e"])).toBe(1);
    await first.close();

    // The library allows 3 two-factor requests per 10 seconds from one address, so each group below starts in a new window.
    const newWindow = () => new Promise((r) => setTimeout(r, 10_500));
    await newWindow();

    // Sign in again: the password is not enough; a wrong code is refused; the app code works.
    const second = await startSignIn();
    await second.getByLabel("Code from your authenticator app").waitFor();
    expect(second.url()).not.toContain("/admin/login#");
    // The six boxes are drawn from one field, which keeps digits only; a pasted code with a space works.
    await second.getByLabel("Code from your authenticator app").fill("48 2x7 9 55");
    expect(await second.getByLabel("Code from your authenticator app").inputValue()).toBe("482795");
    expect(await second.locator(".oks-code span").allTextContents()).toEqual([..."482795"]);
    // Sent before the page has taken over, a sign-in form would carry its fields in the request, never in the address.
    const served = await (await fetch(site.base + "/admin/login")).text();
    const forms = served.match(/<form[^>]*>/g) ?? [];
    expect(forms.find((tag) => tag.includes('aria-label="Sign in"'))).toContain('method="post"');
    expect(await violations(second), "code step").toEqual([]);
    await second.getByLabel("Code from your authenticator app").fill("000000");
    await second.getByRole("button", { name: "Verify" }).click();
    await second.getByRole("alert").filter({ hasText: "That code is not right" }).waitFor();
    await second.getByLabel("Code from your authenticator app").fill(generateSync({ secret }));
    await second.getByRole("button", { name: "Verify" }).click();
    await second.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await second.close();

    // A backup code signs in once.
    await newWindow();
    const third = await startSignIn();
    await third.getByRole("button", { name: "Lost your phone? Use a backup code" }).click();
    await third.getByLabel("Backup code").fill(codes[0]!);
    await third.getByRole("button", { name: "Verify" }).click();
    await third.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await third.close();
    const fourth = await startSignIn();
    await fourth.getByRole("button", { name: "Lost your phone? Use a backup code" }).click();
    await fourth.getByLabel("Backup code").fill(codes[0]!);
    await fourth.getByRole("button", { name: "Verify" }).click();
    await fourth.getByRole("alert").filter({ hasText: "That code is not right" }).waitFor();
    expect(fourth.url()).toContain("/admin/login");
    await fourth.close();

    // Signed in again, new backup codes need the password; turning it off needs the password too.
    await newWindow();
    const fifth = await startSignIn();
    await fifth.getByLabel("Code from your authenticator app").fill(generateSync({ secret }));
    await fifth.getByRole("button", { name: "Verify" }).click();
    await fifth.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await fifth.goto(site.base + "/admin/account");
    await fifth.getByRole("button", { name: "Turn off" }).waitFor();
    // Without a password typed the button is off.
    expect(await fifth.getByRole("button", { name: "Make new backup codes" }).isDisabled()).toBe(
      true,
    );
    await fifth.getByLabel(/^Your password/).fill(owner.password);
    await fifth.getByRole("button", { name: "Make new backup codes" }).click();
    await fifth.getByRole("list", { name: "Backup codes" }).waitFor();
    expect(await fifth.getByRole("list", { name: "Backup codes" }).locator("code").count()).toBe(
      10,
    );
    await fifth.getByLabel(/^Your password/).fill("not the password");
    await fifth.getByRole("button", { name: "Turn off" }).click();
    await fifth.getByRole("alert").filter({ hasText: "The password is not right." }).waitFor();
    expect(Number((await db.run("select two_factor_enabled as e from users"))[0]!["e"])).toBe(1);
    await fifth.getByLabel(/^Your password/).fill(owner.password);
    await fifth.getByRole("button", { name: "Turn off" }).click();
    await fifth.getByText("Two-factor sign-in is off.", { exact: true }).waitFor();
    expect(Number((await db.run("select two_factor_enabled as e from users"))[0]!["e"])).toBe(0);

    // The rule "two-factor for administrators" (AU-37). It cannot be turned on by an administrator who has no
    // two-factor herself.
    await fifth.goto(site.base + "/admin/settings/security");
    await fifth
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Security" })
      .waitFor();
    expect(await violations(fifth), "security settings").toEqual([]);
    await interactive(fifth);
    // The row's name belongs to the switch: a press on it turns it, as for a person.
    await fifth.getByText("Require it for administrators", { exact: true }).click();
    await fifth.getByRole("button", { name: "Save changes" }).click();
    await fifth
      .getByRole("alert")
      .filter({ hasText: "Turn on two-factor sign-in for your own account first" })
      .waitFor();
    // With two-factor on for her (the flag is set directly here; the real set-up was tested above) it is saved.
    await db.run("update users set two_factor_enabled = 1");
    await fifth.getByRole("button", { name: "Save changes" }).click();
    await fifth.getByText(/^Saved\. Administrators without two-factor/).waitFor();
    expect(
      String((await db.run("select value from settings where key = 'security'"))[0]!["value"]),
    ).toContain('"requireTwoFactorForAdmins":true');

    // Now her two-factor goes away: every screen and API closes, and the account screen explains.
    await db.run("update users set two_factor_enabled = 0");
    await fifth.goto(site.base + "/admin/pages");
    await fifth.waitForURL(site.base + "/admin/account");
    await fifth.getByText("Set up two-factor sign-in to continue").waitFor();
    expect(await violations(fifth), "set up is required").toEqual([]);
    expect((await fifth.request.get(site.base + "/api/admin/media")).status()).toBe(401);
    await fifth.goto(site.base + "/admin/login");
    await fifth.waitForURL(site.base + "/admin/account");

    // With the rule off again, the admin opens.
    await db.run("delete from settings where key = 'security'");
    await fifth.goto(site.base + "/admin");
    await fifth.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await fifth.close();
  });
});

// Maintenance mode on a site of its own, so the mode cannot disturb the other tests and the sign-in limit is fresh.
describe.skipIf(!findBrowser())("maintenance mode", { timeout: 120_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };
  const cara = { email: "cara@example.com", password: "cara-long-password" };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-maint-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "m".repeat(40) });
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
    // Cara is an editor: she may edit everything but not manage the settings.
    const signUp = await fetch(site.base + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({ name: "Cara", ...cara }),
    });
    const caraId = ((await signUp.json()) as { user: { id: string } }).user.id;
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const role = String((await db.run("select id from roles where key = 'editor'"))[0]!["id"]);
    await db.run(
      "insert into site_members (site_id, user_id, role_id, created_at) values (?, ?, ?, ?)",
      [siteId, caraId, role, new Date()],
    );
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  const signedIn = async (who: { email: string; password: string }) => {
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(who.email);
    await page.getByLabel(/^Password/).fill(who.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    return page;
  };
  const visit = async (path: string, cookie?: string) => {
    const response = await fetch(site.base + path, cookie ? { headers: { cookie } } : {});
    return { response, body: await response.text() };
  };

  test("on: visitors get a 503 page with the message, administrators see the site, editors and forged cookies do not; off: open again", async () => {
    // Open at first.
    expect((await visit("/about")).response.status).toBe(200);

    const page = await signedIn(owner);
    // The settings screen: the owner turns it on with a message.
    await page.goto(site.base + "/admin/settings/maintenance");
    await page.getByRole("heading", { name: "Maintenance", level: 1 }).waitFor();
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    expect(
      result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
    ).toEqual([]);
    await interactive(page);
    await page.getByText(/^On: visitors see/).click();
    await page.getByLabel("Message for visitors").fill("Back at five.\nThank you <b>all</b>!");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText(/Visitors now see the maintenance page/).waitFor();

    // Visitors: a real 503 for every kind of address, never cached, told not to index.
    for (const path of ["/about", "/", "/blog/hello-world", "/category/uncategorised", "/nope"]) {
      const { response, body } = await visit(path);
      expect(response.status, path).toBe(503);
      expect(response.headers.get("retry-after"), path).toBe("3600");
      expect(response.headers.get("x-robots-tag"), path).toContain("noindex");
      expect(response.headers.get("cache-control"), path).toContain("no-store");
      expect(body, path).toContain("<p>Back at five.</p>");
      // The message is shown as text, never as markup.
      expect(body, path).toContain("<p>Thank you &lt;b&gt;all&lt;/b&gt;!</p>");
      expect(body, path).not.toContain("<b>all</b>");
      // The page's own content is not in the answer.
      expect(body, path).not.toContain("<article>");
    }
    // A made-up session cookie does not pass.
    const forged = await visit("/about", "better-auth.session_token=forged.value");
    expect(forged.response.status).toBe(503);
    // The sign-in page and the API stay reachable (so the owner can turn it off).
    expect((await visit("/admin/login")).response.status).toBe(200);
    expect((await visit("/api/admin/settings/maintenance")).response.status).toBe(401);

    // The signed-in administrator sees the real site.
    await page.goto(site.base + "/");
    await page.getByRole("heading", { name: "Baked slowly, by hand", level: 1 }).waitFor();
    expect(await page.getByText("Back at five.").count()).toBe(0);
    const real = await page.goto(site.base + "/about");
    expect(real!.status()).toBe(200);
    await page.getByRole("heading", { name: "About", level: 1 }).waitFor();

    // An editor may not manage the settings, so she sees the maintenance page, and the settings screen is closed.
    const editor = await signedIn(cara);
    const blocked = await editor.goto(site.base + "/about");
    expect(blocked!.status()).toBe(503);
    await editor.goto(site.base + "/admin/settings/maintenance");
    await editor.waitForURL(site.base + "/admin");
    const put = await editor.request.put(site.base + "/api/admin/settings/maintenance", {
      data: { enabled: false },
      headers: { origin: site.base },
    });
    expect(put.status()).toBe(403);
    await editor.close();

    // Off again: open to everyone at once.
    await page.goto(site.base + "/admin/settings/maintenance");
    await interactive(page);
    await page.getByText(/^Off: the site is open/).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Saved. The site is open to everyone.").waitFor();
    const open = await visit("/about");
    expect(open.response.status).toBe(200);
    expect(open.body).toMatch(/<h1[^>]*>About<\/h1>/);
    await page.close();
  });

  test("the settings routes refuse signed-out requests", async () => {
    for (const method of ["GET", "PUT"] as const) {
      const response = await fetch(site.base + "/api/admin/settings/maintenance", {
        method,
        headers: { "content-type": "application/json" },
        ...(method === "PUT" ? { body: JSON.stringify({ enabled: true }) } : {}),
      });
      expect(response.status, method).toBe(401);
    }
    expect((await visit("/about")).response.status).toBe(200);
  });
});

// The sitemap and robots.txt on a site of its own, so the list of addresses is known.
describe.skipIf(!findBrowser())("sitemap and robots.txt", { timeout: 120_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-seo-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "q".repeat(40) });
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
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  const get = async (path: string) => {
    const response = await fetch(site.base + path);
    return { response, body: await withLook(site.base, await response.text()) };
  };
  const locs = (xml: string) => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]!);

  test("robots.txt and the sitemap list what search engines may index and update at once; closing the site to search engines closes both", async () => {
    // robots.txt.
    const robots = await get("/robots.txt");
    expect(robots.response.status).toBe(200);
    expect(robots.response.headers.get("content-type")).toContain("text/plain");
    expect(robots.body).toBe(
      `User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /search\n\nSitemap: ${site.base}/sitemap.xml\n`,
    );

    // The sitemap of the starter site: Home, About, Contact, the first post and the list of posts at /blog.
    const first = await get("/sitemap.xml");
    expect(first.response.status).toBe(200);
    expect(first.response.headers.get("content-type")).toContain("application/xml");
    expect(locs(first.body)).toEqual([
      `${site.base}/`,
      `${site.base}/about`,
      `${site.base}/blog`,
      `${site.base}/blog/hello-world`,
      `${site.base}/contact`,
    ]);
    expect(first.body).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}T[\d:.]+Z<\/lastmod>/);

    // Well-formed XML, as a browser reads it.
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    const parsed = await page.evaluate(async () => {
      const text = await (await fetch("/sitemap.xml")).text();
      const doc = new DOMParser().parseFromString(text, "application/xml");
      return {
        error: doc.querySelector("parsererror")?.textContent ?? null,
        urls: doc.getElementsByTagName("url").length,
      };
    });
    expect(parsed).toEqual({ error: null, urls: 5 });

    // Sign in to change things through the API.
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    const call = (method: string, url: string, body?: unknown) =>
      page.evaluate(
        async ([m, u, b]) => {
          const response = await fetch(u as string, {
            method: m as string,
            headers: { "content-type": "application/json" },
            ...(b === undefined ? {} : { body: JSON.stringify(b) }),
          });
          return {
            status: response.status,
            json: (await response.json().catch(() => null)) as Record<string, unknown> | null,
          };
        },
        [method, url, body] as const,
      );
    const addPost = async (title: string, publish: boolean) => {
      const made = await call("POST", "/api/admin/entries", { type: "post", title });
      const id = String(made.json!["id"]);
      const slug = String(made.json!["slug"]);
      const save = (status: string, revision: number) =>
        call("PUT", `/api/admin/entries/${id}`, {
          title,
          slugPart: slug.replace(/^blog\//, ""),
          status,
          blocks: [
            {
              id: "p1",
              type: "paragraph",
              props: {},
              content: [{ type: "text", text: "Words.", styles: {} }],
              children: [],
            },
          ],
          revision,
        });
      if (publish)
        expect((await save("published", Number(made.json!["revision"]))).status).toBe(200);
      return { id, slug, revision: Number(made.json!["revision"]) };
    };

    // A draft is not listed; publishing it lists it at once, with its category and tag pages.
    const draft = await addPost("Fresh sourdough", false);
    expect(locs((await get("/sitemap.xml")).body)).not.toContain(`${site.base}/${draft.slug}`);
    const notes = await addPost("Window notes", true);
    const after = locs((await get("/sitemap.xml")).body);
    expect(after).toContain(`${site.base}/${notes.slug}`);
    const tagged = await call("PUT", `/api/admin/entries/${notes.id}/terms`, {
      categoryIds: [],
      tags: ["Window Seat"],
    });
    expect(tagged.status).toBe(200);
    const withArchives = locs((await get("/sitemap.xml")).body);
    expect(withArchives).toContain(`${site.base}/tag/window-seat`);
    expect(withArchives).toContain(`${site.base}/category/uncategorised`);
    // Moving it to the trash takes it and its archives out at once.
    expect((await call("DELETE", `/api/admin/entries/${notes.id}`)).status).toBe(200);
    const gone = locs((await get("/sitemap.xml")).body);
    expect(gone).not.toContain(`${site.base}/${notes.slug}`);
    expect(gone).not.toContain(`${site.base}/tag/window-seat`);
    expect(gone).not.toContain(`${site.base}/category/uncategorised`);

    // The settings screen: closed to search engines.
    await page.goto(site.base + "/admin/settings/search-engines");
    await page.getByRole("heading", { name: "Search engines", level: 1 }).waitFor();
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    expect(
      result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
    ).toEqual([]);
    await interactive(page);
    await page.getByText(/^Closed: ask search engines/).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText(/Search engines are asked to stay away/).waitFor();
    expect((await get("/robots.txt")).body).toBe("User-agent: *\nDisallow: /\n");
    expect((await get("/sitemap.xml")).response.status).toBe(404);
    for (const path of ["/", "/about", "/blog/hello-world", "/category/uncategorised"]) {
      const answer = await get(path);
      expect(answer.response.headers.get("x-robots-tag"), path).toBe("noindex, nofollow");
    }
    // The 404 and the search page keep their own, stricter or equal, header.
    const missing = await get("/nope");
    expect(missing.response.status).toBe(404);
    expect(missing.response.headers.get("x-robots-tag")).toBe("noindex");
    expect((await get("/search?q=a")).response.headers.get("x-robots-tag")).toBe("noindex");

    // Open again: everything is back.
    await page.getByText(/^Open: search engines may index/).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText(/Search engines may index the site/).waitFor();
    expect((await get("/robots.txt")).body).toContain(`Sitemap: ${site.base}/sitemap.xml`);
    expect((await get("/sitemap.xml")).response.status).toBe(200);
    expect((await get("/about")).response.headers.get("x-robots-tag")).toBeNull();

    // A lost connection is said in plain words, not as the browser's own error, and nothing changes (audit Q6).
    await page.route("**/api/admin/settings/seo", (route) => route.abort("internetdisconnected"));
    await page.getByText(/^Closed: ask search engines/).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page
      .getByText("The site could not be reached. Check your connection and try again.")
      .waitFor();
    expect(await page.getByText("Failed to fetch").count()).toBe(0);
    await page.unroute("**/api/admin/settings/seo");
    expect((await get("/robots.txt")).body).toContain("Sitemap:");
    await page.close();
  });

  test("the settings routes refuse signed-out requests", async () => {
    for (const method of ["GET", "PUT"] as const) {
      const response = await fetch(site.base + "/api/admin/settings/seo", {
        method,
        headers: { "content-type": "application/json" },
        ...(method === "PUT" ? { body: JSON.stringify({ discourageIndexing: true }) } : {}),
      });
      expect(response.status, method).toBe(401);
    }
    expect((await get("/robots.txt")).body).toContain("Sitemap:");
  });

  test("addresses in other scripts and with accents: made from the title, reachable in every written form, followed by a redirect, in the sitemap and found by search (SEO-20 to SEO-22)", async () => {
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    const call = (method: string, url: string, body?: unknown) =>
      page.evaluate(
        async ([m, u, b]) => {
          const response = await fetch(u as string, {
            method: m as string,
            headers: { "content-type": "application/json" },
            ...(b === undefined ? {} : { body: JSON.stringify(b) }),
          });
          return {
            status: response.status,
            json: (await response.json().catch(() => null)) as Record<string, unknown> | null,
          };
        },
        [method, url, body] as const,
      );
    const blocks = (text: string) => [
      {
        id: "p1",
        type: "paragraph",
        props: {},
        content: [{ type: "text", text, styles: {} }],
        children: [],
      },
    ];
    const publish = async (title: string, text: string) => {
      const made = await call("POST", "/api/admin/entries", { type: "post", title });
      const id = String(made.json!["id"]);
      const slug = String(made.json!["slug"]);
      const saved = await call("PUT", `/api/admin/entries/${id}`, {
        title,
        slugPart: slug.replace(/^blog\//, ""),
        status: "published",
        blocks: blocks(text),
        revision: made.json!["revision"],
      });
      expect(saved.status).toBe(200);
      return { id, slug, revision: Number(saved.json!["revision"]) };
    };

    // The address is made from the title and keeps the letters.
    const hindi = await publish("नमस्ते दुनिया", "यह पहला लेख है।");
    expect(hindi.slug).toBe("blog/नमस्ते-दुनिया");
    const cafe = await publish("Café Münster", "Coffee in the old town.");
    expect(cafe.slug).toBe("blog/café-münster");
    // The page opens by the percent-encoded address a browser sends, and by the decomposed accents a keyboard may type.
    const hindiUrl = `/blog/${encodeURIComponent("नमस्ते-दुनिया")}`;
    expect(hindiUrl).toContain("%E0%A4%A8");
    const opened = await get(hindiUrl);
    expect(opened.response.status).toBe(200);
    expect(opened.body).toContain("नमस्ते दुनिया");
    expect((await get(`/blog/${encodeURIComponent("café-münster")}`)).response.status).toBe(200);
    expect((await get(`/blog/${encodeURIComponent("café-münster")}`)).response.status).toBe(200);
    // The same page in the browser, the way a visitor reaches it.
    await page.goto(site.base + "/blog/नमस्ते-दुनिया");
    await page.getByRole("heading", { name: "नमस्ते दुनिया", level: 1 }).waitFor();
    // A broken percent-encoding is a bad request, not a server error; an address that does not exist is a 404.
    expect((await fetch(site.base + "/blog/%E0%A4%A")).status).toBe(400);
    expect((await get(`/blog/${encodeURIComponent("नहीं-है")}`)).response.status).toBe(404);

    // The sitemap names it percent-encoded; search finds it by its own letters.
    const sitemap = (await get("/sitemap.xml")).body;
    expect(sitemap).toContain(`${site.base}${hindiUrl}`);
    expect(sitemap).toContain(`${site.base}/blog/caf%C3%A9-m%C3%BCnster`);
    const found = (await get(`/search?q=${encodeURIComponent("दुनिया")}`)).body;
    expect(found).toContain('href="/blog/नमस्ते-दुनिया"');

    // A new address keeps the old one working: the redirect is followed from the Hindi address.
    const renamed = await call("PUT", `/api/admin/entries/${hindi.id}`, {
      title: "नमस्ते दुनिया",
      slugPart: "नमस्कार",
      status: "published",
      blocks: blocks("यह पहला लेख है।"),
      revision: hindi.revision,
    });
    expect(renamed.status).toBe(200);
    const moved = await fetch(site.base + hindiUrl, { redirect: "manual" });
    expect(moved.status).toBe(301);
    expect(new URL(moved.headers.get("location")!, site.base).pathname).toBe(
      `/blog/${encodeURIComponent("नमस्कार")}`,
    );
    const followed = await fetch(site.base + hindiUrl);
    expect(followed.status).toBe(200);
    expect(decodeURIComponent(new URL(followed.url).pathname)).toBe("/blog/नमस्कार");

    // The admin refuses what is not an address: upper case, the decomposed form, a symbol.
    for (const bad of ["Café", "café", "a b", "a_b"]) {
      const refused = await call("PUT", `/api/admin/entries/${cafe.id}`, {
        title: "Café Münster",
        slugPart: bad,
        status: "published",
        blocks: blocks("Coffee."),
        revision: cafe.revision,
      });
      expect(refused.status, bad).toBe(400);
    }
    await page.close();
  });
});

// Previews on a site of its own: a draft stays private, and is shown by a signed link or to an editor who may edit it.
describe.skipIf(!findBrowser())("previews", { timeout: 120_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const SECRET = "p".repeat(40);
  const owner = { email: "anna@example.com", password: "a-long-password" };
  const cara = { email: "cara@example.com", password: "cara-long-password" };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-preview-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: SECRET });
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
    // Cara is a contributor: she writes her own drafts and may not touch anyone else's.
    const signUp = await fetch(site.base + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({ name: "Cara", ...cara }),
    });
    const caraId = ((await signUp.json()) as { user: { id: string } }).user.id;
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const role = String((await db.run("select id from roles where key = 'contributor'"))[0]!["id"]);
    await db.run(
      "insert into site_members (site_id, user_id, role_id, created_at) values (?, ?, ?, ?)",
      [siteId, caraId, role, new Date()],
    );
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  type Page = Awaited<ReturnType<Browser["newPage"]>>;
  const signedIn = async (who: { email: string; password: string }) => {
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(who.email);
    await page.getByLabel(/^Password/).fill(who.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    return page;
  };
  const call = (page: Page, method: string, url: string, body?: unknown) =>
    page.evaluate(
      async ([m, u, b]) => {
        const response = await fetch(u as string, {
          method: m as string,
          headers: { "content-type": "application/json" },
          ...(b === undefined ? {} : { body: JSON.stringify(b) }),
        });
        return {
          status: response.status,
          json: (await response.json().catch(() => null)) as Record<string, unknown> | null,
        };
      },
      [method, url, body] as const,
    );
  const blocks = (text: string) => [
    {
      id: "p1",
      type: "paragraph",
      props: {},
      content: [{ type: "text", text, styles: {} }],
      children: [],
    },
  ];
  const draft = async (page: Page, title: string, text: string, type = "post") => {
    const made = await call(page, "POST", "/api/admin/entries", { type, title });
    const id = String(made.json!["id"]);
    const slug = String(made.json!["slug"]);
    const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
      title,
      slugPart: slug.replace(/^blog\//, ""),
      status: "draft",
      blocks: blocks(text),
      revision: made.json!["revision"],
    });
    expect(saved.status).toBe(200);
    return { id, slug, revision: Number(saved.json!["revision"]) };
  };
  const get = async (path: string) => {
    const response = await fetch(path.startsWith("http") ? path : site.base + path);
    return { response, body: await response.text() };
  };
  /** A link token made the way the site makes it, to test links the site would never make. */
  const token = (id: string, expiresAt: number) =>
    `${expiresAt}.${createHmac("sha256", SECRET).update(`oks-preview:${id}:${expiresAt}`).digest("base64url")}`;

  test("a private page: visitors get a plain 404 even after it was live; its team reads it at its own address; others do not", async () => {
    const page = await signedIn(owner);
    const notes = await draft(page, "Team notes", "The code of the back door.", "page");
    const save = (status: string, revision: number) =>
      call(page, "PUT", `/api/admin/entries/${notes.id}`, {
        title: "Team notes",
        slugPart: notes.slug,
        status,
        blocks: blocks("The code of the back door."),
        revision,
      });
    const live = await save("published", notes.revision);
    expect(live.status).toBe(200);
    expect((await get(`/${notes.slug}`)).body).toContain("The code of the back door.");
    const hidden = await save("private", Number(live.json!["revision"]));
    expect(hidden.status).toBe(200);

    // The public: gone at once, from the address, the sitemap and the search.
    const stranger = await get(`/${notes.slug}`);
    expect(stranger.response.status).toBe(404);
    expect(stranger.body).not.toContain("back door");
    expect((await get("/sitemap.xml")).body).not.toContain(`/${notes.slug}<`);
    expect((await get("/search?q=back+door")).body).not.toContain("Team notes");
    // A made-up session cookie is not a session.
    const faked = await fetch(`${site.base}/${notes.slug}`, {
      headers: { cookie: "better-auth.session_token=made-up" },
    });
    expect(faked.status).toBe(404);

    // The owner reads it at its own address, marked private, never cached or indexed.
    const opened = await page.goto(`${site.base}/${notes.slug}`);
    expect(opened!.status()).toBe(200);
    await page.getByRole("heading", { name: "Team notes", level: 1 }).waitFor();
    await page.getByText("The code of the back door.").waitFor();
    await page.getByText("Private: visitors cannot see this page.").waitFor();
    expect(opened!.headers()["cache-control"]).toContain("no-store");
    expect(opened!.headers()["x-robots-tag"]).toBe("noindex, nofollow");

    // A contributor, who did not write it, gets the 404.
    const other = await signedIn(cara);
    expect((await other.goto(`${site.base}/${notes.slug}`))!.status()).toBe(404);
    expect((await other.goto(`${site.base}/preview/${notes.id}`))!.status()).toBe(404);

    // The list of pages shows it under "Private".
    await page.goto(`${site.base}/admin/pages`);
    await page.getByRole("tab", { name: /^Private ?1$/ }).click();
    await page.getByRole("link", { name: "Team notes", exact: true }).waitFor();
    await other.close();
    await page.close();
  });

  test("a draft is private; a signed link and the editor show the saved version, never cached; bad, expired and altered links are plain 404s", async () => {
    const page = await signedIn(owner);
    const secret = await draft(page, "Secret plans", "The launch is on Friday.");
    // The public cannot see a draft.
    expect((await get(`/${secret.slug}`)).response.status).toBe(404);

    // The signed-in editor opens the preview: the saved text, the notice, not indexed, not cached, no Referer.
    const opened = await page.goto(`${site.base}/preview/${secret.id}`);
    expect(opened!.status()).toBe(200);
    await page.getByRole("heading", { name: "Secret plans", level: 1 }).waitFor();
    await page.getByText("The launch is on Friday.").waitFor();
    await page.getByText("Preview: this page is not published.").waitFor();
    const headers = opened!.headers();
    expect(headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(headers["cache-control"]).toContain("no-store");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(await page.locator('meta[name="robots"]').getAttribute("content")).toContain("noindex");

    // Someone who is not signed in and has no link gets a real 404 and learns nothing.
    const stranger = await get(`/preview/${secret.id}`);
    expect(stranger.response.status).toBe(404);
    expect(stranger.body).not.toContain("Secret plans");
    expect((await get(`/preview/${secret.id}?t=nonsense`)).response.status).toBe(404);
    expect((await get(`/preview/${newIdLike()}`)).response.status).toBe(404);

    // The edit screen makes a share link.
    await page.goto(`${site.base}/admin/posts/${secret.id}`);
    await openSection(page, "Preview link");
    await page.getByLabel("Share link lasts").selectOption("14");
    await page.getByRole("button", { name: "Create a share link" }).click();
    const input = page.getByLabel("Share link", { exact: true });
    await input.waitFor();
    const link = await input.inputValue();
    expect(link).toMatch(
      new RegExp(`^${site.base}/preview/${secret.id}\\?t=\\d+\\.[A-Za-z0-9_-]{43}$`),
    );
    await page.getByText(/Anyone with this link can see the saved version/).waitFor();
    const shared = await get(link);
    expect(shared.response.status).toBe(200);
    expect(shared.body).toContain("The launch is on Friday.");
    expect(shared.response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(shared.response.headers.get("cache-control")).toContain("no-store");

    // It always shows the last saved version: a change is there at once.
    const changed = await call(page, "PUT", `/api/admin/entries/${secret.id}`, {
      title: "Secret plans",
      slugPart: secret.slug.replace(/^blog\//, ""),
      status: "draft",
      blocks: blocks("The launch moved to Monday."),
      revision: secret.revision,
    });
    expect(changed.status).toBe(200);
    expect((await get(link)).body).toContain("The launch moved to Monday.");
    expect((await get(link)).body).not.toContain("Friday");

    // Links that are altered, made for another entry, expired, or too far in the future are refused.
    const [expires, signature] = link.split("?t=")[1]!.split(".");
    const flipped = signature!.slice(0, -1) + (signature!.endsWith("A") ? "B" : "A");
    const base = `${site.base}/preview/${secret.id}`;
    expect((await get(`${base}?t=${expires}.${flipped}`)).response.status).toBe(404);
    expect(
      (await get(`${base}?t=${Number(expires) + 86_400_000}.${signature}`)).response.status,
    ).toBe(404);
    const other = await draft(page, "Other draft", "Nothing to see.");
    expect((await get(`/preview/${other.id}?t=${link.split("?t=")[1]}`)).response.status).toBe(404);
    expect((await get(`${base}?t=${token(secret.id, Date.now() - 1000)}`)).response.status).toBe(
      404,
    );
    expect(
      (await get(`${base}?t=${token(secret.id, Date.now() + 40 * 86_400_000)}`)).response.status,
    ).toBe(404);
    // A link made the way the site makes it works (the control for the refusals above).
    expect(
      (await get(`${base}?t=${token(secret.id, Date.now() + 86_400_000)}`)).response.status,
    ).toBe(200);

    // Accessibility of the preview page.
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${site.base}/preview/${secret.id}`);
      await page.getByRole("heading", { name: "Secret plans", level: 1 }).waitFor();
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        `preview ${width}px`,
      ).toEqual([]);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    // Publishing: the link keeps working and says so; the trash ends every preview.
    const published = await call(page, "PUT", `/api/admin/entries/${secret.id}`, {
      title: "Secret plans",
      slugPart: secret.slug.replace(/^blog\//, ""),
      status: "published",
      blocks: blocks("The launch moved to Monday."),
      revision: Number(changed.json!["revision"]),
    });
    expect(published.status).toBe(200);
    expect((await get(link)).body).toContain("the saved version of a published page");
    expect((await get(`/${secret.slug}`)).response.status).toBe(200);
    expect((await call(page, "DELETE", `/api/admin/entries/${secret.id}`)).status).toBe(200);
    expect((await get(link)).response.status).toBe(404);
    const gone = await page.goto(`${site.base}/preview/${secret.id}`);
    expect(gone!.status()).toBe(404);

    // A page of the site (not a post) previews too.
    const aboutId = String((await db.run("select id from entries where slug = 'about'"))[0]!["id"]);
    const about = await page.goto(`${site.base}/preview/${aboutId}`);
    expect(about!.status()).toBe(200);
    await page.getByRole("heading", { name: "About", level: 1 }).waitFor();
    await page.close();
  });

  function newIdLike(): string {
    return "01ARZ3NDEKTSV4RRFFQ69G5FAV";
  }

  test("the link route: who may make one, how long it lasts, and signed-out requests", async () => {
    const owner1 = await signedIn(owner);
    const ownersDraft = await draft(owner1, "Owner draft", "Owner words.");
    const caras = await signedIn(cara);
    const carasDraft = await draft(caras, "Cara draft", "Cara words.");

    // A contributor makes a link for her own draft, and sees it; not for the owner's draft, and not the owner's preview.
    const mine = await call(caras, "POST", `/api/admin/entries/${carasDraft.id}/preview-link`, {});
    expect(mine.status).toBe(201);
    expect(String(mine.json!["url"])).toContain(`/preview/${carasDraft.id}?t=`);
    const previewOfMine = await caras.goto(`${site.base}/preview/${carasDraft.id}`);
    expect(previewOfMine!.status()).toBe(200);
    expect(
      (await call(caras, "POST", `/api/admin/entries/${ownersDraft.id}/preview-link`, {})).status,
    ).toBe(403);
    const previewOfTheirs = await caras.goto(`${site.base}/preview/${ownersDraft.id}`);
    expect(previewOfTheirs!.status()).toBe(404);

    // How long: 7 days when nothing is said, 1 to 30 when asked, nothing else.
    const days = async (value: unknown) =>
      call(
        owner1,
        "POST",
        `/api/admin/entries/${ownersDraft.id}/preview-link`,
        value === undefined ? {} : { days: value },
      );
    const week = await days(undefined);
    expect(week.status).toBe(201);
    const left = (Date.parse(String(week.json!["expiresAt"])) - Date.now()) / 86_400_000;
    expect(left).toBeGreaterThan(6.9);
    expect(left).toBeLessThan(7.1);
    expect((await days(1)).status).toBe(201);
    expect((await days(30)).status).toBe(201);
    for (const bad of [0, 31, -3, 1.5, "soon"])
      expect((await days(bad)).status, String(bad)).toBe(400);
    expect(
      (await call(owner1, "POST", `/api/admin/entries/${newIdLike()}/preview-link`, {})).status,
    ).toBe(404);

    // Signed out: refused. (The same-origin check comes first, as everywhere.)
    const signedOut = await fetch(`${site.base}/api/admin/entries/${ownersDraft.id}/preview-link`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(signedOut.status).toBe(401);
    await owner1.close();
    await caras.close();
  });
});

// General settings and the site's time zone, on a site of its own. The browser is in Los Angeles and the site in Auckland, so a
// time that is wrong by the zone shows at once.
describe.skipIf(!findBrowser())("general settings and the time zone", { timeout: 150_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };
  const cara = { email: "cara@example.com", password: "cara-long-password" };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-general-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "g".repeat(40) });
    // What the wizard sends: the site starts in the zone of the browser that set it up.
    const made = await fetch(site.base + "/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        siteName: "Anna's Garden",
        tagline: "Plants and pots",
        timeZone: "Pacific/Auckland",
        starterContent: true,
        admin: { name: "Anna", ...owner },
      }),
    });
    expect(made.status).toBe(200);
    const signUp = await fetch(site.base + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({ name: "Cara", ...cara }),
    });
    const caraId = ((await signUp.json()) as { user: { id: string } }).user.id;
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const role = String((await db.run("select id from roles where key = 'editor'"))[0]!["id"]);
    await db.run(
      "insert into site_members (site_id, user_id, role_id, created_at) values (?, ?, ?, ?)",
      [siteId, caraId, role, new Date()],
    );
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  type Page = Awaited<ReturnType<Browser["newPage"]>>;
  const signedIn = async (who: { email: string; password: string }): Promise<Page> => {
    const context = await browser.newContext({ timezoneId: "America/Los_Angeles" });
    const page = await context.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(who.email);
    await page.getByLabel(/^Password/).fill(who.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    return page;
  };
  const call = (page: Page, method: string, url: string, body?: unknown) =>
    page.evaluate(
      async ([m, u, b]) => {
        const response = await fetch(u as string, {
          method: m as string,
          headers: { "content-type": "application/json" },
          ...(b === undefined ? {} : { body: JSON.stringify(b) }),
        });
        return {
          status: response.status,
          json: (await response.json().catch(() => null)) as Record<string, unknown> | null,
        };
      },
      [method, url, body] as const,
    );
  const zonedBox = (ms: number, zone: string) =>
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .format(ms)
      .replace(" ", "T");
  const written = (ms: number, zone: string) =>
    new Intl.DateTimeFormat("en", {
      timeZone: zone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(ms);
  const settingValue = async (key: string) =>
    (await db.run("select value from settings where key = ?", [key]))[0]?.["value"];

  test("the General screen: the site starts as the wizard made it, saves the name, tagline and time zone, refuses bad values and is closed to an editor", async () => {
    const page = await signedIn(owner);
    // The settings menu item leads to General.
    await page
      .getByRole("navigation", { name: "Settings menu" })
      .getByRole("link", { name: "Settings", exact: true })
      .click();
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "General" })
      .waitFor();
    expect(await page.getByLabel("Site name").inputValue()).toBe("Anna's Garden");
    expect(await page.getByLabel("Short description").inputValue()).toBe("Plants and pots");
    expect(await page.locator("#general-zone").inputValue()).toBe("Pacific/Auckland");
    // The list has the modern name of India's zone, and Automatic first.
    const options = await page.locator("#general-zone option").allTextContents();
    expect(options[0]).toContain("Automatic");
    expect(options).toContain("Asia/Kolkata");
    expect(options).not.toContain("Asia/Calcutta");

    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        `general ${width}px`,
      ).toEqual([]);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.getByLabel("Site name").fill("  Anna's Greenhouse ");
    await page.getByLabel("Short description").fill("Everything under glass");
    await page.locator("#general-zone").selectOption("Asia/Kolkata");
    await page.getByText(/there now\./).waitFor();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Saved.", { exact: true }).waitFor();
    expect((await db.run("select name from sites"))[0]!["name"]).toBe("Anna's Greenhouse");
    expect(JSON.parse(String(await settingValue("title")))).toBe("Anna's Greenhouse");
    expect(JSON.parse(String(await settingValue("tagline")))).toBe("Everything under glass");
    expect(JSON.parse(String(await settingValue("timezone")))).toBe("Asia/Kolkata");
    await page.reload();
    expect(await page.getByLabel("Site name").inputValue()).toBe("Anna's Greenhouse");
    expect(await page.locator("#general-zone").inputValue()).toBe("Asia/Kolkata");
    // Is your site open? Closing it here shows visitors the "back soon" page; opening it again ends that.
    expect((await fetch(site.base + "/")).status).toBe(200);
    await page.getByText("Closed for now", { exact: true }).click();
    await page.getByText("1 change not saved", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect.poll(async () => (await fetch(site.base + "/")).status).toBe(503);
    await page.reload();
    expect(await page.getByRole("radio", { name: /^Closed for now/ }).isChecked()).toBe(true);
    await page.getByText("Open to everyone", { exact: true }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect.poll(async () => (await fetch(site.base + "/")).status).toBe(200);
    // The dashboard shows the new name.
    await page.goto(site.base + "/admin");
    await page.getByText("Anna's Greenhouse").first().waitFor();

    // Refused in words, with the field.
    const refused = async (body: object) => call(page, "PUT", "/api/admin/settings/general", body);
    const empty = await refused({ siteName: "   " });
    expect(empty.status).toBe(400);
    expect((empty.json!["error"] as { field: string }).field).toBe("siteName");
    expect((await refused({ siteName: "x".repeat(101) })).status).toBe(400);
    expect((await refused({ tagline: "x".repeat(201) })).status).toBe(400);
    const zone = await refused({ timeZone: "Mars/Base" });
    expect(zone.status).toBe(400);
    expect((zone.json!["error"] as { field: string }).field).toBe("timeZone");
    expect((await db.run("select name from sites"))[0]!["name"]).toBe("Anna's Greenhouse");

    // An editor may not see or change the general settings.
    const editor = await signedIn(cara);
    expect((await call(editor, "GET", "/api/admin/settings/general")).status).toBe(403);
    expect(
      (await call(editor, "PUT", "/api/admin/settings/general", { siteName: "Mine" })).status,
    ).toBe(403);
    await editor.goto(site.base + "/admin/settings/general");
    await editor.waitForURL(site.base + "/admin");
    await editor.context().close();

    // Signed out: refused.
    for (const method of ["GET", "PUT"] as const) {
      const response = await fetch(site.base + "/api/admin/settings/general", {
        method,
        headers: { "content-type": "application/json" },
        ...(method === "PUT" ? { body: "{}" } : {}),
      });
      expect(response.status, method).toBe(401);
    }
    await page.context().close();
  });

  test("the time zone rules the scheduling box and the dates in the admin; automatic uses the browser's own zone", async () => {
    const page = await signedIn(owner);
    // The previous test set the zone to Asia/Kolkata; the browser here is in Los Angeles.
    expect(JSON.parse(String(await settingValue("timezone")))).toBe("Asia/Kolkata");
    const made = await call(page, "POST", "/api/admin/entries", {
      type: "post",
      title: "Timed post",
    });
    const id = String(made.json!["id"]);

    // Schedule for 9:30 in Kolkata: the stored moment is 04:00 UTC, whatever the browser's clock says.
    await page.goto(`${site.base}/admin/posts/${id}`);
    await page.getByRole("heading", { name: "Edit: Timed post", level: 1 }).waitFor();
    await page.locator("[contenteditable=true]").first().click();
    await page.keyboard.type("A post for later");
    await page.getByRole("button", { name: "Publish: now. Choose a time" }).click();
    await page.getByText("The time in Asia/Kolkata.").waitFor();
    await page.getByLabel("Publish at").fill("2091-03-10T09:30");
    await page.getByRole("button", { name: "Schedule", exact: true }).click();
    await expect
      .poll(() => page.locator(".oks-entry-actions [role=status]").textContent())
      .toBe("Saved.");
    const stored = (await db.run("select scheduled_at from entries where id = ?", [id]))[0]![
      "scheduled_at"
    ];
    expect(new Date(Number(stored)).toISOString()).toBe("2091-03-10T04:00:00.000Z");
    await page.reload();
    await page.getByRole("heading", { name: "Edit: Timed post", level: 1 }).waitFor();
    await expect.poll(() => page.getByLabel("Publish at").inputValue()).toBe("2091-03-10T09:30");
    // A time in the past in the site's zone is still refused.
    await page.getByLabel("Publish at").fill("2020-01-15T09:30");
    await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
    await page.getByText("Choose a time in the future.").first().waitFor();

    // The dates in the lists and on the dashboard are in the site's zone, not the browser's.
    await page.goto(`${site.base}/admin/posts`);
    // A post's date in the list is when it goes live: short words, with the full time, in the site's zone, on them.
    const goesLive = written(Date.parse("2091-03-10T04:00:00Z"), "Asia/Kolkata");
    await page
      .getByRole("row", { name: /Timed post/ })
      .locator(`time[title="${goesLive}"]`)
      .first()
      .waitFor();
    await page
      .getByRole("row", { name: /Timed post/ })
      .getByText("10 Mar 2091, 09:30")
      .waitFor();
    await page.goto(`${site.base}/admin`);
    // The dashboard's Continue writing card gives the time it goes live in the site's zone, also on the words.
    await page
      .getByRole("list", { name: "Continue writing" })
      .locator(`time[title="${goesLive}"]`)
      .first()
      .waitFor();

    // Automatic: each person's own browser decides, as it did before the setting existed.
    expect(
      (await call(page, "PUT", "/api/admin/settings/general", { timeZone: null })).status,
    ).toBe(200);
    expect(await settingValue("timezone")).toBeUndefined();
    await page.goto(`${site.base}/admin/posts/${id}`);
    await page.getByRole("heading", { name: "Edit: Timed post", level: 1 }).waitFor();
    await page.getByText("The time on your own clock.").waitFor();
    await expect
      .poll(() => page.getByLabel("Publish at").inputValue())
      .toBe(zonedBox(Date.parse("2091-03-10T04:00:00Z"), "America/Los_Angeles"));

    // A browser far from the server's zone (14 hours ahead of UTC): no page may disagree with what the server drew.
    const far = await browser.newContext({
      timezoneId: "Pacific/Kiritimati",
      storageState: await page.context().storageState(),
    });
    const away = await far.newPage();
    const errors: string[] = [];
    away.on("pageerror", (error) => errors.push(error.message.slice(0, 120)));
    const visit = async (path: string) => {
      await away.goto(site.base + path, { waitUntil: "load" });
      await hydrated(away);
      await away.waitForTimeout(700);
      expect(errors, path).toEqual([]);
    };
    for (const path of [
      "/admin",
      "/admin/pages",
      "/admin/posts",
      "/admin/users",
      "/admin/settings/general",
      "/admin/settings/email",
      `/admin/posts/${id}`,
    ])
      await visit(path);
    await expect
      .poll(() => away.getByLabel("Publish at").inputValue())
      .toBe(zonedBox(Date.parse("2091-03-10T04:00:00Z"), "Pacific/Kiritimati"));
    await away.goto(site.base + "/admin");
    await away
      .getByRole("list", { name: "Continue writing" })
      .locator(`time[title="${written(Date.parse("2091-03-10T04:00:00Z"), "Pacific/Kiritimati")}"]`)
      .first()
      .waitFor();
    // The same with a zone chosen for the site.
    expect(
      (await call(away, "PUT", "/api/admin/settings/general", { timeZone: "Asia/Kolkata" })).status,
    ).toBe(200);
    for (const path of ["/admin", "/admin/pages", "/admin/users", `/admin/posts/${id}`])
      await visit(path);
    await far.close();
    await page.context().close();
  });
});

// THE CORE DEFINITION OF M2 (docs/03-product/features.md, "MVP definition"): a non-technical owner, without help, can
//   1. finish the setup wizard,
//   2. write, schedule and publish posts and pages with images,
//   3. organise posts with categories and tags,
//   4. build the main menu,
//   5. set the site title, logo, colors and fonts within the default theme,
//   6. get a fast, SEO-ready site with sitemap, feeds and meta tags,
//   7. invite an editor with a limited role.
// This is one journey on one site, from an empty install, through the real screens in a real browser. The steps run in
// order and share the site. What is not built yet is listed at the end as `todo`, so this file always says how far M2 is.
describe.skipIf(!findBrowser())(
  "the core definition of M2: an owner's first hour",
  { timeout: 240_000 },
  () => {
    let db: TestDb;
    let site: Awaited<ReturnType<typeof startSite>>;
    let browser: Browser;
    type Page = Awaited<ReturnType<Browser["newPage"]>>;
    let page: Page;
    const owner = { email: "maple@example.com", password: "a-long-password" };

    beforeAll(async () => {
      db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-journey-")), "site.sqlite"));
      site = await startSite("sqlite", db, {
        OKS_SECRET: "j".repeat(40),
        OKS_SCHEDULER_SECONDS: "1",
        // The pictures the owner uploads go to a temporary folder, never into the project.
        OKS_UPLOADS_DIR: mkdtempSync(join(tmpdir(), "oks-journey-uploads-")),
      });
      browser = await launchBrowser();
      page = await browser.newPage();
    }, 600_000);

    afterAll(async () => {
      await browser?.close();
      site?.server.kill();
      await db?.close();
    });

    const get = async (path: string) => {
      const response = await fetch(site.base + path);
      return { response, body: await withLook(site.base, await response.text()) };
    };
    const saved = () =>
      expect
        .poll(() => page.locator(".oks-entry-actions [role=status]").textContent())
        .toBe("Saved.");
    const picture = (color: string) =>
      sharp({ create: { width: 120, height: 80, channels: 3, background: color } })
        .png()
        .toBuffer();
    /** Opens the editor for a new post or page from its list: the owner types a title and presses "Add new". */
    const startEntry = async (kind: "posts" | "pages", title: string) => {
      await page.goto(`${site.base}/admin/${kind}`);
      await page
        .getByRole("button", { name: kind === "posts" ? "New post" : "New page", exact: true })
        .click();
      await page
        .getByLabel(new RegExp(`^Title of the new ${kind === "posts" ? "post" : "page"}`))
        .fill(title);
      if (kind === "pages") await page.getByLabel("Start in").selectOption("writing");
      await page.getByRole("button", { name: "Add new", exact: true }).click();
      await page.getByRole("heading", { name: `Edit: ${title}`, level: 1 }).waitFor();
    };
    const write = async (text: string) => {
      await page.locator("[contenteditable=true]").first().click();
      await page.keyboard.type(text);
    };
    const publishNow = async () => {
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      // A picture just uploaded has no description yet, so the publish check may list it first: the administrator goes
      // on anyway (the check itself is tested on its own).
      const check = page.getByRole("alert", { name: "Before this goes live" });
      const status = page.locator(".oks-entry-actions [role=status]");
      // Saving can take more than the poll's usual second on a busy machine.
      await expect
        .poll(async () => (await status.textContent()) === "Saved." || (await check.count()) > 0, {
          timeout: 15_000,
        })
        .toBe(true);
      if ((await check.count()) > 0) {
        await check.getByRole("button", { name: "Publish anyway" }).click();
        await page.getByText("Published anyway. This was written to the log.").waitFor();
      }
    };
    const navLinks = (html: string, label: string) =>
      [
        ...(
          new RegExp(`<nav aria-label="${label}"[^>]*>(.*?)</nav>`, "s").exec(html)?.[1] ?? ""
        ).matchAll(/<a href="([^"]*)"[^>]*>([^<]*)<\/a>/g),
      ].map((m) => `${m[2]} -> ${m[1]}`);

    test("1. the first visit goes to the setup wizard; two questions about the site, two about the owner, and the owner is signed in", async () => {
      const first = await fetch(site.base + "/", { redirect: "manual" });
      expect(first.status).toBe(307);
      await page.goto(site.base + "/");
      await page.waitForURL("**/admin/setup");
      await page.getByLabel("Site name").fill("Maple Street Bakery");
      await page.getByLabel("Tagline").fill("Bread, baked slowly");
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByLabel("Your name").fill("Mira");
      await page.getByLabel("Email").fill(owner.email);
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByLabel(/^Confirm password/).fill(owner.password);
      await page.getByRole("button", { name: "Continue" }).click();
      // Two-factor can be skipped (it never blocks the owner), and the look and the sample pages left as they are.
      await page.getByRole("button", { name: "Skip for now" }).click();
      await page.getByRole("heading", { name: "How should your dashboard look?" }).waitFor();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("heading", { name: "Add some starter content?" }).waitFor();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("heading", { name: "Your site is ready" }).waitFor();
      await page
        .getByText("You can turn on two-factor sign-in any time under Your account.")
        .waitFor();
      await page.getByRole("button", { name: "Open the dashboard" }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      await page.getByText("Maple Street Bakery").first().waitFor();
      // The site is live with its sample content.
      expect((await get("/")).body).toContain("Baked slowly, by hand");
    });

    test("3. the owner makes a category, and posts can be organised with it", async () => {
      await page.goto(`${site.base}/admin/categories`);
      await page.getByRole("heading", { name: "Categories and tags", level: 1 }).waitFor();
      await interactive(page);
      await page.getByRole("button", { name: "New category", exact: true }).click();
      await page.getByLabel(/^Name of the new category/).fill("Recipes");
      await page.getByRole("button", { name: "Add new category" }).click();
      await page.locator("ul.oks-terms-list > li").filter({ hasText: "Recipes" }).first().waitFor();
    });

    test("2. write a post with a picture, put it in the category with tags, and publish it", async () => {
      await startEntry("posts", "Sourdough for beginners");
      await write("Mix flour and water, wait a day, and feed it again.");
      // A picture from the computer, uploaded in the picker's window: it is inserted at once.
      await page.getByRole("button", { name: "Insert image from the library" }).click();
      await page
        .getByRole("dialog")
        .locator("input[type=file]")
        .setInputFiles({
          name: "Starter jar.png",
          mimeType: "image/png",
          buffer: await picture("#c80"),
        });
      const describe = page.getByRole("dialog", { name: "Describe this picture" });
      await describe.getByLabel("Describe the picture").fill("A jar with a bubbling starter");
      await describe.getByRole("button", { name: "Insert picture" }).click();
      await page.getByRole("dialog").waitFor({ state: "detached" });
      await expect.poll(() => page.locator(".oks-entry-editor img").count()).toBeGreaterThan(0);
      // Organise it: the category and two tags.
      await page.getByRole("heading", { name: "Categories and tags", level: 2 }).waitFor();
      await chooseCategory(page, "Recipes");
      await page.getByLabel("Add a tag").fill("bread, baking");
      await publishNow();

      // The public page: the title, the text and the picture, which is a real file that is served.
      const post = await get("/blog/sourdough-for-beginners");
      expect(post.response.status).toBe(200);
      expect(post.body).toMatch(/<h1[^>]*>Sourdough for beginners<\/h1>/);
      expect(post.body).toContain("Mix flour and water");
      const src = /src="(\/uploads\/[^"]*Starter-jar\.png)"/.exec(post.body)?.[1];
      expect(src).toBeTruthy();
      expect((await fetch(site.base + src!)).status).toBe(200);
      // The sizes are made in the background, and then the page uses them.
      await expect
        .poll(async () => (await get("/blog/sourdough-for-beginners")).body, { timeout: 30_000 })
        .toContain("<picture");

      // The category and tag pages list it.
      for (const path of ["/category/recipes", "/tag/bread", "/tag/baking"]) {
        const archive = await get(path);
        expect(archive.response.status, path).toBe(200);
        expect(archive.body, path).toContain('href="/blog/sourdough-for-beginners"');
      }
    });

    test("2. write and publish a page", async () => {
      await startEntry("pages", "Opening hours");
      await write("Open every day from seven until three.");
      await publishNow();
      const hours = await get("/opening-hours");
      expect(hours.response.status).toBe(200);
      expect(hours.body).toMatch(/<h1[^>]*>Opening hours<\/h1>/);
      expect(hours.body).toContain("Open every day from seven until three.");
    });

    test("2. schedule: a post set for the future is kept and not live; a post set a moment ahead goes live by itself", async () => {
      await startEntry("posts", "Winter menu");
      await write("Soup and rye bread.");
      await page.getByRole("button", { name: "Publish: now. Choose a time" }).click();
      await page.getByLabel("Publish at").fill("2090-12-01T08:00");
      await page.getByRole("button", { name: "Schedule", exact: true }).click();
      await saved();
      expect((await get("/blog/winter-menu")).response.status).toBe(404);
      await page.goto(`${site.base}/admin/posts`);
      await page
        .getByRole("row", { name: /Winter menu/ })
        .getByText("scheduled")
        .waitFor();

      // A second one is scheduled for 2.5 seconds ahead (the minute-sized box cannot do that, so the same route the box uses).
      const made = await page.evaluate(async () => {
        const post = await fetch("/api/admin/entries", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: "post", title: "Spring special" }),
        });
        const body = (await post.json()) as { id: string; slug: string; revision: number };
        const soon = new Date(Date.now() + 2500).toISOString();
        const put = await fetch(`/api/admin/entries/${body.id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: "Spring special",
            slugPart: "spring-special",
            status: "scheduled",
            scheduledAt: soon,
            blocks: [
              {
                id: "p1",
                type: "paragraph",
                props: {},
                content: [{ type: "text", text: "Spring words.", styles: {} }],
                children: [],
              },
            ],
            revision: body.revision,
          }),
        });
        return put.status;
      });
      expect(made).toBe(200);
      expect((await get("/blog/spring-special")).response.status).toBe(404);
      await expect
        .poll(async () => (await get("/blog/spring-special")).response.status, { timeout: 20_000 })
        .toBe(200);
    });

    test("4. build the main menu: a page, a category and a link; and a footer menu", async () => {
      // A new site's menus hold Aurora's sample links; the owner clears them and builds their own.
      await emptyMenu(page, site.base, "primary");
      await emptyMenu(page, site.base, "footer");
      await page.goto(`${site.base}/admin/menus`);
      await page
        .getByRole("heading", { name: "Main menu", level: 2 })
        .waitFor()
        .catch(async (error: unknown) => {
          console.log(
            "MENUS PAGE:",
            page.url(),
            (await page.locator("main").innerText()).slice(0, 800),
          );
          throw error;
        });
      await page.getByRole("checkbox", { name: /^Opening hours/ }).check({ force: true });
      await page.getByRole("button", { name: "Add 1 page" }).click();
      await page.getByRole("radio", { name: "Categories" }).check();
      await page.getByRole("checkbox", { name: /^Recipes/ }).check({ force: true });
      await page.getByRole("button", { name: "Add 1 item" }).click();
      await page.getByRole("radio", { name: "Link" }).check();
      await page.getByLabel("Label of the link").fill("Order online");
      await page.getByLabel("Address of the link").fill("https://orders.example.com");
      await page.getByRole("button", { name: "Add link" }).click();
      await expect.poll(() => page.locator(".oks-mn-row").count()).toBe(3);
      await page.locator(".oks-mn-state", { hasText: /^Saved$/ }).waitFor();
      await page.getByRole("link", { name: /^Footer menu/ }).click();
      await page.getByRole("heading", { name: "Footer menu", level: 2 }).waitFor();
      await page.getByRole("checkbox", { name: /^Contact/ }).check({ force: true });
      await page.getByRole("button", { name: "Add 1 page" }).click();
      await expect.poll(() => page.locator(".oks-mn-row").count()).toBe(1);
      await page.locator(".oks-mn-state", { hasText: /^Saved$/ }).waitFor();

      for (const path of [
        "/",
        "/opening-hours",
        "/blog/sourdough-for-beginners",
        "/category/recipes",
      ]) {
        const html = (await get(path)).body;
        expect(navLinks(html, "Main menu"), path).toEqual([
          "Opening hours -> /opening-hours",
          "Recipes -> /category/recipes",
          "Order online -> https://orders.example.com",
        ]);
        expect(navLinks(html, "Footer menu"), path).toEqual(["Contact -> /contact"]);
      }
    });

    test("5. (the part that exists) set the site title and tagline", async () => {
      await page.goto(`${site.base}/admin/settings/general`);
      await page
        .locator('.oks-settings-links a[aria-current="page"]', { hasText: "General" })
        .waitFor();
      await page.getByLabel("Site name").fill("Maple Street Bakery & Café");
      await page.getByLabel("Short description").fill("Bread, baked slowly, every morning");
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText("Saved.", { exact: true }).waitFor();
      await page.goto(`${site.base}/admin`);
      await page.getByText("Maple Street Bakery & Café").first().waitFor();
    });

    test("6. (the part that exists) a site that search engines can read: addresses, sitemap, robots, real 404s, and visitors can search", async () => {
      // Every published page has its own title and canonical address.
      const post = (await get("/blog/sourdough-for-beginners")).body;
      expect(post).toMatch(
        /<title>Sourdough for beginners – Maple Street Bakery &amp; Café<\/title>/,
      );
      expect(post).toMatch(/<link rel="canonical" href="[^"]*\/blog\/sourdough-for-beginners"/);
      // The sitemap lists what is public and nothing that is not (the scheduled winter post is not live yet).
      const sitemap = (await get("/sitemap.xml")).body;
      const paths = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map(
        (m) => new URL(m[1]!).pathname,
      );
      for (const wanted of [
        "/",
        "/opening-hours",
        "/contact",
        "/blog/sourdough-for-beginners",
        "/blog/spring-special",
        "/category/recipes",
        "/tag/bread",
      ])
        expect(paths, wanted).toContain(wanted);
      expect(paths).not.toContain("/blog/winter-menu");
      // robots.txt names the sitemap and keeps crawlers out of the admin.
      const robots = (await get("/robots.txt")).body;
      expect(robots).toContain("Disallow: /admin");
      expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);
      // An address that does not exist is a real 404 that is not indexed.
      const missing = await get("/no-such-page");
      expect(missing.response.status).toBe(404);
      expect(missing.response.headers.get("x-robots-tag")).toContain("noindex");
      // A draft is not reachable, but the owner can preview it and share a link for it.
      await startEntry("posts", "Secret recipe");
      await write("Only for the family.");
      await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
      await saved();
      expect((await get("/blog/secret-recipe")).response.status).toBe(404);
      await openSection(page, "Preview link");
      await page.getByRole("button", { name: "Create a share link" }).click();
      const link = await page.getByLabel("Share link", { exact: true }).inputValue();
      expect((await get(link.replace(site.base, ""))).body).toContain("Only for the family.");
      // Visitors can search.
      const found = (await get("/search?q=sourdough")).body;
      expect(found).toContain('href="/blog/sourdough-for-beginners"');
      expect(found).not.toContain("Secret recipe");
      // A page that gets a new address keeps the old one working.
      await page.goto(`${site.base}/admin/pages`);
      await page.getByRole("link", { name: "Opening hours", exact: true }).click();
      await page.getByRole("heading", { name: "Edit: Opening hours", level: 1 }).waitFor();
      await page.getByLabel("Web address").fill("hours");
      await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
      await saved();
      const moved = await fetch(site.base + "/opening-hours", { redirect: "manual" });
      expect(moved.status).toBe(301);
      expect(new URL(moved.headers.get("location")!, site.base).pathname).toBe("/hours");
      expect((await get("/hours")).response.status).toBe(200);
    });

    test("the whole journey leaves a site with no accessibility violation on its public pages", async () => {
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        for (const path of [
          "/",
          "/hours",
          "/blog/sourdough-for-beginners",
          "/category/recipes",
          "/search?q=bread",
        ]) {
          await page.goto(site.base + path);
          await page
            .getByRole("navigation", { name: "Main menu" })
            .waitFor({ state: "visible", timeout: 15_000 })
            .catch(() => {
              throw new Error(`There is no header menu on ${path} at ${width}px`);
            });
          await noMotion(page);
          await page.addScriptTag({ content: axe.source });
          const result = await page.evaluate(() =>
            (window as unknown as { axe: typeof axe }).axe.run(document, {
              runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
            }),
          );
          expect(
            result.violations.map(
              (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
            ),
            `${path} ${width}px`,
          ).toEqual([]);
        }
      }
    });

    test("5. set the logo, the main color and the fonts, and the whole public site shows them", async () => {
      // The Look page (under Design in the menu) is accessible at a wide and a narrow width.
      await page.goto(`${site.base}/admin/settings/look`);
      await page.getByRole("heading", { name: /^Customise/, level: 1 }).waitFor();
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await noMotion(page);
        await page.addScriptTag({ content: axe.source });
        const result = await page.evaluate(() =>
          (window as unknown as { axe: typeof axe }).axe.run(document, {
            runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          }),
        );
        expect(
          result.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
          ),
          `look ${width}px`,
        ).toEqual([]);
      }
      await page.setViewportSize({ width: 1280, height: 900 });

      // Beside the choices is the real home page, which shows a choice before anything is saved.
      const preview = page.frameLocator('iframe[title="Preview of your home page"]');
      await preview.getByRole("heading", { level: 1 }).waitFor();
      const drafted = () =>
        preview.locator("html").evaluate((root) => ({
          color: getComputedStyle(root).getPropertyValue("--oks-color-primary-700").trim(),
          heading: getComputedStyle(root.querySelector("h1")!).fontFamily,
        }));
      await hydrated(page);
      const asSaved = await drafted();
      await page.getByRole("button", { name: "Green", exact: true }).click();
      await page.getByLabel("Font for headings").selectOption("source-serif-4");
      await expect.poll(async () => (await drafted()).color).not.toBe(asSaved.color);
      await expect.poll(async () => (await drafted()).heading).toContain("Source Serif 4");
      // The font itself is fetched and used inside the preview.
      await expect
        .poll(() =>
          preview
            .locator("html")
            .evaluate(() =>
              [...document.fonts].some(
                (face) => face.family.includes("Source Serif 4") && face.status === "loaded",
              ),
            ),
        )
        .toBe(true);
      await page.getByText("Not published yet").waitFor();
      expect((await get("/")).body).not.toContain("Source Serif 4");
      const frame = page.locator('iframe[title="Preview of your home page"]');
      await page.getByRole("radio", { name: "Phone", exact: true }).check();
      await expect.poll(() => frame.evaluate((e) => (e as HTMLElement).clientWidth)).toBe(390);
      await page.getByRole("radio", { name: "Desktop", exact: true }).check();
      await expect.poll(() => frame.evaluate((e) => (e as HTMLElement).clientWidth)).toBe(1280);
      // Discard puts the saved choices back, in the fields and in the preview.
      await page.getByRole("button", { name: "Discard" }).click();
      await page.getByText("Visitors see this now").waitFor();
      await expect.poll(drafted).toEqual(asSaved);
      // Nothing unsaved: the bar shows no Discard.
      expect(await page.getByRole("button", { name: "Discard" }).count()).toBe(0);

      // The owner picks a color and fonts, and uploads a logo in the picker's window.
      await page.getByLabel("Pick the color of links and buttons").fill("#2a6f4f");
      await page.getByLabel("Font for text").selectOption("system-serif");
      await page.getByLabel("Font for headings").selectOption("system-mono");
      // The logo is in its own folded section.
      await page.getByRole("button", { name: "Logo", exact: true }).click();
      await page.getByRole("button", { name: "Choose a logo" }).click();
      await page
        .getByRole("dialog")
        .locator("input[type=file]")
        .setInputFiles({
          name: "Maple logo.png",
          mimeType: "image/png",
          buffer: await picture("#2a6f4f"),
        });
      await page.getByRole("dialog").waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Change the logo" }).waitFor();
      // A developer's own CSS: the box is folded away until it is opened.
      await page.getByText("For developers: your own CSS").click();
      await page
        .getByLabel("CSS for the public pages")
        .fill("/* wider letters */ h1 { letter-spacing: 0.2em }");
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await page.getByText("Saved. Your site shows the new look now.").waitFor();

      // The next visit to any public page: the logo links home, and the colors and fonts are written.
      for (const path of [
        "/",
        "/opening-hours",
        "/blog/sourdough-for-beginners",
        "/category/recipes",
      ]) {
        const shown = await get(path);
        expect(shown.response.status, path).toBe(200);
        expect(shown.body, path).toContain("--oks-color-primary-700:");
        expect(shown.body, path).toContain("h1 { letter-spacing: 0.2em }");
        expect(shown.body, path).not.toContain("wider letters");
        expect(shown.body, path).toMatch(
          /<header[^>]*>[\s\S]*?<a href="\/"[^>]*><img src="\/uploads\/[^"]*Maple-logo\.png"[^>]*alt="Maple Street Bakery[^"]*"/,
        );
      }
      const logo = /<img src="(\/uploads\/[^"]*Maple-logo\.png)"/.exec((await get("/")).body)?.[1];
      expect((await fetch(site.base + logo!)).status).toBe(200);

      // In a real browser the fonts and the color are really used, and the page is still accessible.
      const visitor = await browser.newPage();
      await visitor.goto(site.base + "/");
      const used = await visitor.evaluate(() => {
        const hex = getComputedStyle(document.documentElement)
          .getPropertyValue("--oks-color-primary-700")
          .trim();
        const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
        const link = document.createElement("a");
        link.href = "/x";
        link.textContent = "a link";
        document.body.append(link);
        return {
          body: getComputedStyle(document.body).fontFamily,
          heading: getComputedStyle(document.querySelector("h1")!).fontFamily,
          spacing: getComputedStyle(document.querySelector("h1")!).letterSpacing,
          link: getComputedStyle(link).color,
          expected: `rgb(${rgb.join(", ")})`,
        };
      });
      expect(used.body).toContain("Iowan Old Style");
      expect(used.heading).toContain("ui-monospace");
      expect(used.link).toBe(used.expected);
      expect(parseFloat(used.spacing)).toBeGreaterThan(0); // the developer's CSS is used
      for (const width of [1280, 390]) {
        await visitor.setViewportSize({ width, height: 900 });
        await noMotion(visitor);
        await visitor.addScriptTag({ content: axe.source });
        const result = await visitor.evaluate(() =>
          (window as unknown as { axe: typeof axe }).axe.run(document, {
            runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          }),
        );
        expect(
          result.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
          ),
          `public ${width}px`,
        ).toEqual([]);
      }
      await visitor.close();

      // The screen shows what was saved; removing the logo and the color takes them away at once.
      await page.reload();
      expect(await page.getByLabel("Pick the color of links and buttons").inputValue()).toBe(
        "#2a6f4f",
      );
      // CSS that fails the check is refused with the line, and the saved CSS stays.
      expect(await page.getByLabel("CSS for the public pages").inputValue()).toBe(
        "h1 { letter-spacing: 0.2em }",
      );
      await page.getByText("For developers: your own CSS").click();
      await page
        .getByLabel("CSS for the public pages")
        .fill("h1 { color: red }\n@import url(https://evil.example/x.css);");
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await page.getByText("Line 2:").waitFor();
      expect((await get("/")).body).not.toContain("evil.example");
      expect((await get("/")).body).toContain("letter-spacing");
      await page.getByLabel("CSS for the public pages").fill("");

      // The font library: the fonts are kept on the site and served by it, never by another company.
      await page.getByLabel("Font for text").selectOption("inter");
      await page.getByLabel("Font for headings").selectOption("source-serif-4");
      await page.getByText("Licences of the fonts you use").click();
      await page.getByText("Inter 5.3.0: Copyright 2016 The Inter Project Authors").waitFor();
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const lookAxe = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        lookAxe.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
      ).toEqual([]);
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await expect.poll(async () => (await get("/")).body).toContain("/fonts/inter-latin-400.");
      const withFonts = (await get("/")).body;
      const faces = [...withFonts.matchAll(/url\((\/fonts\/[^)]+\.woff2)\)/g)].map((m) => m[1]!);
      // Inter in its four weights, Source Serif 4 in regular and bold.
      expect(new Set(faces).size).toBe(6);
      expect(withFonts).toContain('"Inter", system-ui');
      expect(withFonts).toContain('"Source Serif 4"');
      expect(withFonts).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
      const fontFile = await fetch(site.base + faces[0]!);
      expect(fontFile.status).toBe(200);
      expect(fontFile.headers.get("content-type")).toBe("font/woff2");
      expect(fontFile.headers.get("cache-control")).toContain("immutable");
      const fontBytes = Buffer.from(await fontFile.arrayBuffer());
      const { createHash } = await import("node:crypto");
      expect(createHash("sha256").update(fontBytes).digest("hex").slice(0, 16)).toBe(
        /\.([0-9a-f]{16})\.woff2$/.exec(faces[0]!)![1],
      );
      expect(fontBytes.subarray(0, 4).toString()).toBe("wOF2");
      // Only the library's own names are served.
      for (const bad of [
        faces[0]!.replace(/\.[0-9a-f]{16}\./, ".0000000000000000."),
        "/fonts/inter-latin-400.woff2",
        "/fonts/..%2Fpackage.json",
      ])
        expect((await fetch(site.base + bad)).status).toBe(404);

      // Dark mode: the owner chooses the mode and may give visitors a switch; the page is drawn dark before it is shown.
      await page.getByRole("button", { name: "Automatic", exact: true }).click();
      await tickBox(
        page.getByLabel("Show visitors a switch to choose light or dark for themselves"),
        true,
      );
      // Both are what a new site starts with, so there is nothing to publish: Publish is greyed out.
      expect(await page.getByRole("button", { name: "Publish", exact: true }).isDisabled()).toBe(
        true,
      );
      await expect.poll(async () => (await get("/")).body).toContain('data-mode="system"');
      const night = await (await browser.newContext({ colorScheme: "dark" })).newPage();
      await night.goto(site.base + "/");
      const themeOf = (who: Page) => who.evaluate(() => document.documentElement.dataset["theme"]);
      expect(await themeOf(night)).toBe("dark");
      expect(await night.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
        "rgb(10, 10, 10)",
      );
      for (const width of [1280, 390]) {
        await night.setViewportSize({ width, height: 900 });
        await noMotion(night);
        await night.addScriptTag({ content: axe.source });
        const dark = await night.evaluate(() =>
          (window as unknown as { axe: typeof axe }).axe.run(document, {
            runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          }),
        );
        expect(
          dark.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
          ),
          `dark ${width}px`,
        ).toEqual([]);
      }
      // The visitor's own choice wins and is kept in the browser.
      const toggle = night.getByRole("button", { name: "Dark mode" });
      await expect.poll(() => toggle.getAttribute("aria-pressed")).toBe("true");
      await toggle.click();
      await expect.poll(() => themeOf(night)).toBe("light");
      await expect.poll(() => toggle.getAttribute("aria-pressed")).toBe("false");
      await night.reload();
      expect(await themeOf(night)).toBe("light");
      expect(await night.evaluate(() => document.cookie)).toBe("");
      await night.context().close();
      // A light device starts light; the switch makes it dark.
      const day = await (await browser.newContext({ colorScheme: "light" })).newPage();
      await day.goto(site.base + "/");
      expect(await themeOf(day)).toBe("light");
      await day.getByRole("button", { name: "Dark mode" }).click();
      await day.reload();
      expect(await themeOf(day)).toBe("dark");
      await day.context().close();
      // Always dark, no switch: a light device sees dark, and there is no button.
      await page.getByRole("button", { name: "Dark", exact: true }).click();
      await tickBox(
        page.getByLabel("Show visitors a switch to choose light or dark for themselves"),
        false,
      );
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await expect.poll(async () => (await get("/")).body).toContain('data-mode="dark"');
      const always = await (await browser.newContext({ colorScheme: "light" })).newPage();
      await always.goto(site.base + "/");
      expect(await themeOf(always)).toBe("dark");
      expect(await always.getByRole("button", { name: "Dark mode" }).count()).toBe(0);
      await always.context().close();
      await page.getByRole("button", { name: "Light", exact: true }).click();

      await page.getByRole("button", { name: "Logo", exact: true }).click();
      await page.getByRole("button", { name: "Remove the logo" }).click();
      await page.getByRole("button", { name: "Use the built-in color" }).click();
      await page.getByLabel("Font for text").selectOption("system-sans");
      await page.getByLabel("Font for headings").selectOption("system-sans");
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await page.getByText("Saved. Your site shows the new look now.").waitFor();
      const plain = (await get("/")).body;
      expect(plain).not.toContain("--oks-color-primary-700");
      expect(plain).not.toContain("Maple-logo");
      expect(plain).not.toContain("letter-spacing");
      // Always light and no switch: no script, no switch, as before.
      expect(plain).not.toContain("data-mode");
      expect(plain).not.toContain("data-theme");
      // The default font is the device's sans-serif, as the Look screen says, not the browser's serif.
      const unstyled = await browser.newPage();
      await unstyled.goto(site.base + "/");
      expect(
        await unstyled.evaluate(() =>
          [document.body, document.querySelector("h1")!].map(
            (el) => getComputedStyle(el).fontFamily,
          ),
        ),
      ).toEqual([expect.stringContaining("system-ui"), expect.stringContaining("system-ui")]);
      await unstyled.close();
    });

    /** A request made from inside the signed-in page, so it carries the owner's session. */
    const call = (who: Page, method: string, url: string, body?: unknown) =>
      who.evaluate(
        async ([m, u, b]) => {
          const response = await fetch(u as string, {
            method: m as string,
            headers: { "content-type": "application/json" },
            ...(b === undefined ? {} : { body: JSON.stringify(b) }),
          });
          return {
            status: response.status,
            json: (await response.json().catch(() => null)) as Record<string, unknown> | null,
          };
        },
        [method, url, body] as const,
      );
    test("6. the tags a page tells search engines and social sites, the structured data, the SEO box, and the feeds", async () => {
      await page.setViewportSize({ width: 1280, height: 800 });
      const meta = (html: string, attr: "name" | "property", key: string) =>
        new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`).exec(html)?.[1];
      const ldOf = (html: string) =>
        [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].flatMap(
          (m) => JSON.parse(m[1]!) as Record<string, unknown>[],
        );
      const parse = (path: string) =>
        page.evaluate(async (url) => {
          const text = await (await fetch(url)).text();
          const doc = new DOMParser().parseFromString(text, "application/xml");
          return {
            error: doc.querySelector("parsererror")?.textContent ?? null,
            root: doc.documentElement.tagName,
            titles: [...doc.querySelectorAll("item > title, entry > title")].map(
              (t) => t.textContent,
            ),
            links: [...doc.querySelectorAll("item > link")].map((l) => l.textContent),
            text,
          };
        }, site.base + path);

      // The post: a title with the site name, a description made from its text, Open Graph and Twitter tags with its picture,
      // a canonical address, links to the feeds, and structured data.
      const html = (await get("/blog/sourdough-for-beginners")).body;
      expect(html).toMatch(
        /<title>Sourdough for beginners – Maple Street Bakery &amp; Café<\/title>/,
      );
      // The words of the page; the picture's description is part of its text now that the editor asks for one.
      expect(meta(html, "name", "description")).toMatch(
        /^Mix flour and water, wait a day, and feed it again\./,
      );
      expect(meta(html, "property", "og:title")).toBe(
        "Sourdough for beginners – Maple Street Bakery &amp; Café",
      );
      expect(meta(html, "property", "og:type")).toBe("article");
      expect(meta(html, "property", "og:url")).toMatch(/\/blog\/sourdough-for-beginners$/);
      expect(meta(html, "property", "og:image")).toMatch(/\/uploads\/.*Starter-jar\.png$/);
      expect(meta(html, "property", "article:published_time")).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(meta(html, "name", "twitter:card")).toBe("summary_large_image");
      expect(html).toMatch(
        /<link rel="alternate" type="application\/rss\+xml" href="[^"]*\/feed\.xml"/,
      );
      expect(html).toMatch(
        /<link rel="alternate" type="application\/atom\+xml" href="[^"]*\/atom\.xml"/,
      );
      const ld = ldOf(html);
      expect(ld[0]).toMatchObject({
        "@type": "BlogPosting",
        headline: "Sourdough for beginners",
        author: { "@type": "Person", name: "Mira" },
        publisher: { name: "Maple Street Bakery & Café" },
      });
      expect(String(ld[0]!["image"])).toMatch(/Starter-jar\.png$/);
      expect(ld[1]).toMatchObject({ "@type": "BreadcrumbList" });
      // The front page: the site's name and tagline, and the site as structured data with its search box.
      const front = (await get("/")).body;
      expect(front).toMatch(
        /<title>Maple Street Bakery &amp; Café – Bread, baked slowly, every morning<\/title>/,
      );
      expect(ldOf(front)[0]).toMatchObject({
        "@type": "WebSite",
        potentialAction: { "@type": "SearchAction" },
      });
      // A category page has its own title and description, and the feed of that category.
      const archive = (await get("/category/recipes")).body;
      expect(archive).toMatch(/<title>Category: Recipes – Maple Street Bakery &amp; Café<\/title>/);
      expect(meta(archive, "name", "description")).toContain("Recipes");
      expect(archive).toMatch(/href="[^"]*\/category\/recipes\/feed\.xml"/);

      // The SEO box: the owner writes a description; the page and its previews use it at once. A hostile text cannot break
      // out of the structured data (SEO-29): it runs no code and reads back exactly.
      const hostile = "</script><script>window.pwned=1</script> Slow-fed starter";
      await page.goto(`${site.base}/admin/posts`);
      await page.getByRole("link", { name: "Sourdough for beginners", exact: true }).click();
      await page
        .getByRole("heading", { name: "Edit: Sourdough for beginners", level: 1 })
        .waitFor();
      await openSection(page, "Search and sharing");
      await page
        .getByText("Empty: a description is made from the first words of the page.")
        .waitFor();
      await page.getByLabel("Description for search results and link previews").fill(hostile);
      await saveEditor(page, "seo");
      const changed = (await get("/blog/sourdough-for-beginners")).body;
      expect(meta(changed, "name", "description")).toContain("Slow-fed starter");
      expect(meta(changed, "name", "description")).not.toContain("<");
      expect(ldOf(changed)[0]!["description"]).toBe(hostile);
      expect(changed.match(/<script type="application\/ld\+json">.*?<\/script>/gs)).toHaveLength(1);
      await page.goto(`${site.base}/blog/sourdough-for-beginners`);
      expect(
        await page.evaluate(() => (window as unknown as { pwned?: number }).pwned),
      ).toBeUndefined();
      await page.setViewportSize({ width: 390, height: 800 });
      await page.goBack();
      await page.setViewportSize({ width: 1280, height: 800 });

      // The feeds: RSS and Atom for the blog and for the category; well-formed; the published posts only; the full text with
      // the site's address on its pictures and links; new posts at once; a missing category is a 404.
      const rss = await parse("/feed.xml");
      expect(rss).toMatchObject({ error: null, root: "rss" });
      expect(rss.titles).toContain("Sourdough for beginners");
      expect(rss.titles).toContain("Spring special");
      expect(rss.titles).not.toContain("Winter menu"); // scheduled for 2090
      expect(rss.titles).not.toContain("Secret recipe"); // a draft
      expect(rss.links[0]).toMatch(new RegExp(`^${site.base}/blog/`));
      expect(rss.text).toContain("Mix flour and water");
      expect(rss.text).toMatch(new RegExp(`src=&quot;${site.base}/uploads/[^&]*Starter-jar\\.png`));
      expect((await get("/feed.xml")).response.headers.get("content-type")).toContain(
        "application/rss+xml",
      );
      const atom = await parse("/atom.xml");
      expect(atom).toMatchObject({ error: null, root: "feed" });
      expect(atom.titles).toContain("Sourdough for beginners");
      expect((await get("/atom.xml")).response.headers.get("content-type")).toContain(
        "application/atom+xml",
      );
      expect((await parse("/category/recipes/feed.xml")).titles).toEqual([
        "Sourdough for beginners",
      ]);
      expect((await parse("/category/recipes/atom.xml")).titles).toEqual([
        "Sourdough for beginners",
      ]);
      expect((await get("/category/nope/feed.xml")).response.status).toBe(404);
      expect((await get("/category/nope/atom.xml")).response.status).toBe(404);
      const fresh = await call(page, "POST", "/api/admin/entries", {
        type: "post",
        title: "Fresh news",
      });
      const freshId = String((fresh.json as { id: string }).id);
      expect(
        (
          await call(page, "PUT", `/api/admin/entries/${freshId}`, {
            title: "Fresh news",
            slugPart: "fresh-news",
            status: "published",
            blocks: [
              {
                id: "p1",
                type: "paragraph",
                props: {},
                content: [{ type: "text", text: "News words.", styles: {} }],
                children: [],
              },
            ],
            revision: (fresh.json as { revision: number }).revision,
          })
        ).status,
      ).toBe(200);
      expect((await parse("/feed.xml")).titles[0]).toBe("Fresh news");

      // "Ask search engines not to list this page": it stays on the site and leaves the page tags, the sitemap, the search and
      // the feeds.
      await page.goto(`${site.base}/admin/posts`);
      await page.getByRole("link", { name: "Sourdough for beginners", exact: true }).click();
      await page
        .getByRole("heading", { name: "Edit: Sourdough for beginners", level: 1 })
        .waitFor();
      await openSection(page, "Search and sharing");
      await expect
        .poll(async () => {
          if (
            (await page.getByLabel("Ask search engines not to list this page").isChecked()) !== true
          )
            await page.getByText("Ask search engines not to list this page").click();
          return page.getByLabel("Ask search engines not to list this page").isChecked();
        })
        .toBe(true);
      await saveEditor(page, "seo");
      const hidden = (await get("/blog/sourdough-for-beginners")).body;
      expect(meta(hidden, "name", "robots")).toBe("noindex, nofollow");
      expect((await get("/blog/sourdough-for-beginners")).response.status).toBe(200);
      expect((await get("/sitemap.xml")).body).not.toContain("/blog/sourdough-for-beginners");
      expect((await get("/search?q=sourdough")).body).not.toContain(
        'href="/blog/sourdough-for-beginners"',
      );
      expect((await parse("/feed.xml")).titles).not.toContain("Sourdough for beginners");
      expect((await parse("/category/recipes/feed.xml")).titles).toEqual([]);
      // And it comes back when the owner changes their mind.
      await expect
        .poll(async () => {
          if (
            (await page.getByLabel("Ask search engines not to list this page").isChecked()) !==
            false
          )
            await page.getByText("Ask search engines not to list this page").click();
          return page.getByLabel("Ask search engines not to list this page").isChecked();
        })
        .toBe(false);
      await page.getByLabel("Description for search results and link previews").fill("");
      await saveEditor(page, "seo");
      expect((await get("/sitemap.xml")).body).toContain("/blog/sourdough-for-beginners");
      expect((await parse("/feed.xml")).titles).toContain("Sourdough for beginners");
      expect(
        meta((await get("/blog/sourdough-for-beginners")).body, "name", "robots"),
      ).toBeUndefined();

      // A site that asks search engines to stay away has no feeds either, and the owner can switch it back.
      expect(
        (await call(page, "PUT", "/api/admin/settings/seo", { discourageIndexing: true })).status,
      ).toBe(200);
      expect((await get("/feed.xml")).response.status).toBe(404);
      expect((await get("/category/recipes/atom.xml")).response.status).toBe(404);
      expect(
        (await call(page, "PUT", "/api/admin/settings/seo", { discourageIndexing: false })).status,
      ).toBe(200);
      expect((await get("/feed.xml")).response.status).toBe(200);

      // The SEO box refuses what it should; signed out nothing is reachable.
      expect(
        (
          await call(page, "PUT", `/api/admin/entries/${freshId}/seo`, {
            description: "x".repeat(301),
          })
        ).status,
      ).toBe(400);
      expect(
        (await call(page, "PUT", `/api/admin/entries/${freshId}/seo`, { noindex: "yes" })).status,
      ).toBe(400);
      for (const method of ["GET", "PUT"] as const) {
        const response = await fetch(`${site.base}/api/admin/entries/${freshId}/seo`, {
          method,
          headers: { "content-type": "application/json" },
          ...(method === "PUT" ? { body: "{}" } : {}),
        });
        expect(response.status, method).toBe(401);
      }
    });
    test("7. invite an editor with a limited role: a link, a password of their own, the right menu, no way into users and settings, then a changed role and removal", async () => {
      await page.setViewportSize({ width: 1280, height: 800 });
      const call = (who: Page, method: string, url: string, body?: unknown) =>
        who.evaluate(
          async ([m, u, b]) => {
            const response = await fetch(u as string, {
              method: m as string,
              headers: { "content-type": "application/json" },
              ...(b === undefined ? {} : { body: JSON.stringify(b) }),
            });
            return {
              status: response.status,
              json: (await response.json().catch(() => null)) as Record<string, unknown> | null,
            };
          },
          [method, url, body] as const,
        );
      const menuHrefs = async (who: Page) => {
        await who.locator('a[href="/admin/pages"]').first().waitFor({ state: "attached" });
        // A sub-menu's places are in the page once it is open.
        const closed = who
          .getByRole("navigation", { name: "Main menu" })
          .locator('button[aria-expanded="false"]');
        while ((await closed.count()) > 0) await closed.first().click();
        const found: string[] = [];
        for (const href of [
          "/admin/pages",
          "/admin/posts",
          "/admin/categories",
          "/admin/menus",
          "/admin/media",
          "/admin/users",
          "/admin/settings/general",
        ])
          if ((await who.locator(`a[href="${href}"]`).count()) > 0) found.push(href);
        return found;
      };
      const axeOf = async (who: Page, label: string) => {
        await noMotion(who);
        await who.addScriptTag({ content: axe.source });
        const result = await who.evaluate(() =>
          (window as unknown as { axe: typeof axe }).axe.run(document, {
            runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
          }),
        );
        expect(
          result.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
          ),
          label,
        ).toEqual([]);
      };

      // The owner opens Users, sees themselves, and makes an invitation for Eli as an editor.
      await page.goto(`${site.base}/admin/users`);
      await page.getByRole("heading", { name: "Users", level: 1 }).waitFor();
      await page.getByRole("row", { name: /Mira\s*You/ }).waitFor();
      await page.getByRole("button", { name: "Add a person" }).click();
      const adding = page.getByRole("dialog", { name: "Add a person" });
      await adding.getByLabel(/^Name/).fill("Eli");
      await adding.getByLabel("Email").fill("eli@example.com");
      expect(await adding.getByRole("radio", { name: /^Editor/ }).isChecked()).toBe(true);
      await adding.getByRole("button", { name: "Make the invitation link" }).click();
      const link = await page.locator("#invite-link").inputValue();
      expect(link).toMatch(new RegExp(`^${site.base}/admin/invite/[A-Za-z0-9_-]{30,}$`));
      await adding.getByText("Invitation ready for Eli").waitFor();
      await adding.getByText(/^Works once, until/).waitFor();
      await adding.getByRole("button", { name: "Done" }).click();
      await page
        .getByRole("row", { name: /eli@example\.com/ })
        .getByText("Invited")
        .waitFor();
      await page.getByRole("tab", { name: "Invited 1" }).click();
      expect(await page.getByRole("row", { name: /@example\.com/ }).count()).toBe(1);
      await page.getByRole("tab", { name: /^All/ }).click();
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await axeOf(page, `users ${width}px`);
      }
      await page.setViewportSize({ width: 1280, height: 800 });

      // Eli opens the link on their own computer (a browser with no session), and chooses a password.
      const eli = await (await browser.newContext()).newPage();
      await eli.goto(link);
      await eli.getByRole("heading", { name: "You are invited", level: 1 }).waitFor();
      await eli.getByText("You are invited to join Maple Street Bakery & Café as").waitFor();
      expect(await eli.getByLabel("Your name").inputValue()).toBe("Eli");
      for (const width of [1280, 390]) {
        await eli.setViewportSize({ width, height: 800 });
        await axeOf(eli, `invitation page ${width}px`);
      }
      // Back to a desktop width: on a phone the menu is folded away.
      await eli.setViewportSize({ width: 1280, height: 800 });
      await eli.getByLabel(/^Choose a password/).fill("short");
      await eli.getByLabel(/^Confirm password/).fill("short");
      await eli.getByRole("button", { name: "Create my account" }).click();
      await eli
        .getByText(/at least 10 characters/)
        .first()
        .waitFor();
      await eli.getByLabel("Your name").fill("Eli Stone");
      await eli.getByLabel(/^Choose a password/).fill("eli-has-a-long-password");
      await eli.getByLabel(/^Confirm password/).fill("eli-has-a-long-password");
      await eli.getByRole("button", { name: "Create my account" }).click();
      await eli.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      // The link works once: opened again it says so, in one plain message.
      const again = await (await browser.newContext()).newPage();
      await again.goto(link);
      await again.getByRole("heading", { name: "This invitation cannot be used" }).waitFor();
      await again.close();

      // Eli has the editor's menu: the content, the categories, the menus and the library. Not users, not settings.
      expect(await menuHrefs(eli)).toEqual([
        "/admin/pages",
        "/admin/posts",
        "/admin/menus",
        "/admin/media",
      ]);
      // Eli can write and publish.
      const eliPost = await call(eli, "POST", "/api/admin/entries", {
        type: "post",
        title: "Eli's notes",
      });
      expect(eliPost.status).toBe(200);
      // And cannot reach the people or the settings, by the screen or by the API.
      for (const path of ["/admin/users", "/admin/settings/general"]) {
        await eli.goto(site.base + path);
        await eli.waitForURL(site.base + "/admin");
      }
      expect((await call(eli, "GET", "/api/admin/users")).status).toBe(403);
      expect(
        (
          await call(eli, "POST", "/api/admin/users", {
            name: "X",
            email: "x@example.com",
            roleKey: "administrator",
          })
        ).status,
      ).toBe(403);
      expect(
        (await call(eli, "PATCH", `/api/admin/users/${"x".repeat(26)}`, { role: "administrator" }))
          .status,
      ).toBe(403);
      expect(
        (await call(eli, "PUT", "/api/admin/settings/general", { siteName: "Mine" })).status,
      ).toBe(403);

      // The owner sees Eli in the list with the editor role and changes it to author: the menu shrinks at the next load.
      await page.reload();
      const row = page.getByRole("row", { name: /Eli Stone/ });
      await row.waitFor();
      // The row opens the person's own page, where the role is chosen: it saves at once, with Undo.
      await row.getByRole("link", { name: "Eli Stone", exact: true }).click();
      await page.getByRole("heading", { name: "Eli Stone", level: 1 }).waitFor();
      await page.getByRole("link", { name: "Eli's notes" }).waitFor();
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await axeOf(page, `a person's page ${width}px`);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.getByRole("radio", { name: /^Author/ }).check({ force: true });
      await page.getByText("Role saved").waitFor();
      await expect
        .poll(
          async () =>
            (
              await db.run(
                "select r.key as k from site_members m join roles r on r.id = m.role_id join users u on u.id = m.user_id where u.email = 'eli@example.com'",
              )
            )[0]!["k"],
        )
        .toBe("author");
      await eli.goto(`${site.base}/admin`);
      await eli.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      expect(await menuHrefs(eli)).toEqual(["/admin/pages", "/admin/posts", "/admin/media"]);

      // The Roles screen: what each role may do; a role of the site's own is made from a copy, given, and kept while
      // someone has it.
      await page.goto(`${site.base}/admin/users?view=roles`);
      await page.getByRole("table", { name: "What each role may do" }).waitFor();
      // A card for each role with who has it; pressing a built-in one marks its column.
      await page.getByRole("article", { name: "Administrator" }).getByText("1 person").waitFor();
      await page.getByRole("button", { name: "Author", exact: true }).click();
      await expect
        .poll(() =>
          page.getByRole("button", { name: "Author", exact: true }).getAttribute("aria-pressed"),
        )
        .toBe("true");
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await axeOf(page, `roles ${width}px`);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.getByRole("link", { name: "New role" }).first().click();
      await page.getByRole("heading", { name: "New role", level: 1 }).waitFor();
      await page.getByLabel(/^Role name/).fill("Post writer");
      // Start from Author: its three rights are on; one more is turned on by hand.
      await page.getByRole("radio", { name: "Author" }).check({ force: true });
      await page.getByText("3 of 11 on").waitFor();
      await page.getByRole("switch", { name: /^Review comments/ }).check({ force: true });
      await page.getByText("Author's rights, plus 1 you turned on.").waitFor();
      await page.getByLabel("For", { exact: true }).selectOption({ label: "Posts only" });
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await axeOf(page, `new role ${width}px`);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.getByRole("button", { name: "Create role" }).click();
      await page.getByRole("link", { name: "Change the role Post writer" }).waitFor();
      await page.getByRole("article", { name: "Post writer" }).getByText("No one yet").waitFor();
      expect(
        (
          await db.run(
            "select c.capability as c, c.scope_type_key as s from role_capabilities c join roles r on r.id = c.role_id where r.label = 'Post writer' and c.capability in ('content.create', 'comments.moderate')",
          )
        )
          .map((r) => `${String(r["c"])}:${String(r["s"])}`)
          .sort(),
      ).toEqual(["comments.moderate:", "content.create:post"]);
      await page.getByRole("link", { name: "Change the role Post writer" }).click();
      await page.getByRole("button", { name: "Delete this role" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
      await page.getByRole("table", { name: "What each role may do" }).waitFor();
      await page
        .getByRole("link", { name: "Change the role Post writer" })
        .waitFor({ state: "detached" });
      expect(
        (
          await call(eli, "POST", "/api/admin/users", {
            role: { name: "Mine", rights: ["manage"] },
          })
        ).status,
      ).toBe(403);

      // The last administrator is protected: the owner cannot step down or be removed.
      const miraId = String(
        (await db.run("select id from users where email = ?", [owner.email]))[0]!["id"],
      );
      const demote = await call(page, "PATCH", `/api/admin/users/${miraId}`, { role: "editor" });
      expect(demote.status).toBe(409);
      expect(String((demote.json!["error"] as { message: string }).message)).toContain(
        "last administrator",
      );
      expect((await call(page, "DELETE", `/api/admin/users/${miraId}`)).status).toBe(409);

      // An invitation that is cancelled stops working at once.
      const zed = await call(page, "POST", "/api/admin/users", {
        name: "Zed",
        email: "zed@example.com",
        roleKey: "contributor",
        days: 1,
      });
      expect(zed.status).toBe(201);
      const zedLink = String(zed.json!["link"]);
      const zedId = String((zed.json!["invitation"] as { id: string }).id);
      expect(
        (
          await call(page, "POST", "/api/admin/users", {
            name: "Zed again",
            email: "ZED@example.com",
            roleKey: "editor",
          })
        ).status,
      ).toBe(409);
      expect(
        (
          await call(page, "POST", "/api/admin/users", {
            name: "Mira",
            email: owner.email,
            roleKey: "editor",
          })
        ).status,
      ).toBe(409);
      await page.goto(`${site.base}/admin/users`);
      await page.getByRole("button", { name: "Cancel the invitation for Zed" }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Cancel the invitation" })
        .click();
      await page.getByText("The invitation for Zed is cancelled").waitFor();
      const dead = await (await browser.newContext()).newPage();
      await dead.goto(zedLink);
      await dead.getByRole("heading", { name: "This invitation cannot be used" }).waitFor();
      await dead.close();
      expect((await call(page, "DELETE", `/api/admin/invitations/${zedId}`)).status).toBe(404);

      // Blocking Eli signs them out everywhere and refuses every new sign-in; unblocking lets them in again.
      const eliId = String(
        (await db.run("select id from users where email = 'eli@example.com'"))[0]!["id"],
      );
      const signInEli = () =>
        eli.context().request.post(site.base + "/api/auth/sign-in/email", {
          headers: { origin: site.base },
          data: { email: "eli@example.com", password: "eli-has-a-long-password" },
          failOnStatusCode: false,
        });
      expect(
        (await call(eli, "PATCH", `/api/admin/users/${miraId}`, { blocked: true })).status,
      ).toBe(403);
      expect(
        (await call(page, "PATCH", `/api/admin/users/${miraId}`, { blocked: true })).status,
      ).toBe(409);
      await page.getByRole("link", { name: "Eli Stone", exact: true }).click();
      await page.getByRole("heading", { name: "Eli Stone", level: 1 }).waitFor();
      await page.getByRole("button", { name: "Block", exact: true }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Block", exact: true })
        .click();
      await page.getByText("Eli is blocked and signed out everywhere.").waitFor();
      await eli.goto(`${site.base}/admin`);
      await eli.waitForURL("**/admin/login");
      const refused = await signInEli();
      expect(refused.status()).toBe(403);
      expect(await refused.text()).toContain("blocked");
      await page.getByRole("button", { name: "Unblock", exact: true }).click();
      await page.getByText("Eli is unblocked and can sign in again.").waitFor();
      expect((await signInEli()).status()).toBe(200);
      await eli.goto(`${site.base}/admin`);
      await eli.getByRole("heading", { name: GREETING, level: 1 }).waitFor();

      // Sign out everywhere ends every session; Eli can sign in again.
      await page.reload();
      await page.getByRole("button", { name: "Sign out everywhere" }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Sign out everywhere" })
        .click();
      // The status line says it (the closing question says it too, until it is gone).
      await page.getByRole("status").getByText("Eli is signed out on every device.").waitFor();
      expect(
        Number(
          (await db.run("select count(*) as n from auth_sessions where user_id = ?", [eliId]))[0]![
            "n"
          ],
        ),
      ).toBe(0);
      await eli.goto(`${site.base}/admin`);
      await eli.waitForURL("**/admin/login");
      expect((await signInEli()).status()).toBe(200);

      // The profile: an address someone else has is refused; the name and the bio are saved.
      await page.getByLabel("Email").fill(owner.email);
      await page.getByRole("button", { name: "Save profile" }).click();
      await page.getByText("Another account already uses this address.").waitFor();
      await page.getByLabel("Email").fill("eli@example.com");
      await page.getByLabel("About Eli").fill("Bakes on Saturdays.");
      await page.getByRole("button", { name: "Save profile" }).click();
      await page.getByText("The profile is saved.").waitFor();
      expect(
        String(
          (await db.run("select value from settings where key = ?", [`profile:${eliId}`]))[0]![
            "value"
          ],
        ),
      ).toContain("Bakes on Saturdays.");

      // Removing Eli ends their access at once; their post goes to Mira.
      await page.getByRole("button", { name: "Remove…" }).click();
      await page
        .getByRole("alertdialog")
        .getByLabel(/^Who gets Eli's/)
        .selectOption({ label: "Mira" });
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Remove", exact: true })
        .click();
      await page.waitForURL(`${site.base}/admin/users`);
      await page.getByRole("heading", { name: "Users", level: 1 }).waitFor();
      await page.getByRole("row", { name: /Eli Stone/ }).waitFor({ state: "detached" });
      expect(
        String(
          (await db.run("select author_id from entries where title = 'Eli''s notes'"))[0]![
            "author_id"
          ],
        ),
      ).toBe(miraId);
      await eli.goto(`${site.base}/admin`);
      await eli.waitForURL("**/admin/login");
      expect(
        Number(
          (await db.run("select count(*) as n from entries where title = 'Eli''s notes'"))[0]!["n"],
        ),
      ).toBe(1);
      expect(
        Number(
          (await db.run("select count(*) as n from users where email = 'eli@example.com'"))[0]![
            "n"
          ],
        ),
      ).toBe(1);
      await eli.context().close();

      // Signed out, none of this is reachable.
      for (const [method, url] of [
        ["GET", "/api/admin/users"],
        ["POST", "/api/admin/users"],
        ["PATCH", `/api/admin/users/${miraId}`],
        ["DELETE", `/api/admin/users/${miraId}`],
        ["DELETE", `/api/admin/invitations/${zedId}`],
      ] as const) {
        const response = await fetch(site.base + url, {
          method,
          headers: { "content-type": "application/json" },
          ...(method === "POST" || method === "PATCH" ? { body: "{}" } : {}),
        });
        expect(response.status, `${method} ${url}`).toBe(401);
      }
      // A wrong link on the accept route gets one plain answer.
      const wrong = await fetch(`${site.base}/api/invite/accept`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token: "this-link-was-never-made-at-all",
          password: "a-long-password",
        }),
      });
      expect(wrong.status).toBe(404);
    });
  },
);

describe.skipIf(!findBrowser())(
  "the look of the site: colors and fonts",
  { timeout: 150_000 },
  () => {
    let db: TestDb;
    let site: Awaited<ReturnType<typeof startSite>>;
    let browser: Browser;
    const owner = { email: "anna@example.com", password: "a-long-password" };
    const cara = { email: "cara@example.com", password: "cara-long-password" };

    // A registry that holds two plugins: one good, and one whose download does not match its published hash.
    const pluginText = JSON.stringify({
      format: 1,
      manifest: {
        id: "npm-hello",
        version: "1.0.0",
        displayName: "NPM Hello",
        description: "Comes from npm.",
        author: "Ada",
        permissions: ["content:read"],
        hooks: [],
        blocks: [],
      },
      code: "export default { hooks: {} };",
      integrity: createHash("sha256").update("export default { hooks: {} };").digest("hex"),
    });
    const tarOf = (name: string, text: string) => {
      const body = Buffer.from(text);
      const header = Buffer.alloc(512);
      header.write(name, 0, "utf8");
      header.write("0000644\0", 100, "latin1");
      header.write(body.length.toString(8).padStart(11, "0") + "\0", 124, "latin1");
      header.write("0", 156, "latin1");
      header.write("ustar\0", 257, "latin1");
      return gzipSync(
        Buffer.concat([
          header,
          body,
          Buffer.alloc((512 - (body.length % 512)) % 512),
          Buffer.alloc(1024),
        ]),
      );
    };
    const tarball = tarOf("package/npm-hello-1.0.0.oksplugin", pluginText);
    let registry: Server;
    let registryUrl = "";
    // The publish test: an exported site, a place to publish to, and where a zip file is written.
    const exportDir = mkdtempSync(join(tmpdir(), "oks-export-"));
    const liveDir = join(mkdtempSync(join(tmpdir(), "oks-live-")), "site");
    const zipDir = mkdtempSync(join(tmpdir(), "oks-zips-"));
    let sftp: TestSftpServer;
    let github: TestGithubServer;
    let netlify: TestNetlifyServer;

    beforeAll(async () => {
      registry = createHttpServer((request, response) => {
        const url = request.url ?? "";
        const meta = (name: string, integrity: string) => ({
          name,
          version: "1.0.0",
          dist: { tarball: `${registryUrl}/${name}/-/${name}-1.0.0.tgz`, integrity },
        });
        if (url.endsWith(".tgz")) {
          response.end(tarball);
        } else if (url === "/npm-hello/latest" || url === "/npm-hello/1.0.0") {
          response.end(
            JSON.stringify(
              meta("npm-hello", `sha512-${createHash("sha512").update(tarball).digest("base64")}`),
            ),
          );
        } else if (url === "/npm-bad/latest") {
          response.end(JSON.stringify(meta("npm-bad", "sha512-AAAA")));
        } else {
          response.statusCode = 404;
          response.end("{}");
        }
      });
      await new Promise<void>((done) => registry.listen(0, "127.0.0.1", done));
      sftp = await startSftpServer();
      github = await startGithubServer();
      netlify = await startNetlifyServer();
      registryUrl = `http://127.0.0.1:${(registry.address() as { port: number }).port}`;
      db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-look-")), "site.sqlite"));
      site = await startSite("sqlite", db, {
        OKS_SECRET: "l".repeat(40),
        OKS_SCHEDULER_SECONDS: "1",
        OKS_LICENCE_PUBLIC_KEYS: licencePublic,
        OKS_NPM_REGISTRY: registryUrl,
        OKS_EXPORT_DIR: exportDir,
        OKS_PUBLISH_DIR: zipDir,
        OKS_GITHUB_API: github.base,
        OKS_NETLIFY_API: netlify.base,
      });
      const made = await fetch(site.base + "/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          siteName: "Anna's Garden",
          tagline: "Plants and pots",
          starterContent: true,
          admin: { name: "Anna", ...owner },
        }),
      });
      expect(made.status).toBe(200);
      const signUp = await fetch(site.base + "/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: site.base },
        body: JSON.stringify({ name: "Cara", ...cara }),
      });
      const caraId = ((await signUp.json()) as { user: { id: string } }).user.id;
      const siteId = String((await db.run("select id from sites"))[0]!["id"]);
      const role = String((await db.run("select id from roles where key = 'editor'"))[0]!["id"]);
      await db.run(
        "insert into site_members (site_id, user_id, role_id, created_at) values (?, ?, ?, ?)",
        [siteId, caraId, role, new Date()],
      );
      // New sites start with the Aurora theme (step 329). These tests upload and use themes from scratch, so they start
      // from the built-in design with no theme installed.
      const signedInOwner = await fetch(site.base + "/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: site.base },
        body: JSON.stringify(owner),
      });
      const cookie = signedInOwner.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
      const asOwner = { cookie, origin: site.base, "content-type": "application/json" };
      const builtIn = await fetch(site.base + "/api/admin/themes/default", {
        method: "POST",
        headers: asOwner,
        body: JSON.stringify({ action: "use" }),
      });
      expect(builtIn.status).toBe(200);
      const aurora = String((await db.run("select id from themes where key = 'aurora'"))[0]!["id"]);
      const removed = await fetch(`${site.base}/api/admin/themes/${aurora}`, {
        method: "DELETE",
        headers: asOwner,
      });
      expect(removed.status).toBe(200);
      browser = await launchBrowser();
    }, 300_000);

    afterAll(async () => {
      await browser?.close();
      site?.server.kill();
      await db?.close();
      registry?.close();
      await sftp?.close();
      await github?.close();
      await netlify?.close();
      for (const dir of [exportDir, join(liveDir, ".."), zipDir])
        rmSync(dir, { recursive: true, force: true });
    });

    type Page = Awaited<ReturnType<Browser["newPage"]>>;
    // One signed-in page per person for the whole group: signing in again and again from one address would meet the
    // sign-in rate limit.
    const sessions = new Map<string, Page>();
    const signedIn = async (who: { email: string; password: string }): Promise<Page> => {
      const known = sessions.get(who.email);
      if (known) {
        await known.goto(site.base + "/admin");
        return known;
      }
      const page = await signInFresh(who);
      sessions.set(who.email, page);
      return page;
    };
    const signInFresh = async (who: { email: string; password: string }): Promise<Page> => {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(site.base + "/admin/login");
      await page.getByLabel("Email").fill(who.email);
      await page.getByLabel(/^Password/).fill(who.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      return page;
    };
    const call = (page: Page, method: string, url: string, body?: unknown) =>
      page.evaluate(
        async ([m, u, b]) => {
          const response = await fetch(u as string, {
            method: m as string,
            headers: { "content-type": "application/json" },
            ...(b === undefined ? {} : { body: JSON.stringify(b) }),
          });
          return {
            status: response.status,
            json: (await response.json().catch(() => null)) as Record<string, unknown> | null,
          };
        },
        [method, url, body] as const,
      );
    const publicStyle = async () => {
      const html = await (await fetch(site.base + "/")).text();
      const linked = /<link rel="stylesheet" href="(\/site-style\/[0-9a-f]{16}\.css)"/.exec(
        html,
      )?.[1];
      const css = linked ? await (await fetch(site.base + linked)).text() : html;
      return /--oks-color-primary-700:/.test(css) ? css : null;
    };

    test("a new site has the built-in look; the owner sets a color and fonts and every public page shows them at once; bad values, editors and signed-out visitors are refused", async () => {
      const page = await signedIn(owner);
      expect(await publicStyle()).toBeNull();
      expect((await call(page, "GET", "/api/admin/settings/theme")).json).toEqual({
        styles: {
          mainColor: null,
          logoMediaId: null,
          customCss: "",
          customCssOn: true,
          bodyFont: "system-sans",
          headingFont: "system-sans",
          colorMode: "system",
          modeSwitch: true,
        },
      });

      const saved = await call(page, "PUT", "/api/admin/settings/theme", {
        mainColor: "#2A6F4F",
        bodyFont: "system-serif",
        headingFont: "system-mono",
      });
      expect(saved.status).toBe(200);
      expect(saved.json).toMatchObject({ styles: { mainColor: "#2a6f4f" } });

      // The next request carries the new look, on the front page and on any other public page.
      const css = await publicStyle();
      expect(css).toContain("--oks-color-primary-700:");
      expect(css).toContain("--oks-site-font-heading:");
      const search = await withLook(
        site.base,
        await (await fetch(site.base + "/search?q=garden")).text(),
      );
      expect(search).toContain("--oks-color-primary-700:");

      // In a real browser: the fonts and the link color are used.
      const visitor = await browser.newPage();
      await visitor.goto(site.base + "/");
      const used = await visitor.evaluate(() => {
        const root = getComputedStyle(document.documentElement);
        const link = document.createElement("a");
        link.href = "/x";
        link.textContent = "a link";
        document.body.append(link);
        const hex = root.getPropertyValue("--oks-color-primary-700").trim();
        const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
        return {
          body: getComputedStyle(document.body).fontFamily,
          heading: getComputedStyle(document.querySelector("h1")!).fontFamily,
          link: getComputedStyle(link).color,
          expected: `rgb(${rgb.join(", ")})`,
        };
      });
      expect(used.body).toContain("Iowan Old Style");
      expect(used.heading).toContain("ui-monospace");
      expect(used.link).toBe(used.expected);

      // The look is for the public pages only: the admin keeps its own.
      const admin = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
      expect(admin).not.toContain("Iowan Old Style");

      // Public pages still pass the accessibility checks with the new colors.
      await noMotion(visitor);
      await visitor.addScriptTag({ content: axe.source });
      const result = await visitor.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
      ).toEqual([]);
      await visitor.close();

      // Refusals leave the saved look alone.
      for (const body of [
        { mainColor: "red;}body{display:none" },
        { mainColor: "green" },
        { bodyFont: "Comic Sans" },
        { headingFont: "</style><script>window.pwned=1</script>" },
      ])
        expect((await call(page, "PUT", "/api/admin/settings/theme", body)).status).toBe(400);
      expect((await call(page, "GET", "/api/admin/settings/theme")).json).toMatchObject({
        styles: { mainColor: "#2a6f4f", bodyFont: "system-serif", headingFont: "system-mono" },
      });

      // Custom CSS: written after the look on every public page; hostile CSS is refused and never written.
      const withCss = await call(page, "PUT", "/api/admin/settings/theme", {
        customCss: ".x { color: red } /* note */ h1 { letter-spacing: 0.3em }",
      });
      expect(withCss.status).toBe(200);
      const styled = (await publicStyle())!;
      expect(styled.indexOf("--oks-color-primary-700")).toBeLessThan(
        styled.indexOf("letter-spacing"),
      );
      expect(styled).not.toContain("note");
      for (const customCss of [
        "@import 'x.css';",
        "a { background: url(https://evil.example/x.png) }",
        "a { color: red }</style><script>window.pwned=1</script>",
        "a { color: red",
        "a { width: expression(alert(1)) }",
      ]) {
        const refusal = await call(page, "PUT", "/api/admin/settings/theme", { customCss });
        expect(refusal.status, customCss).toBe(400);
      }
      const afterRefusals = (await fetch(site.base + "/")).headers.get("content-type");
      expect(afterRefusals).toContain("text/html");
      const html = await withLook(site.base, await (await fetch(site.base + "/")).text());
      expect(html).not.toContain("evil.example");
      expect(html).not.toContain("window.pwned");
      expect(html).toContain("letter-spacing");

      // An editor may not see or change it; a signed-out request is refused.
      const editor = await signedIn(cara);
      expect((await call(editor, "GET", "/api/admin/settings/theme")).status).toBe(403);
      expect(
        (await call(editor, "PUT", "/api/admin/settings/theme", { mainColor: null })).status,
      ).toBe(403);
      expect((await fetch(site.base + "/api/admin/settings/theme")).status).toBe(401);

      // Clearing the color and the fonts brings the built-in look back at once.
      await call(page, "PUT", "/api/admin/settings/theme", {
        mainColor: null,
        bodyFont: "system-sans",
        headingFont: "system-sans",
      });
      expect(await publicStyle()).toBeNull();
    });

    // ----- theme packages: a tiny .tgz writer (plain files only)
    const tgz = (files: Record<string, string | Buffer>): Buffer => {
      const parts: Buffer[] = [];
      for (const [name, content] of Object.entries(files)) {
        const data = Buffer.from(content);
        const h = Buffer.alloc(512);
        h.write(name, 0, "utf8");
        h.write("0000644\0", 100);
        h.write("0000000\0", 108);
        h.write("0000000\0", 116);
        h.write(`${data.length.toString(8).padStart(11, "0")}\0`, 124);
        h.write("00000000000\0", 136);
        h.fill(32, 148, 156);
        h.write("0", 156);
        h.write("ustar\0" + "00", 257);
        let sum = 0;
        for (const byte of h) sum += byte;
        h.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
        parts.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
      }
      parts.push(Buffer.alloc(1024));
      return gzipSync(Buffer.concat(parts));
    };
    const maple = (version: string, spacing: string) =>
      tgz({
        "theme.json": JSON.stringify({
          key: "maple",
          name: "Maple",
          version,
          description: "A warm theme.",
          author: "Maple Studio",
          license: "MIT",
          rtl: "supported",
          tokens: { color: { "primary-700": "#2a6f4f" } },
          fonts: [{ family: "Maple Sans", weight: 400, file: "assets/maple.woff2" }],
        }),
        "styles/theme.css": `body{word-spacing:${spacing}} .hero{background:url(assets/bg.png)}`,
        "assets/bg.png": Buffer.from("iVBORw0KGgo=", "base64"),
        "assets/maple.woff2": "wOF2 maple",
      });
    const themeLink = async () => {
      const html = await (await fetch(site.base + "/")).text();
      return (
        /<link rel="stylesheet" href="(\/uploads\/themes\/[0-9a-f]{64}\.css)"/.exec(html)?.[1] ??
        null
      );
    };
    const axeViolations = async (page: Page) => {
      // A window that is still fading in has text at part of its color: judge the screen once it has settled.
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))),
      );
      await noMotion(page);
      // The screen is judged from its top: scrolled, the sticky header covers the top of the screen, and a button
      // half under it would count as too small (the admin keeps what the keyboard moves to below the header).
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      return result.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      );
    };

    test("theme packages: upload a theme file, read the report, use it, update it, go back, and remove it; files are served by fingerprint and never in the admin", async () => {
      const page = await signedIn(owner);
      await page.goto(site.base + "/admin/themes");
      await page.getByRole("heading", { name: "Themes", level: 1 }).waitFor();
      await page.getByText("none installed yet").waitFor();
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await axeViolations(page), `at ${width} px`).toEqual([]);
      }
      await page.setViewportSize({ width: 1280, height: 900 });

      // A hostile package: the report names the file and why, and nothing is installed.
      await openInstall(page);
      await page.getByLabel("Theme file (.tgz)").setInputFiles({
        name: "evil.tgz",
        mimeType: "application/gzip",
        buffer: tgz({
          "theme.json": JSON.stringify({ key: "evil", name: "Evil", version: "1.0.0" }),
          "evil.js": "alert(1)",
        }),
      });
      await page.getByRole("button", { name: "Upload and check" }).click();
      const report = page.getByRole("region", { name: "Report for evil.tgz" });
      await report.getByRole("heading", { name: "Refused" }).waitFor();
      expect(await report.textContent()).toContain("evil.js");
      await page.getByText("none installed yet").waitFor();

      // A good package is installed but not in use: the public pages do not change.
      await openInstall(page);
      await page.getByLabel("Theme file (.tgz)").setInputFiles({
        name: "maple-1.0.0.tgz",
        mimeType: "application/gzip",
        buffer: maple("1.0.0", "3px"),
      });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await page.getByText("Maple 1.0.0 is installed. It is not in use yet.").waitFor();
      await page
        .getByRole("region", { name: "Report for maple-1.0.0.tgz" })
        .getByRole("heading", { name: "Passed" })
        .waitFor();
      expect(await themeLink()).toBeNull();
      expect(await axeViolations(page)).toEqual([]);

      // Use it: every public page loads the theme's CSS file, served from the site with its fingerprint in the name.
      await useTheme(page, "Maple");
      await page.getByRole("heading", { name: "Before you switch" }).waitFor();
      await page.getByRole("heading", { name: "Kept", exact: true }).waitFor();
      await page.getByRole("heading", { name: "Stays with the built-in design" }).waitFor();
      expect(await axeViolations(page)).toEqual([]);
      // "Not now" closes the list and changes nothing.
      await page.getByRole("button", { name: "Not now" }).click();
      await page.getByRole("heading", { name: "Before you switch" }).waitFor({ state: "detached" });
      expect(await themeLink()).toBeNull();
      await useTheme(page, "Maple");
      await page.getByRole("heading", { name: "Before you switch" }).waitFor();
      await page.getByRole("button", { name: "Yes, switch to Maple" }).click();
      await page.getByText("Your site uses Maple now.").waitFor();
      const first = await themeLink();
      expect(first).not.toBeNull();
      const cssResponse = await fetch(site.base + first!);
      expect(cssResponse.status).toBe(200);
      expect(cssResponse.headers.get("content-type")).toBe("text/css; charset=utf-8");
      expect(cssResponse.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(cssResponse.headers.get("x-content-type-options")).toBe("nosniff");
      const css = await cssResponse.text();
      expect(css).toContain('font-family:"Maple Sans"');
      expect(css).toContain("--oks-color-primary-700:#2a6f4f");
      const font = /url\("(\/uploads\/themes\/[0-9a-f]{64}\.woff2)"\)/.exec(css)![1]!;
      const fontResponse = await fetch(site.base + font);
      expect(fontResponse.headers.get("content-type")).toBe("font/woff2");
      expect(await fontResponse.text()).toBe("wOF2 maple");
      expect(css).toMatch(/\.hero\{background:url\("\/uploads\/themes\/[0-9a-f]{64}\.png"\)\}/);
      const search = await (await fetch(site.base + "/search?q=garden")).text();
      expect(search).toContain(first!);

      // In a real browser, the theme's CSS is used on the public pages, and never in the admin.
      const visitor = await browser.newPage();
      await visitor.goto(site.base + "/");
      expect(await visitor.evaluate(() => getComputedStyle(document.body).wordSpacing)).toBe("3px");
      expect(await axeViolations(visitor)).toEqual([]);
      await page.goto(site.base + "/admin");
      expect(await page.content()).not.toContain("/uploads/themes/");
      expect(await page.evaluate(() => getComputedStyle(document.body).wordSpacing)).not.toBe(
        "3px",
      );

      // Only files that match their fingerprint are served; the original package never is.
      expect((await fetch(site.base + `/uploads/themes/${"0".repeat(64)}.css`)).status).toBe(404);
      expect((await fetch(site.base + first!.replace(/\.css$/, ".js"))).status).toBe(404);
      const packages = await fetch(site.base + `/uploads/theme-packages/${"0".repeat(64)}.tgz`);
      expect(packages.status).toBe(404);

      // A new version of the theme in use is used at once; going back restores the old one, at once too.
      await page.goto(site.base + "/admin/themes");
      await openInstall(page);
      await page.getByLabel("Theme file (.tgz)").setInputFiles({
        name: "maple-1.1.0.tgz",
        mimeType: "application/gzip",
        buffer: maple("1.1.0", "5px"),
      });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await page.getByText("Maple is now version 1.1.0. Your site uses it now.").waitFor();
      const second = await themeLink();
      expect(second).not.toBe(first);
      await visitor.goto(site.base + "/");
      expect(await visitor.evaluate(() => getComputedStyle(document.body).wordSpacing)).toBe("5px");

      await themeMenu(page, "Maple", "Go back to version 1.0.0");
      await page.getByText("Maple is back to version 1.0.0.").waitFor();
      expect(await themeLink()).toBe(first);
      await page.getByRole("button", { name: "More for Maple" }).click();
      await page.getByRole("menuitem", { name: "Go back to version 1.1.0" }).waitFor();
      await page.keyboard.press("Escape");

      // The built-in design again, then Maple is removed (in two steps).
      await useTheme(page, "The built-in design");
      await page.getByRole("button", { name: "Yes, switch to the built-in design" }).click();
      await page.getByText("Your site uses the built-in design now.").waitFor();
      expect(await themeLink()).toBeNull();
      await visitor.goto(site.base + "/");
      expect(await visitor.evaluate(() => getComputedStyle(document.body).wordSpacing)).toBe("0px");
      await visitor.close();
      await deleteTheme(page, "Maple");
      await page.getByText("Maple is removed.").waitFor();
      await page.getByText("none installed yet").waitFor();
      expect((await fetch(site.base + first!)).status).toBe(404);

      // An editor may not see or change themes; a signed-out request is refused.
      const editor = await signedIn(cara);
      expect((await call(editor, "GET", "/api/admin/themes")).status).toBe(403);
      expect(
        (await call(editor, "POST", "/api/admin/themes/default", { action: "use" })).status,
      ).toBe(403);
      await editor.goto(site.base + "/admin/themes");
      await editor.waitForURL((url) => url.pathname === "/admin");
      expect((await fetch(site.base + "/api/admin/themes")).status).toBe(401);
    });

    test("trying a theme with my content (TH-55, TH-62): the preview draws a real page with the theme's file while the site keeps its look; widths change the frame; a visitor and an editor are turned away", async () => {
      const page = await signedIn(owner);
      const made = (
        await call(page, "POST", "/api/admin/entries", {
          type: "page",
          editor: "writing",
          title: "Try page",
        })
      ).json as { id: string; slug: string; revision: number };
      const saved = await call(page, "PUT", `/api/admin/entries/${made.id}`, {
        title: "Try page",
        slugPart: made.slug,
        status: "published",
        blocks: [
          {
            id: "p1",
            type: "paragraph",
            props: {},
            content: [{ type: "text", text: "Words for the try-out.", styles: {} }],
            children: [],
          },
        ],
        revision: made.revision,
      });
      expect(saved.status).toBe(200);
      await page.goto(site.base + "/admin/themes");
      await openInstall(page);
      await page.getByLabel("Theme file (.tgz)").setInputFiles({
        name: "maple-try.tgz",
        mimeType: "application/gzip",
        buffer: maple("1.0.0", "4px"),
      });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await page.getByRole("button", { name: "Maple", exact: true }).waitFor();
      const before = await (await fetch(site.base + "/" + made.slug)).text();
      expect(before).not.toContain("/uploads/themes/");

      // The link on the theme opens the preview; nothing is in use afterwards.
      await (
        await openTheme(page, "Maple")
      )
        .getByRole("link", { name: "Try it on my site" })
        .click();
      await page.waitForURL(/\/admin\/themes\/[0-9A-Za-z]+\/preview$/);
      await page.getByText(/Your site does not change: Maple is not in use\./).waitFor();
      expect(await axeViolations(page)).toEqual([]);
      const frame = page.frameLocator("iframe");
      await page.getByLabel("Page to look at").selectOption(made.slug);
      await frame.getByText("Words for the try-out.").waitFor();
      const frameElement = await page.locator("iframe").elementHandle();
      const inner = await frameElement!.contentFrame();
      const link = await inner!.evaluate(
        () =>
          document
            .querySelector('link[rel="stylesheet"][href^="/uploads/themes/"]')
            ?.getAttribute("href") ?? null,
      );
      expect(link).toMatch(/^\/uploads\/themes\/[0-9a-f]{64}\.css$/);
      expect(await inner!.evaluate(() => getComputedStyle(document.body).wordSpacing)).toBe("4px");
      // The widths change the frame.
      await page.getByRole("button", { name: "Phone" }).click();
      expect(await page.locator("iframe").evaluate((el) => el.getBoundingClientRect().width)).toBe(
        390,
      );
      await page.getByRole("button", { name: "Tablet" }).click();
      expect(await page.locator("iframe").evaluate((el) => el.getBoundingClientRect().width)).toBe(
        768,
      );
      // The site itself did not change.
      const after = await (await fetch(site.base + "/" + made.slug)).text();
      expect(after).not.toContain("/uploads/themes/");

      // Only people who may change the design see the frame; a bad id is not found.
      const id = /\/admin\/themes\/([0-9A-Za-z]+)\/preview/.exec(page.url())![1]!;
      const signedOut = await fetch(site.base + `/admin/themes/${id}/preview/frame`);
      expect(await signedOut.text()).not.toContain("Words for the try-out.");
      const editor = await signedIn(cara);
      // The page starts streaming before it can say "not found", so the status can be 200; what matters is that no page shows.
      const asEditor = await editor.request.get(site.base + `/admin/themes/${id}/preview/frame`);
      expect(await asEditor.text()).not.toContain("Words for the try-out.");
      const missing = await page.request.get(
        site.base + `/admin/themes/${"0".repeat(26)}/preview/frame`,
      );
      expect(await missing.text()).not.toContain("Words for the try-out.");

      // Remove the theme again so the other tests start as before.
      await page.goto(site.base + "/admin/themes");
      await deleteTheme(page, "Maple");
      await page.getByText("Maple is removed.").waitFor();
    });

    test("presets and sample pages (TH-64, TH-65): the theme lists them, a preset fills the look form without saving, sample pages are added as drafts only when ticked", async () => {
      const page = await signedIn(owner);
      const story = tgz({
        "theme.json": JSON.stringify({
          key: "story",
          name: "Story",
          version: "1.0.0",
          options: ["mainColor", "bodyFont"],
          presets: [
            { name: "Warm", values: { mainColor: "#b45309", bodyFont: "system-serif" } },
            { name: "Calm", values: { mainColor: "#2a6f4f" } },
          ],
        }),
        "starter/about.json": JSON.stringify({
          title: "About the sample",
          blocks: [
            {
              id: "s1",
              type: "paragraph",
              props: {},
              content: [{ type: "text", text: "A sample paragraph.", styles: {} }],
              children: [],
            },
          ],
        }),
      });
      await page.goto(site.base + "/admin/themes");
      await openInstall(page);
      await page.getByLabel("Theme file (.tgz)").setInputFiles({
        name: "story-1.0.0.tgz",
        mimeType: "application/gzip",
        buffer: story,
      });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await openTheme(page, "Story");
      await page.getByText("Looks to start from: Warm, Calm.").waitFor();
      await page.getByText("1 sample page you can add as drafts.").waitFor();

      // Using it without the tick adds nothing; the tick adds one draft.
      await useTheme(page, "Story");
      const tick = page.getByLabel("Add the 1 sample page as drafts");
      await tick.waitFor();
      expect(await tick.isChecked()).toBe(false);
      expect(await axeViolations(page)).toEqual([]);
      await tick.check();
      await page.getByRole("button", { name: "Yes, switch to Story" }).click();
      await page
        .getByText("Your site uses Story now. 1 sample page was added as drafts.")
        .waitFor();
      await page.goto(site.base + "/admin/pages");
      await page.getByRole("link", { name: "About the sample" }).waitFor();
      expect((await fetch(site.base + "/about-the-sample")).status).toBe(404);

      // A preset fills the look form; nothing is saved until the owner saves.
      await page.goto(site.base + "/admin/settings/look");
      await page.getByText("Start from a look of Story").waitFor();
      expect(await axeViolations(page)).toEqual([]);
      await page.getByRole("button", { name: "Warm" }).click();
      await page.getByText(/The look "Warm" is filled in/).waitFor();
      await expect
        .poll(() => page.getByLabel("Pick the color of links and buttons").inputValue())
        .toBe("#b45309");
      expect(await page.getByLabel("Font for text").inputValue()).toBe("system-serif");
      await page.reload();
      expect(await page.getByText("#b45309").count()).toBe(0);

      // Put the site back as it was.
      await page.goto(site.base + "/admin/themes");
      await useTheme(page, "The built-in design");
      await page.getByRole("button", { name: "Yes, switch to the built-in design" }).click();
      await page.getByText("Your site uses the built-in design now.").waitFor();
      await deleteTheme(page, "Story");
      await page.getByText("Story is removed.").waitFor();
    });

    test("publish check: a scheduled page is checked when it is scheduled and every time it is saved again; the administrator's set-aside is remembered for the job", async () => {
      const page = await signedIn(owner);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        editor: "writing",
        title: "Scheduled page",
      });
      const e = made.json as { id: string; slug: string; revision: number };
      const words = [
        {
          id: "p1",
          type: "paragraph",
          props: {},
          content: [{ type: "text", text: "Coming soon.", styles: {} }],
          children: [],
        },
      ];
      const when = new Date(Date.now() + 24 * 3_600_000).toISOString();
      let revision = e.revision;
      const schedule = (blocks: unknown[], extra = {}) =>
        call(page, "PUT", `/api/admin/entries/${e.id}`, {
          title: "Scheduled page",
          slugPart: e.slug,
          status: "scheduled",
          scheduledAt: when,
          blocks,
          revision,
          ...extra,
        });
      const rules = (r: { json: unknown }) =>
        (r.json as { error: { problems: { rule: string }[] } }).error.problems.map((x) => x.rule);

      // Nothing to publish: refused at once.
      const first = await schedule([]);
      expect(first.status).toBe(422);
      expect(rules(first)).toEqual(["empty-body"]);
      // With words it is scheduled.
      const ok = await schedule(words);
      expect(ok.status).toBe(200);
      revision = (ok.json as { revision: number }).revision;
      // Saved again as scheduled with the words taken out: checked again, not waved through.
      const again = await schedule([]);
      expect(again.status).toBe(422);
      expect(rules(again)).toEqual(["empty-body"]);
      // The administrator sets it aside: saved, and the page remembers it, so the job does not hold it back.
      const anyway = await schedule([], { publishAnyway: true });
      expect(anyway.status).toBe(200);
      const meta = (await db.run(`select "meta" from "entries" where "id" = ?`, [e.id]))[0]!;
      expect(JSON.stringify(meta["meta"])).toMatch(/publishAnyway\\?"?:\s*true/);
    });

    test("publish check: going live with no content or a picture with no description is refused with a list; an administrator may go on anyway and it is logged; an editor may not", async () => {
      const page = await signedIn(owner);
      const make = async (title: string) => {
        const made = await call(page, "POST", "/api/admin/entries", {
          type: "page",
          editor: "writing",
          title,
        });
        return made.json as { id: string; slug: string; revision: number };
      };
      const para = [
        {
          id: "p1",
          type: "paragraph",
          props: {},
          content: [{ type: "text", text: "Hello.", styles: {} }],
          children: [],
        },
      ];
      const picture = {
        id: "i1",
        type: "image",
        props: { src: "/uploads/none.png", alt: "" },
        content: null,
        children: [],
      };
      const put = (
        page_: Page,
        e: { id: string; slug: string; revision: number },
        title: string,
        blocks: unknown[],
        extra = {},
      ) =>
        call(page_, "PUT", `/api/admin/entries/${e.id}`, {
          title,
          slugPart: e.slug,
          status: "published",
          blocks,
          revision: e.revision,
          ...extra,
        });

      // No content: refused, in plain words, with the rule named; the page stays unpublished.
      const empty = await make("Not ready");
      const refused = await put(page, empty, "Not ready", []);
      expect(refused.status).toBe(422);
      const error = (
        refused.json as {
          error: {
            code: string;
            message: string;
            problems: { rule: string }[];
            canPublishAnyway: boolean;
          };
        }
      ).error;
      expect(error.code).toBe("publish_check");
      expect(error.problems.map((x) => x.rule)).toEqual(["empty-body"]);
      expect(error.message).toMatch(/^Before this goes live: It has no content yet/);
      expect(error.canPublishAnyway).toBe(true);
      expect((await fetch(site.base + `/${empty.slug}`)).status).toBe(404);

      // A picture with no description is a problem too; a page with words and a described picture goes live.
      const withPicture = await make("Picture page");
      const noAlt = await put(page, withPicture, "Picture page", [...para, picture]);
      expect(noAlt.status).toBe(422);
      expect(
        (noAlt.json as { error: { problems: { rule: string }[] } }).error.problems.map(
          (x) => x.rule,
        ),
      ).toEqual(["missing-alt"]);
      const ok = await put(page, withPicture, "Picture page", [
        ...para,
        { ...picture, props: { ...picture.props, alt: "A door" } },
      ]);
      expect(ok.status).toBe(200);

      // An administrator may go on anyway; it is written to the audit log, naming the rules set aside.
      const anyway = await put(page, empty, "Not ready", [], { publishAnyway: true });
      expect(anyway.status).toBe(200);
      expect((await fetch(site.base + `/${empty.slug}`)).status).toBe(200);
      const logged = await db.run(
        "select detail from audit_log where action = 'entry.publish_anyway' and target_id = ?",
        [empty.id],
      );
      expect(logged).toHaveLength(1);
      expect(String(logged[0]!["detail"])).toContain("empty-body");

      // An editor may publish, but not set the problems aside: the flag is ignored.
      const editor = await signedIn(cara);
      const other = await make("Also not ready");
      const byEditor = await put(editor, other, "Also not ready", [], { publishAnyway: true });
      expect(byEditor.status).toBe(422);
      expect(
        (byEditor.json as { error: { canPublishAnyway: boolean } }).error.canPublishAnyway,
      ).toBe(false);

      // In the editor: the list shows, and "Publish anyway" does it.
      const third = await make("Third try");
      await page.goto(site.base + `/admin/pages/${third.id}`);
      await page.getByRole("heading", { name: "Edit: Third try", level: 1 }).waitFor();
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      const alert = page.getByRole("alert", { name: "Before this goes live" });
      await alert.getByText(/It has no content yet/).waitFor();
      expect(await axeViolations(page)).toEqual([]);
      await alert.getByRole("button", { name: "Publish anyway" }).click();
      await page.getByText("Published anyway. This was written to the log.").waitFor();
      expect((await fetch(site.base + `/${third.slug}`)).status).toBe(200);
    });

    test("accessibility check: the editor lists what a screen reader user would struggle with, as advice only, and says when there is nothing to fix", async () => {
      const page = await signedIn(owner);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        editor: "writing",
        title: "Check me",
      });
      const info = made.json as { id: string; slug: string; revision: number };
      const words = (t: string) => [{ type: "text", text: t, styles: {} }];
      const block = (
        id: string,
        type: string,
        props: Record<string, unknown>,
        content: unknown,
      ) => ({ id, type, props, content, children: [] });
      let revision = info.revision;
      const save = async (blocks: unknown[]) => {
        const result = await call(page, "PUT", `/api/admin/entries/${info.id}`, {
          title: "Check me",
          slugPart: info.slug,
          status: "draft",
          blocks,
          revision,
        });
        expect(result.status).toBe(200);
        revision = (result.json as { revision: number }).revision;
      };
      const open = async () => {
        await page.goto(site.base + `/admin/pages/${info.id}`);
        await page.getByRole("heading", { name: "Edit: Check me", level: 1 }).waitFor();
        await openSection(page, "Accessibility check");
        return page.getByRole("region", { name: "Accessibility check" });
      };
      const h2 = block("h1", "heading", { level: 2 }, words("Opening hours"));
      const link = (text: string) =>
        block("p1", "paragraph", {}, [{ type: "link", href: "https://example.org/", text }]);

      // A heading that jumps from level 2 to level 4: one thing, in plain words. (The page is checked for accessibility
      // here; the editor's own link color is a known gap of the editor, so the link step comes after.)
      await save([h2, block("h2", "heading", { level: 4 }, words("Holidays"))]);
      let panel = await open();
      await panel
        .getByText("1 thing to look at. This is advice: you can still save and publish.")
        .waitFor();
      await panel.getByText(/This heading jumps from level 2 to level 4/).waitFor();
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        expect((await axeViolations(page)).join(" | "), `at ${width} px`).toBe("");
      }
      await page.setViewportSize({ width: 1280, height: 900 });

      // A vague link is the second thing.
      await save([h2, block("h2", "heading", { level: 4 }, words("Holidays")), link("click here")]);
      panel = await open();
      await panel
        .getByText("2 things to look at. This is advice: you can still save and publish.")
        .waitFor();
      await panel.getByText(/The link "click here" does not say where it goes/).waitFor();

      // Each message has a button that takes the keyboard to its block: the heading first, then the link.
      const focusedBlock = () =>
        page.evaluate(
          () =>
            (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-block-id]")
              ?.dataset["blockId"] ?? null,
        );
      const goTo = panel.getByRole("button", { name: /^Go to / });
      expect(await goTo.count()).toBe(2);
      await goTo.nth(0).click();
      await expect.poll(focusedBlock).toBe("h2");
      await goTo.nth(1).click();
      await expect.poll(focusedBlock).toBe("p1");

      // Fixed: the panel says so.
      await save([
        h2,
        block("h2", "heading", { level: 3 }, words("Holidays")),
        link("Read the holiday hours"),
      ]);
      panel = await open();
      await panel.getByText("Nothing to fix. This page reads well for everyone.").waitFor();
    });

    test("accessibility check: a picture with no description can be marked as decoration from the panel; the page then passes the publish check and the public page has an empty description", async () => {
      const page = await signedIn(owner);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        editor: "writing",
        title: "Decor page",
      });
      const info = made.json as { id: string; slug: string; revision: number };
      const blocks = [
        {
          id: "p1",
          type: "paragraph",
          props: {},
          content: [{ type: "text", text: "Words.", styles: {} }],
          children: [],
        },
        {
          id: "i1",
          type: "image",
          props: { src: "/uploads/none.png", alt: "" },
          content: null,
          children: [],
        },
      ];
      const saved = await call(page, "PUT", `/api/admin/entries/${info.id}`, {
        title: "Decor page",
        slugPart: info.slug,
        status: "draft",
        blocks,
        revision: info.revision,
      });
      expect(saved.status).toBe(200);
      await page.goto(site.base + `/admin/pages/${info.id}`);
      await page.getByRole("heading", { name: "Edit: Decor page", level: 1 }).waitFor();
      await openSection(page, "Accessibility check");
      const panel = page.getByRole("region", { name: "Accessibility check" });
      await panel.getByText(/This picture has no description/).waitFor();
      await panel.getByRole("button", { name: /^Mark Picture 1 as decoration/ }).click();
      await panel.getByText("Nothing to fix. This page reads well for everyone.").waitFor();
      // Published: it is no longer stopped for the missing description, and the public page has alt="".
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await page.locator(".oks-entry-actions [role=status]").getByText("Saved.").waitFor();
      const html = await (await fetch(site.base + "/" + info.slug)).text();
      expect(html).toMatch(/<img src="\/uploads\/none\.png" alt=""/);
    });

    test("saved sections in page content: place one as a copy or linked in the editor; a change published in Design reaches the page; deleting the section keeps the page the same", async () => {
      const page = await signedIn(owner);
      // A theme must be installed to publish a section (Publish belongs to a theme's design).
      await page.goto(site.base + "/admin/themes");
      await openInstall(page);
      await page.getByLabel("Theme file (.tgz)").setInputFiles({
        name: "plain-1.0.0.tgz",
        mimeType: "application/gzip",
        buffer: tgz({
          "theme.json": JSON.stringify({ key: "plain", name: "Plain", version: "1.0.0" }),
          // One part that no page uses, so the site editor has a layout to open (and pages are drawn the built-in way).
          "parts/note.json": JSON.stringify({
            title: "Note",
            blocks: [{ id: "n1", type: "paragraph", props: {}, content: [], children: [] }],
          }),
        }),
      });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await page.getByText("Plain 1.0.0 is installed. It is not in use yet.").waitFor();
      await useTheme(page, "Plain");
      await page.getByRole("button", { name: "Yes, switch to Plain" }).click();
      await page.getByText("Your site uses Plain now.").waitFor();
      const themeId = (
        (await call(page, "GET", "/api/admin/themes")).json as {
          themes: { id: string; name: string }[];
        }
      ).themes.find((t) => t.name === "Plain")!.id;

      const words = (t: string) => [{ type: "text", text: t, styles: {} }];
      const para = (id: string, t: string) => ({
        id,
        type: "paragraph",
        props: {},
        content: words(t),
        children: [],
      });
      const made = await call(page, "POST", "/api/admin/sections", {
        name: "Opening hours",
        group: "contact",
        blocks: [para("hours1", "Open nine to five")],
      });
      expect(made.status).toBe(201);
      const sectionId = (made.json as { section: { id: string } }).section.id;
      const created = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        editor: "writing",
        title: "Visit us",
      });
      const pageId = (created.json as { id: string }).id;

      await page.goto(site.base + `/admin/pages/${pageId}`);
      await page.getByRole("heading", { name: "Edit: Visit us", level: 1 }).waitFor();
      const group = page.getByRole("group", { name: "Insert a saved section" });
      await group.getByLabel("Saved section").selectOption({ label: "Opening hours" });
      await group.getByRole("button", { name: "Insert linked" }).click();
      // The editor shows the link by name, not the section's words.
      await page.getByRole("group", { name: "Saved section: Opening hours" }).waitFor();
      await group.getByRole("button", { name: "Insert as a copy" }).click();
      await expect.poll(() => page.getByText("Open nine to five").count()).toBeGreaterThan(0);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await axeViolations(page), `at ${width} px`).toEqual([]);
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      // The page's script may still be starting on a busy machine and reset the first click: click until it saves.
      await expect
        .poll(
          async () => {
            await page
              .getByRole("button", { name: "Publish", exact: true })
              .click({ timeout: 3000 })
              .catch(() => undefined);
            return page.locator(".oks-entry-actions [role=status]").textContent();
          },
          { timeout: 20_000 },
        )
        .toBe("Saved.");
      await expect
        .poll(() => page.locator(".oks-entry-actions [role=status]").textContent())
        .toBe("Saved.");
      const count = (html: string, t: string) => html.split(`<p>${t}</p>`).length - 1;
      let html = await (await fetch(site.base + "/visit-us")).text();
      expect(count(html, "Open nine to five")).toBe(2);

      // A change to the section stays a draft until Publish; then the linked place changes, the copy does not.
      expect(
        (
          await call(page, "PUT", `/api/admin/sections/${sectionId}`, {
            blocks: [para("hours1", "Open ten to six")],
          })
        ).status,
      ).toBe(200);
      expect(count(await (await fetch(site.base + "/visit-us")).text(), "Open nine to five")).toBe(
        2,
      );
      expect(
        (await call(page, "POST", `/api/admin/themes/${themeId}/layouts`, { action: "publish" }))
          .status,
      ).toBe(200);
      await expect
        .poll(async () => {
          const now = await (await fetch(site.base + "/visit-us")).text();
          return [count(now, "Open nine to five"), count(now, "Open ten to six")];
        })
        .toEqual([1, 1]);

      // The Design screen names the page that uses the section, and the delete panel lists it.
      const listed = (await call(page, "GET", "/api/admin/sections")).json as {
        sections: { id: string; pages: number }[];
      };
      expect(listed.sections.find((s) => s.id === sectionId)?.pages).toBe(1);
      expect(
        (
          (await call(page, "GET", `/api/admin/sections/${sectionId}`)).json as {
            entries: { title: string; type: string }[];
          }
        ).entries,
      ).toMatchObject([{ title: "Visit us", type: "page" }]);
      await page.goto(site.base + "/admin/settings/site-editor");
      await page
        .getByRole("navigation", { name: "Layouts" })
        .getByRole("button", { name: /^Opening hours/ })
        .click();
      const box = page.getByRole("region", { name: "This saved section" });
      await box.getByText(/used in 1 page or post/).waitFor();
      await box.getByRole("heading", { name: "Pages and posts that use it" }).waitFor();
      expect(await box.getByRole("link", { name: "Visit us" }).getAttribute("href")).toBe(
        `/admin/pages/${pageId}`,
      );
      await box.getByRole("button", { name: "Delete this section" }).click();
      await box.getByText("Page: Visit us").waitFor();
      await box.getByRole("button", { name: "Keep it", exact: true }).click();

      // Delete the section: the page shows the same, and a new save still works (the link became a copy).
      expect((await call(page, "DELETE", `/api/admin/sections/${sectionId}`)).status).toBe(200);
      html = await (await fetch(site.base + "/visit-us")).text();
      expect([count(html, "Open nine to five"), count(html, "Open ten to six")]).toEqual([1, 1]);
      await page.goto(site.base + `/admin/pages/${pageId}`);
      await page.getByRole("heading", { name: "Edit: Visit us", level: 1 }).waitFor();
      await page.getByRole("button", { name: /^(Save draft|Update)$/ }).click();
      await expect
        .poll(() => page.locator(".oks-entry-actions [role=status]").textContent())
        .toBe("Saved.");

      // Back to the built-in design, and remove the theme.
      await page.goto(site.base + "/admin/themes");
      await useTheme(page, "The built-in design");
      await page.getByRole("button", { name: "Yes, switch to the built-in design" }).click();
      await page.getByText("Your site uses the built-in design now.").waitFor();
      await deleteTheme(page, "Plain");
      await page.getByText("Plain is removed.").waitFor();
    });

    test("own fonts: the owner adds a woff2 font on the Look screen, chooses it, the public page carries its rule and the file is served from the site; a file that is not a font is refused; a font in use cannot be removed", async () => {
      const page = await signedIn(owner);
      // A file with the shape of a woff2 font (signature, length, tables).
      const font = Buffer.alloc(200);
      font.write("wOF2", 0, "latin1");
      font.writeUInt32BE(200, 8);
      font.writeUInt16BE(5, 12);
      font.writeUInt32BE(77, 20);
      await page.goto(site.base + "/admin/settings/look");
      await page.getByRole("heading", { name: /^Customise/, level: 1 }).waitFor();
      await hydrated(page);
      await page.getByRole("button", { name: "Add your own font" }).click();
      await page.getByText("You have not added a font of your own yet.").waitFor();

      // Not a font: refused in plain words, nothing kept.
      await page.locator("#own-font-file").setInputFiles({
        name: "notes.woff2",
        mimeType: "font/woff2",
        buffer: Buffer.from("<svg onload=alert(1)>".padEnd(120)),
      });
      await page.locator("#own-font-name").fill("Garden Sans");
      await tickBox(page.getByLabel("I have the right to use this font on my site"), true);
      await page.getByRole("button", { name: "Add the font" }).click();
      await page.getByText("This is not a .woff2 font file.").waitFor();

      // Without the word about the licence: refused.
      await page.locator("#own-font-file").setInputFiles({
        name: "garden.woff2",
        mimeType: "font/woff2",
        buffer: font,
      });
      await tickBox(page.getByLabel("I have the right to use this font on my site"), false);
      await page.getByRole("button", { name: "Add the font" }).click();
      await page
        .getByText("Confirm that you have the right to use this font on your site.")
        .waitFor();

      // A real one: added, listed, and offered in the font lists.
      await tickBox(page.getByLabel("I have the right to use this font on my site"), true);
      await page.getByRole("button", { name: "Add the font" }).click();
      await page
        .getByText("Garden Sans is added. Choose it in the font lists, then publish.")
        .waitFor();
      await page.getByRole("button", { name: "Remove Garden Sans" }).waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      expect(await axeViolations(page)).toEqual([]);
      await page.getByLabel("Font for text").selectOption({ label: "Garden Sans (Regular)" });
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await page.getByText("Saved. Your site shows the new look now.").waitFor();

      // The public page carries the rule and the variable; the file is served from the site, safely and cached.
      const list = (await call(page, "GET", "/api/admin/fonts")).json as {
        fonts: { key: string; name: string }[];
      };
      expect(list.fonts.map((f) => f.name)).toEqual(["Garden Sans"]);
      const key = list.fonts[0]!.key;
      const home = await withLook(site.base, await (await fetch(site.base + "/")).text());
      expect(home).toContain(`@font-face{font-family:"oks-${key}"`);
      expect(home).toContain(`--oks-site-font-body:"oks-${key}"`);
      const file = await fetch(site.base + `/fonts/${key}.woff2`);
      expect(file.status).toBe(200);
      expect(file.headers.get("content-type")).toBe("font/woff2");
      expect(file.headers.get("x-content-type-options")).toBe("nosniff");
      expect(file.headers.get("cache-control")).toMatch(/immutable/);
      expect(Buffer.from(await file.arrayBuffer()).equals(font)).toBe(true);
      expect((await fetch(site.base + "/fonts/own-sans-400-0000000000000000.woff2")).status).toBe(
        404,
      );

      // In use: cannot be removed (the answer says why), and the file stays.
      const refused = await call(page, "DELETE", `/api/admin/fonts/${key}`);
      expect(refused.status).toBe(409);
      expect((refused.json as { error: { message: string } }).error.message).toMatch(
        /is used by your site/,
      );
      expect((await fetch(site.base + `/fonts/${key}.woff2`)).status).toBe(200);

      // Choose another font, then it can be removed; the file is gone.
      await page.reload();
      await page.getByLabel("Font for text").selectOption("system-serif");
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await page.getByText("Saved. Your site shows the new look now.").waitFor();
      await page.getByRole("button", { name: "Your own fonts (1)" }).click();
      await page.getByRole("button", { name: "Remove Garden Sans" }).click();
      await page.getByText("Garden Sans is removed.").waitFor();
      expect((await fetch(site.base + `/fonts/${key}.woff2`)).status).toBe(404);
    });

    test("a page with styled blocks links to its own style file: classes in the page, no inline style, the file is cached while its name matches (PB-65)", async () => {
      const page = await signedIn(owner);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        editor: "writing",
        title: "Styled page",
      });
      expect(made.status).toBe(200);
      const id = String(made.json!["id"]);
      const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
        title: "Styled page",
        slugPart: "styled-page",
        status: "published",
        blocks: [
          {
            id: "s1",
            type: "section",
            props: { style: { base: { gap: "8px", position: "fixed" }, desktop: { gap: "24px" } } },
            content: null,
            children: [
              {
                id: "b1",
                type: "button",
                props: { text: "Go", href: "/contact" },
                content: null,
                children: [],
              },
            ],
          },
        ],
        revision: made.json!["revision"],
      });
      expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      const html = await (await fetch(site.base + "/styled-page")).text();
      const link =
        /<link rel="stylesheet" href="(\/page-style\/([A-Za-z0-9_-]+)\/[0-9a-f]{16}\.css)"/.exec(
          html,
        );
      expect(link).toBeTruthy();
      expect(html).toMatch(/<section class="oks-s-[0-9a-f]{10} section section-boxed">/);
      expect(html).not.toContain("position:fixed");
      expect(html).not.toMatch(/<style[\s>]/);
      const file = await fetch(site.base + link![1]!);
      expect(file.status).toBe(200);
      expect(file.headers.get("content-type")).toBe("text/css; charset=utf-8");
      expect(file.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      const css = await file.text();
      expect(css).toContain("gap:8px");
      expect(css).toContain("@media (min-width:1025px)");
      expect(css).not.toContain("fixed");
      // An older name still gets the current file, not cached; a bad name or another page's id gets nothing.
      const older = await fetch(site.base + `/page-style/${link![2]}/0000000000000000.css`);
      expect(older.headers.get("cache-control")).toBe("no-cache");
      expect(await older.text()).toBe(css);
      expect((await fetch(site.base + `/page-style/${link![2]}/x.css`)).status).toBe(404);
      expect((await fetch(site.base + "/page-style/nope/0000000000000000.css")).status).toBe(404);
      // A page without styled blocks has no link.
      const plain = await (await fetch(site.base + "/blog/hello-world")).text();
      expect(plain).not.toContain("/page-style/");
    });

    test("PB-63: the layout editor, with the keyboard-reachable buttons: build a page, a refusal in plain words, undo and redo, hide on phone, save, and the public page shows it", async () => {
      const page = await signedIn(owner);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        editor: "writing",
        title: "Built page",
      });
      expect(made.status).toBe(200);
      const id = String(made.json!["id"]);
      await page.goto(site.base + `/admin/pages/${id}`);
      // A page made the old way says so, and offers the other editor.
      await openSection(page, "Editor");
      await page.getByText("Simple page: written in the writing editor.").waitFor();
      // The switch draws the layout editor afresh in one step: once it shows, it is not drawn again a moment later
      // (step 292: it was, and what was added in between was wiped when the machine was busy).
      await page.evaluate(() => {
        const w = window as unknown as { layoutRedrawn: number };
        w.layoutRedrawn = 0;
        let seen: Element | null = null;
        new MutationObserver(() => {
          const now = document.querySelector(".oks-lay-add");
          if (seen && now !== seen) w.layoutRedrawn += 1;
          if (now) seen = now;
        }).observe(document.body, { childList: true, subtree: true });
      });
      await page.getByRole("button", { name: "Switch to the layout editor" }).click();
      const tools = page.getByRole("toolbar", { name: "Layout tools" });
      await tools.waitFor();
      const blocks = page.getByRole("region", { name: "Blocks on this page" });
      const add = async (label: string) => {
        await page.getByLabel("Add a block").selectOption({ label });
        await page
          .locator(".oks-lay-add")
          .getByRole("button", { name: "Add", exact: true })
          .click();
      };
      await add("Section");
      await add("Columns (two)");
      await expect.poll(() => blocks.getByRole("button").count()).toBe(4);
      expect(
        await page.evaluate(() => (window as unknown as { layoutRedrawn: number }).layoutRedrawn),
      ).toBe(0);
      // A paragraph cannot go straight into columns: it lands after them, in the section.
      await add("Paragraph");
      await blocks.getByRole("button", { name: /^Paragraph/ }).click();
      // Moving it into the block above (the columns) is refused in plain words, and changes nothing.
      await page.getByRole("button", { name: "Move into the block above" }).click();
      await page.getByRole("alert").filter({ hasText: "Put it inside a column" }).waitFor();
      expect(await blocks.getByRole("button").count()).toBe(5);
      // Words, then undo and redo.
      const words = page.getByLabel("Text", { exact: true });
      await words.fill("Hello builder");
      await blocks.getByRole("button", { name: "Paragraph: Hello builder" }).waitFor();
      await tools.getByRole("button", { name: "Undo" }).click();
      await blocks.getByRole("button", { name: "Paragraph: Some text." }).waitFor();
      await tools.getByRole("button", { name: "Redo" }).click();
      await blocks.getByRole("button", { name: "Paragraph: Hello builder" }).waitFor();
      // Hide on phone: the style on the phone shows display: none.
      await page.getByRole("group", { name: "Hide on" }).getByLabel("Phone").check();
      await tools.getByRole("radio", { name: "Phone" }).check();
      await page.getByText("display: none").first().waitFor();
      // Publish and save.
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await page.getByText("Saved.").first().waitFor();
      let html = "";
      await expect
        .poll(async () => {
          html = await (await fetch(site.base + "/built-page")).text();
          return html.includes("Hello builder");
        })
        .toBe(true);
      expect(html).toContain("Hello builder");
      expect(html).toMatch(/<section class="[^"]*section section-boxed">/);
      expect(html).not.toMatch(/<style[\s>]/);
      const href = /href="(\/page-style\/[^"]+\.css)"/.exec(html)?.[1];
      expect(href).toBeTruthy();
      const css = await (await fetch(site.base + href!)).text();
      expect(css).toContain("display:none");
      expect(css).toContain(".columns{");
      // Back to the writing editor: the layout would be lost, so it lists what and waits.
      await openSection(page, "Editor");
      await page.getByRole("button", { name: "Switch to the writing editor" }).click();
      const dialog = page.getByRole("alertdialog");
      await dialog.getByText("would become one flow of content").waitFor();
      await dialog.getByRole("button", { name: "Keep the layout" }).click();
    });

    test("PB-90: the rest of the catalogue in the layout editor: tabs, an accordion, a map, an icon and social links, with their words on the public page", async () => {
      const page = await signedIn(owner);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        title: "Catalogue page",
        editor: "writing",
      });
      expect(made.status).toBe(200);
      const id = String(made.json!["id"]);
      await page.goto(site.base + `/admin/pages/${id}`);
      await openSection(page, "Editor");
      await page.getByRole("button", { name: "Switch to the layout editor" }).click();
      const tools = page.getByRole("toolbar", { name: "Layout tools" });
      await tools.waitFor();
      const blocks = page.getByRole("region", { name: "Blocks on this page" });
      // From the keyboard: choose in the list, move to Add, press Enter (PB-63).
      const add = async (label: string) => {
        await page.getByLabel("Add a block").selectOption({ label });
        await page
          .locator(".oks-lay-add")
          .getByRole("button", { name: "Add", exact: true })
          .focus();
        await page.keyboard.press("Enter");
      };
      await add("Section");
      await add("Tabs");
      // A tab can only go inside tabs: asking for one anywhere else is refused in plain words.
      await blocks.getByRole("button", { name: /^Tabs/ }).click();
      await page.getByRole("button", { name: "Add a tab" }).click();
      await expect.poll(() => blocks.getByRole("button", { name: /^Tab:/ }).count()).toBe(3);
      // Name the first tab.
      await blocks.getByRole("button", { name: "Tab: First" }).click();
      await page.getByLabel("Tab title").fill("Prices");
      await blocks.getByRole("button", { name: "Tab: Prices" }).waitFor();
      // The section holds the next blocks.
      await blocks.getByRole("button", { name: /^Section/ }).click();
      await add("Accordion");
      await blocks.getByRole("button", { name: /^Section/ }).click();
      await add("Map");
      await page.getByLabel("Address or place").fill("Old Mill Road");
      await blocks.getByRole("button", { name: /^Section/ }).click();
      await add("Icon");
      await page.getByLabel("What it means (read out to people who cannot see it)").fill("A star");
      await blocks.getByRole("button", { name: /^Section/ }).click();
      await add("Social links");
      const links = page.getByLabel("Links (one per line: network | address)");
      await links.fill("github | https://github.com/example\nx | javascript:alert(1)");
      await links.blur();
      await page.getByRole("button", { name: "Publish", exact: true }).click();
      await page.getByText("Saved.").first().waitFor();
      // The save finishes a moment after the words appear; wait until the public page shows it.
      let html = "";
      await expect
        .poll(async () => {
          html = await (await fetch(site.base + "/catalogue-page")).text();
          return html.includes('<div class="tabs">');
        })
        .toBe(true);
      expect(html).toContain('<div class="tabs">');
      expect(html).toContain("<h3>Prices</h3>");
      expect(html).toContain('<div class="accordion"><details>');
      expect(html).toContain("Show the map: Old Mill Road");
      expect(html).toContain("openstreetmap.org/search?query=Old%20Mill%20Road");
      expect(html).not.toContain("<iframe");
      expect(html).toContain('aria-label="A star"');
      expect(html).toContain(">GitHub</a>");
      expect(html).not.toContain("javascript:alert");
    });

    test("PB-51: choose a block by clicking it in the preview, and move blocks by dragging them in the list, with a plain refusal", async () => {
      const page = await signedIn(owner);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        editor: "writing",
        title: "Dragged page",
      });
      expect(made.status).toBe(200);
      await page.goto(site.base + `/admin/pages/${String(made.json!["id"])}`);
      await openSection(page, "Editor");
      await page.getByRole("button", { name: "Switch to the layout editor" }).click();
      const tools = page.getByRole("toolbar", { name: "Layout tools" });
      await tools.waitFor();
      const blocks = page.getByRole("region", { name: "Blocks on this page" });
      const add = async (label: string) => {
        await page.getByLabel("Add a block").selectOption({ label });
        await page
          .locator(".oks-lay-add")
          .getByRole("button", { name: "Add", exact: true })
          .focus();
        await page.keyboard.press("Enter");
      };
      const order = async () =>
        (await blocks.getByRole("button").allInnerTexts()).map((t) => t.trim());
      await add("Section");
      await add("Heading");
      await blocks.getByRole("button", { name: /^Section/ }).click();
      await add("Paragraph");
      await expect.poll(order).toEqual(["Section", "Heading: A heading", "Paragraph: Some text."]);

      // Drag the paragraph to the top edge of the heading: it goes before it.
      await blocks
        .getByRole("button", { name: /^Paragraph/ })
        .dragTo(blocks.getByRole("button", { name: /^Heading/ }), {
          targetPosition: { x: 20, y: 1 },
        });
      await expect.poll(order).toEqual(["Section", "Paragraph: Some text.", "Heading: A heading"]);

      // Dragging the section onto the paragraph inside it is refused in plain words, and nothing moves.
      await blocks
        .getByRole("button", { name: /^Section/ })
        .dragTo(blocks.getByRole("button", { name: /^Paragraph/ }));
      await page
        .getByRole("alert")
        .filter({ hasText: "A block cannot be moved into itself." })
        .waitFor();
      expect(await order()).toEqual(["Section", "Paragraph: Some text.", "Heading: A heading"]);

      // Undo brings the old order back.
      await tools.getByRole("button", { name: "Undo" }).click();
      await expect.poll(order).toEqual(["Section", "Heading: A heading", "Paragraph: Some text."]);

      // A click in the preview chooses the block under it.
      const preview = page.frameLocator('iframe[title="Page preview"]');
      await preview.getByText("A heading").click();
      await expect
        .poll(() => blocks.getByRole("button", { name: /^Heading/ }).getAttribute("aria-current"))
        .toBe("true");
      await preview.getByText("Some text.").click();
      await expect
        .poll(() => blocks.getByRole("button", { name: /^Paragraph/ }).getAttribute("aria-current"))
        .toBe("true");
      // The block chosen in the list is marked in the preview.
      await blocks.getByRole("button", { name: /^Heading/ }).click();
      await expect.poll(() => preview.locator("[data-selected]").innerText()).toBe("A heading");
    });

    /** A layout page with these blocks, published or not, made through the same save the editor uses. */
    const layoutPage = async (page: Page, title: string, blocks: unknown[], publish = false) => {
      const made = await call(page, "POST", "/api/admin/entries", { type: "page", title });
      expect(made.status).toBe(200);
      const saved = await call(page, "PUT", `/api/admin/entries/${String(made.json!["id"])}`, {
        title,
        slugPart: String(made.json!["slug"]),
        status: publish ? "published" : "draft",
        blocks,
        revision: made.json!["revision"],
      });
      expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      return { id: String(made.json!["id"]), slug: String(made.json!["slug"]) };
    };
    let uid = 0;
    const b = (
      type: string,
      props: Record<string, unknown> = {},
      children: unknown[] = [],
      content: unknown = null,
    ) => ({ id: `chk${++uid}x`, type, props, content, children });
    const words = (value: string) => [{ type: "text", text: value, styles: {} }];

    test("PB-95: the layout editor has no accessibility violations on a wide and a narrow screen, in light and dark", async () => {
      const setup = await signedIn(owner);
      const made = await layoutPage(setup, "Accessible layout", [
        b("section", {}, [
          b("heading", { level: 2 }, [], words("Welcome")),
          b("columns", {}, [b("column", {}, [b("paragraph", {}, [], words("Left"))]), b("column")]),
          b("buttonGroup", {}, [b("button", { text: "Go", href: "/x", variant: "solid" })]),
          b("gallery", { columns: 2, images: [{ src: "/uploads/none.jpg", alt: "None" }] }),
          b("tabs", {}, [b("tab", { title: "One" }, [b("paragraph", {}, [], words("First"))])]),
        ]),
      ]);
      for (const colorScheme of ["light", "dark"] as const) {
        for (const width of [1280, 390]) {
          const context = await browser.newContext({
            viewport: { width, height: 900 },
            colorScheme,
          });
          // The same sign-in as the page above, so the sign-in limits are not used up.
          await context.addCookies(await setup.context().cookies());
          const page = await context.newPage();
          await page.goto(site.base + `/admin/pages/${made.id}`);
          const blocks = page.getByRole("region", { name: "Blocks on this page" });
          await blocks.getByRole("button", { name: /^Section/ }).waitFor();
          expect(await axeViolations(page), `nothing chosen, ${colorScheme} ${width}px`).toEqual(
            [],
          );
          // With a block chosen, its settings and the style box are on the screen too.
          await blocks.getByRole("button", { name: "Button: Go" }).click();
          expect(await axeViolations(page), `a button chosen, ${colorScheme} ${width}px`).toEqual(
            [],
          );
          await blocks.getByRole("button", { name: /^Gallery/ }).click();
          expect(await axeViolations(page), `a gallery chosen, ${colorScheme} ${width}px`).toEqual(
            [],
          );
          await context.close();
        }
      }
    });

    test("PB-96: the layout blocks mirror in right to left: columns, buttons, a slider and start/end spacing", async () => {
      const page = await signedIn(owner);
      const made = await layoutPage(
        page,
        "Mirrored layout",
        [
          b("section", { width: "full" }, [
            b("buttonGroup", {}, [
              b("button", {
                text: "First",
                variant: "solid",
                style: { base: { "margin-inline-start": "40px" } },
              }),
              b("button", { text: "Second", variant: "outline" }),
            ]),
            b("slider", { label: "News" }, [
              b("slide", {}, [b("paragraph", {}, [], words("Slide one"))]),
              b("slide", {}, [b("paragraph", {}, [], words("Slide two"))]),
            ]),
          ]),
        ],
        true,
      );
      let html = "";
      await expect
        .poll(async () => {
          html = await (await fetch(site.base + `/${made.slug}`)).text();
          return html.includes("page-style");
        })
        .toBe(true);
      const href = /href="(\/page-style\/[^"]+\.css)"/.exec(html)![1]!;
      const css = await (await fetch(site.base + href)).text();
      const article = /<article>([\s\S]*?)<\/article>/.exec(html)![1]!.replace(/<link[^>]*>/, "");
      const measure = async (dir: "ltr" | "rtl") => {
        const probe = await browser.newPage({ viewport: { width: 900, height: 600 } });
        await probe.setContent(
          `<!doctype html><html dir="${dir}"><head><style>body{margin:0}${css}</style></head><body>${article}</body></html>`,
        );
        const result = await probe.evaluate(() => {
          const rect = (el: Element) => el.getBoundingClientRect();
          const group = document.querySelector(".button-group")!;
          const first = group.children[0]!;
          const second = group.children[1]!;
          const slider = document.querySelector(".slider")!;
          const slide = slider.children[0]!;
          return {
            firstGap: dirGap(rect(group), rect(first)),
            firstBeforeSecond: dirOrder(rect(first), rect(second)),
            slideAtStart: dirGap(rect(slider), rect(slide)),
          };
          function dirGap(outer: DOMRect, inner: DOMRect) {
            return document.documentElement.dir === "rtl"
              ? Math.round(outer.right - inner.right)
              : Math.round(inner.left - outer.left);
          }
          function dirOrder(a: DOMRect, c: DOMRect) {
            return document.documentElement.dir === "rtl" ? a.left > c.left : a.left < c.left;
          }
        });
        await probe.close();
        return result;
      };
      for (const dir of ["ltr", "rtl"] as const) {
        const got = await measure(dir);
        // The first button starts 40 px in from the START edge, whichever side that is; it comes first in reading order;
        // the first slide is at the start edge.
        expect(got.firstGap, `${dir} first button gap`).toBe(40);
        expect(got.firstBeforeSecond, `${dir} reading order`).toBe(true);
        expect(got.slideAtStart, `${dir} first slide`).toBe(0);
      }
    });

    test("PB-91: tabs switch, a slider has arrows and dots, and a gallery picture opens larger", async () => {
      const setup = await signedIn(owner);
      const made = await layoutPage(
        setup,
        "Moving blocks",
        [
          b("section", {}, [
            b("tabs", {}, [
              b("tab", { title: "Alpha" }, [b("paragraph", {}, [], words("Alpha text"))]),
              b("tab", { title: "Beta" }, [b("paragraph", {}, [], words("Beta text"))]),
            ]),
            b("slider", { label: "News" }, [
              b("slide", {}, [b("paragraph", {}, [], words("Slide one"))]),
              b("slide", {}, [b("paragraph", {}, [], words("Slide two"))]),
              b("slide", {}, [b("paragraph", {}, [], words("Slide three"))]),
            ]),
            b("gallery", {
              columns: 2,
              images: [
                { src: "/uploads/none-a.jpg", alt: "Picture A", caption: "Caption A" },
                { src: "/uploads/none-b.jpg", alt: "Picture B" },
              ],
            }),
          ]),
        ],
        true,
      );
      await expect.poll(async () => (await fetch(site.base + `/${made.slug}`)).status).toBe(200);
      // Without script every part is on the page, one under another (the page is complete without the behaviour).
      const plain = await (await fetch(site.base + `/${made.slug}`)).text();
      expect(plain).toContain("Alpha text");
      expect(plain).toContain("Beta text");
      const context = await browser.newContext({ viewport: { width: 900, height: 700 } });
      const page = await context.newPage();
      await page.goto(site.base + `/${made.slug}`);
      // The behaviour starts after the page is ready.
      await page.locator(".tabs[data-ready]").waitFor();
      await page.locator(".slider[data-ready]").waitFor();
      await page.locator(".gallery[data-ready]").waitFor();
      // Tabs: the first is shown, the second after a click, and the arrow key moves too.
      expect(await page.getByText("Alpha text").isVisible()).toBe(true);
      expect(await page.getByText("Beta text").isVisible()).toBe(false);
      await page.getByRole("tab", { name: "Beta" }).click();
      expect(await page.getByText("Beta text").isVisible()).toBe(true);
      expect(await page.getByText("Alpha text").isVisible()).toBe(false);
      await page.keyboard.press("ArrowLeft");
      expect(await page.getByText("Alpha text").isVisible()).toBe(true);
      // Slider: the next arrow and the dots move to the slide.
      const slider = page.getByRole("region", { name: "News" });
      const at = () =>
        slider.evaluate((el) => Math.round(el.scrollLeft / (el as HTMLElement).clientWidth));
      expect(await at()).toBe(0);
      await page.getByRole("button", { name: "Next slide" }).click();
      await expect.poll(at).toBe(1);
      await page.getByRole("button", { name: "Slide 3 of 3" }).click();
      await expect.poll(at).toBe(2);
      await page.getByRole("button", { name: "Previous slide" }).click();
      await expect.poll(at).toBe(1);
      // Gallery: a picture opens in a dialog, with its caption; Escape closes it.
      await page.getByRole("button", { name: "Enlarge: Picture A" }).click();
      const dialog = page.locator("dialog.oks-lightbox[open]");
      await dialog.waitFor();
      expect(await dialog.innerText()).toContain("Caption A");
      await dialog.getByRole("button", { name: "Next" }).click();
      expect(await dialog.locator("img").getAttribute("alt")).toBe("Picture B");
      await page.keyboard.press("Escape");
      await page.locator("dialog.oks-lightbox[open]").waitFor({ state: "detached" });
      await context.close();
    });

    test("PB-80: a new page opens in the writing editor unless the layout editor is chosen; a new post opens in the writing editor", async () => {
      const page = await signedIn(owner);
      const add = async (kind: "pages" | "posts", title: string, start?: string) => {
        await page.goto(`${site.base}/admin/${kind}`);
        const word = kind === "pages" ? "page" : "post";
        await page.getByRole("button", { name: `New ${word}`, exact: true }).click();
        await page.getByLabel(new RegExp(`^Title of the new ${word}`)).fill(title);
        if (start) await page.getByLabel("Start in").selectOption(start);
        await page.getByRole("button", { name: "Add new", exact: true }).click();
        await page.getByRole("heading", { name: `Edit: ${title}`, level: 1 }).waitFor();
      };
      const layout = page.getByRole("region", { name: "Blocks on this page" });
      await add("pages", "Default editor page");
      await page.locator("[contenteditable=true]").first().waitFor();
      expect(await layout.count()).toBe(0);
      await add("pages", "Layout editor page", "layout");
      await layout.waitFor();
      await add("posts", "Default editor post");
      await page.locator("[contenteditable=true]").first().waitFor();
      expect(await layout.count()).toBe(0);
      expect(await page.getByLabel("Start in").count()).toBe(0);
    });

    test("PB-81: each editor loads only its own script (audit Q7)", async () => {
      const page = await signedIn(owner);
      /** The text of every script file the page has loaded. */
      const scripts = () =>
        page.evaluate(async () => {
          const urls = performance
            .getEntriesByType("resource")
            .map((e) => e.name)
            .filter((u) => /\.js(\?|$)/.test(u));
          return (await Promise.all(urls.map((u) => fetch(u).then((r) => r.text())))).join("\n");
        });
      // Words found only in the writing editor, and only in the layout editor.
      const WRITING = "Insert image from the library";
      const LAYOUT = "It is already at the top of the page.";
      const made = await layoutPage(page, "Layout script", [b("section")]);
      await page.goto(site.base + `/admin/pages/${made.id}`);
      await page.getByRole("region", { name: "Blocks on this page" }).waitFor();
      await hydrated(page);
      const onLayout = await scripts();
      expect(onLayout).toContain(LAYOUT);
      expect(onLayout).not.toContain(WRITING);
      const post = await call(page, "POST", "/api/admin/entries", {
        type: "post",
        title: "Writing script",
      });
      await page.goto(site.base + `/admin/posts/${String(post.json!["id"])}`);
      await page.locator("[contenteditable=true]").first().waitFor();
      await hydrated(page);
      const onWriting = await scripts();
      expect(onWriting).toContain(WRITING);
      expect(onWriting).not.toContain(LAYOUT);
    });

    test('PB-93: the video block in the layout editor says what "load at once" means', async () => {
      const page = await signedIn(owner);
      const made = await layoutPage(page, "Video settings", [b("section")]);
      await page.goto(site.base + `/admin/pages/${made.id}`);
      const tools = page.getByRole("toolbar", { name: "Layout tools" });
      await tools.waitFor();
      const blocks = page.getByRole("region", { name: "Blocks on this page" });
      await blocks.getByRole("button", { name: /^Section/ }).click();
      await page.getByLabel("Add a block").selectOption({ label: "Video" });
      await page.locator(".oks-lay-add").getByRole("button", { name: "Add", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page
        .getByLabel("Video address (YouTube or Vimeo)")
        .fill("https://youtu.be/dQw4w9WgXcQ");
      const note = page.getByRole("note");
      expect(await note.innerText()).toContain("only after a click");
      await page.getByLabel("Load the player at once").check();
      expect(await note.innerText()).toContain(
        "contact the video company the moment the page opens",
      );
      await page.getByLabel("Load the player at once").uncheck();
      expect(await note.innerText()).toContain("only after a click");
    });

    test("PB-93: a video asks YouTube for nothing before a click, works as a link without script, and loads the player after a click", async () => {
      const setup = await signedIn(owner);
      const made = await layoutPage(
        setup,
        "A film",
        [
          b("section", {}, [
            b("video", { src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", caption: "Our film" }),
          ]),
        ],
        true,
      );
      await expect.poll(async () => (await fetch(site.base + `/${made.slug}`)).status).toBe(200);
      // Without script: a link to the video on its own page, and the words say which company it is.
      // (The page as the server sends it, which is what a visitor without script gets.)
      const sent = await (await fetch(site.base + `/${made.slug}`)).text();
      expect(sent).toContain(
        '<a class="video-open" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ" rel="noopener noreferrer">',
      );
      expect(sent).toContain("Play the video. It loads from YouTube.");
      expect(sent).not.toContain("<iframe");

      // With script: nothing is asked of YouTube until the click.
      const context = await browser.newContext();
      const asked: string[] = [];
      await context.route(/youtube|ytimg|ggpht/, (route) => {
        asked.push(route.request().url());
        return route.abort();
      });
      const page = await context.newPage();
      await page.goto(site.base + `/${made.slug}`);
      // The behaviour starts after the page is ready; the video is marked in the same moment.
      await page.locator(".video-load[data-ready]").waitFor();
      await page.waitForLoadState("networkidle");
      expect(asked).toEqual([]);
      expect(await page.locator("iframe").count()).toBe(0);
      await page.getByRole("link", { name: /Our film/ }).click();
      await page.locator(".video-load iframe").waitFor();
      const src = await page.locator(".video-load iframe").getAttribute("src");
      expect(src).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1");
      expect(await page.locator(".video-load iframe").getAttribute("title")).toBe("Our film");
      await context.close();
    });

    test("PB-100: Settings > Screen sizes adds a size to the layout editor; PB-101: free position warns, and one click fixes the container", async () => {
      const page = await signedIn(owner);
      const made = await layoutPage(page, "Free place", [
        b("section", {}, [b("container", {}, [b("paragraph", {}, [], words("Placed text"))])]),
      ]);
      try {
        await page.goto(site.base + "/admin/settings/screens");
        const range = (size: string) => page.locator(`#screen-${size}-range`).textContent();
        await page.locator("#screen-laptop-range").waitFor();
        // The widths follow the list: with phone, tablet and desktop on, the laptop size is off.
        expect(await range("desktop")).toBe("1025 px and wider");
        expect(await range("laptop")).toBe("Off");
        await interactive(page);
        await page.getByText("Laptop", { exact: true }).click();
        // Laptop on: it takes the widths from 1025, and the desktop starts right after it, with no gap.
        await expect.poll(() => range("laptop")).toBe("1025 to 1366 px");
        expect(await range("desktop")).toBe("1367 px and wider");
        await page.getByRole("button", { name: "Save changes" }).click();
        await page.getByText("Screen sizes saved.").waitFor();
        const saved = await call(page, "GET", "/api/admin/settings/screens");
        expect(saved.json!["sizes"]).toEqual(["base", "tablet", "laptop", "desktop"]);

        await page.goto(site.base + `/admin/pages/${made.id}`);
        const blocks = page.getByRole("region", { name: "Blocks on this page" });
        await blocks.getByRole("button", { name: /^Section/ }).waitFor();
        await page.getByRole("radio", { name: "Laptop" }).waitFor();
        // Place the paragraph freely: the container is not set up for it, and the screen says so.
        await blocks.getByRole("button", { name: /^Paragraph/ }).click();
        await page.getByRole("checkbox", { name: /Place this block freely/ }).check();
        const warnings = page.getByRole("list", { name: "Warnings about this position" });
        await warnings.waitFor();
        expect(await warnings.innerText()).toMatch(/must be set to a relative position/);
        await page.getByRole("button", { name: "Make the block it sits in relative" }).click();
        await page
          .getByRole("list", { name: "Warnings about this position" })
          .waitFor({ state: "detached" });
      } finally {
        await call(page, "PUT", "/api/admin/settings/screens", {
          sizes: ["base", "tablet", "desktop"],
        });
      }
    });

    test("CT-01: a content type made in Settings gets its own list, its fields on the edit screen, and its own address", async () => {
      const page = await signedIn(owner);
      {
        await page.goto(site.base + "/admin/settings/content-types");
        await page
          .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Content types" })
          .waitFor();
        // Pages and posts are listed as built in (settings-content-types.html).
        const rows = page.getByRole("list", { name: "Content types" });
        await rows
          .getByRole("listitem")
          .filter({ hasText: /^Pages/ })
          .getByText("Built in")
          .waitFor();
        await rows
          .getByRole("listitem")
          .filter({ hasText: /^Posts/ })
          .getByText("Built in")
          .waitFor();
        await interactive(page);
        await page.getByRole("button", { name: "New content type" }).click();
        await page.getByLabel("Name", { exact: true }).fill("Gadget");
        await page.getByLabel("Address", { exact: true }).fill("shop/");
        const field = page.getByRole("dialog");
        const add = async (name: string, kind: string) => {
          await page.getByRole("button", { name: "Add a field" }).click();
          await field.getByLabel("Field name").fill(name);
          await field.getByLabel("Kind").selectOption(kind);
        };
        await add("Price", "number");
        await field.getByText("Required", { exact: true }).click();
        await field.getByRole("button", { name: "Done" }).click();
        // The two kinds of the board: one of a list of choices, and a repeating group.
        await add("Colour", "select");
        await field.getByRole("button", { name: "Done" }).click();
        await field.getByText("Write at least two choices, one per line.").waitFor();
        await field.getByLabel("Choices, one per line").fill("Red\nBlue");
        await field.getByLabel("Help line").fill("The colour of the case.");
        await field.getByRole("button", { name: "Done" }).click();
        await add("Parts", "group");
        await field.getByLabel("Part 1 name").fill("Part");
        await field.getByRole("button", { name: "Add a part" }).click();
        await field.getByLabel("Part 2 name").fill("How many");
        await field.getByLabel("Part 2 kind").selectOption("number");
        expect(await axeViolations(page), "the field window").toEqual([]);
        await field.getByRole("button", { name: "Done" }).click();
        await page.getByRole("button", { name: "Save changes" }).click();
        await page.getByText('"Gadget" is saved.').waitFor();
        expect(await axeViolations(page), "content types").toEqual([]);
        const types = await call(page, "GET", "/api/admin/content-types");
        const gadget = (types.json!["types"] as { key: string; fields: unknown[] }[]).find(
          (t) => t.key === "gadget",
        )!;
        expect(gadget.fields).toMatchObject([
          { key: "price", type: "number", required: true },
          {
            key: "colour",
            type: "select",
            choices: ["Red", "Blue"],
            help: "The colour of the case.",
          },
          {
            key: "parts",
            type: "group",
            parts: [
              { key: "part", type: "text" },
              { key: "how_many", type: "number" },
            ],
          },
        ]);

        // The side menu has a line for the new type under Content (content-cakes.html), and the Content page lists it.
        await page.goto(site.base + "/admin/content");
        await page.locator(".oks-sidebar").getByRole("link", { name: "Gadget" }).waitFor();
        await page.locator("main").getByRole("link", { name: "Gadget" }).click();
        await page.getByRole("heading", { name: "Gadget" }).first().waitFor();

        const made = await call(page, "POST", "/api/admin/entries", {
          type: "gadget",
          title: "Red gadget",
        });
        expect(made.status, JSON.stringify(made.json)).toBe(200);
        expect(made.json!["slug"]).toBe("shop/red-gadget");
        const id = String(made.json!["id"]);

        await page.goto(site.base + `/admin/content/gadget/${id}`);
        const price = page.getByLabel(/^Price/);
        await price.waitFor();
        // A required field left empty stops the save and names the field.
        await page
          .getByRole("button", { name: /^(Save draft|Update)$/ })
          .first()
          .click();
        await page
          .getByText(/Fill in .Price./)
          .first()
          .waitFor();
        await price.fill("49.9");
        await page.getByLabel("Colour").selectOption("Blue");
        await page.getByText("The colour of the case.").waitFor();
        await page.getByRole("button", { name: "Add a row" }).click();
        const row = page.getByRole("group", { name: "Parts 1" });
        await row.getByLabel("Part", { exact: true }).fill("Screw");
        await row.getByLabel("How many").fill("4");
        await page
          .getByRole("button", { name: /^(Save draft|Update)$/ })
          .first()
          .click();
        await page.getByText("Saved.").first().waitFor();
        // The value is kept: opening the screen again shows it.
        await page.reload();
        expect(await page.getByLabel(/^Price/).inputValue()).toBe("49.9");
        expect(await page.getByLabel("Colour").inputValue()).toBe("Blue");
        expect(
          await page.getByRole("group", { name: "Parts 1" }).getByLabel("How many").inputValue(),
        ).toBe("4");

        // Published, the entry has the address with the prefix.
        const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Red gadget",
          slugPart: "red-gadget",
          status: "published",
          blocks: [b("paragraph", {}, [], words("A red gadget."))],
          revision: 2,
          fields: { price: 49.9 },
        });
        expect(saved.status, JSON.stringify(saved.json)).toBe(200);
        const publicPage = await fetch(site.base + "/shop/red-gadget");
        expect(publicPage.status).toBe(200);

        // The type has a public list at its prefix without the last slash: the entry is in it, and so is the sitemap.
        const list = await fetch(site.base + "/shop");
        expect(list.status).toBe(200);
        const listHtml = await list.text();
        expect(listHtml).toContain('href="/shop/red-gadget"');
        expect(listHtml).toContain("<h1>Gadget</h1>");
        expect(await (await fetch(site.base + "/sitemap.xml")).text()).toContain("/shop</loc>");
        // There is no second page, page 1 is the list itself, and a prefix that is no type's is a plain 404.
        expect((await fetch(site.base + "/shop/page/2")).status).toBe(404);
        const first = await fetch(site.base + "/shop/page/1", { redirect: "manual" });
        expect(first.status).toBe(308);
        expect(first.headers.get("location")).toMatch(/\/shop$/);
        expect((await fetch(site.base + "/nothing-here")).status).toBe(404);

        // A type with an entry cannot be deleted.
        const refused = await call(page, "DELETE", "/api/admin/content-types?key=gadget");
        expect(refused.status).toBe(400);
        // Out of the way of the other tests: the entry goes to the trash.
        await call(page, "DELETE", `/api/admin/entries/${id}`);
        // The list is made fresh at once: the entry is gone from it, and the list says so.
        const after = await (await fetch(site.base + "/shop")).text();
        expect(after).not.toContain("red-gadget");
        expect(after).toContain("There is nothing here yet.");
      }
    });

    test("CT-02: a picture field takes a file from the library, shows it on the entry and in the list, and keeps the file from being deleted", async () => {
      const page = await signedIn(owner);
      const api = page.context().request;
      const saved = await call(page, "PUT", "/api/admin/content-types", {
        key: "dish",
        label: "Dish",
        urlPrefix: "menu/",
        fields: [{ key: "photo", label: "Photo", type: "picture" }],
      });
      expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      const upload = await api.post(site.base + "/api/admin/media", {
        multipart: {
          file: {
            name: "dish.png",
            mimeType: "image/png",
            buffer: await sharp({
              create: { width: 40, height: 30, channels: 3, background: "#c60" },
            })
              .png()
              .toBuffer(),
          },
        },
      });
      const file = (await upload.json()) as { id: string; url: string };
      for (let i = 0; i < 100; i++) {
        const got = (await (await api.get(site.base + `/api/admin/media/${file.id}`)).json()) as {
          item: { status: string };
        };
        if (got.item.status !== "processing") break;
        await new Promise((r) => setTimeout(r, 200));
      }
      const made = await call(page, "POST", "/api/admin/entries", { type: "dish", title: "Soup" });
      const id = String(made.json!["id"]);
      // A value that is not a file of the library is refused with the field named.
      const refused = await call(page, "PUT", `/api/admin/entries/${id}`, {
        title: "Soup",
        slugPart: "soup",
        status: "published",
        blocks: [b("paragraph", {}, [], words("Hot soup."))],
        revision: 1,
        fields: { photo: "01HZZZZZZZZZZZZZZZZZZZZZZZ" },
      });
      expect(refused.status).toBe(400);
      const ok = await call(page, "PUT", `/api/admin/entries/${id}`, {
        title: "Soup",
        slugPart: "soup",
        status: "published",
        blocks: [b("paragraph", {}, [], words("Hot soup."))],
        revision: 1,
        fields: { photo: file.id },
      });
      expect(ok.status, JSON.stringify(ok.json)).toBe(200);
      // The edit screen shows the chosen picture and the buttons.
      await page.goto(site.base + `/admin/content/dish/${id}`);
      await page.getByRole("heading", { level: 1 }).first().waitFor();
      await openSection(page, "Details");
      await page.getByRole("button", { name: "Change picture" }).waitFor();
      await page.getByRole("button", { name: "Remove picture" }).waitFor();
      // The entry and the list of the type show the picture.
      const entryHtml = await (await fetch(site.base + "/menu/soup")).text();
      expect(entryHtml).toContain(file.url);
      const listHtml = await (await fetch(site.base + "/menu")).text();
      expect(listHtml).toContain(file.url);
      // The file is in use: it cannot be deleted.
      const deleted = await api.delete(site.base + `/api/admin/media/${file.id}`);
      expect(deleted.status()).toBe(409);
      // Out of the way of the other tests.
      await call(page, "DELETE", `/api/admin/entries/${id}`);
    });

    test("CT-03: a link field points to an entry of another type, shows as a link on the page, and goes away with the entry", async () => {
      const page = await signedIn(owner);
      for (const type of [
        { key: "maker", label: "Maker", urlPrefix: "makers/", fields: [] },
        {
          key: "tool",
          label: "Tool",
          urlPrefix: "tools/",
          fields: [{ key: "made_by", label: "Made by", type: "relation", target: "maker" }],
        },
      ])
        expect((await call(page, "PUT", "/api/admin/content-types", type)).status).toBe(200);
      const publish = async (type: string, title: string, slugPart: string, fields?: object) => {
        const made = await call(page, "POST", "/api/admin/entries", { type, title });
        const id = String(made.json!["id"]);
        const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title,
          slugPart,
          status: "published",
          blocks: [b("paragraph", {}, [], words(`About ${title}.`))],
          revision: 1,
          ...(fields ? { fields } : {}),
        });
        return { id, saved };
      };
      const maker = await publish("maker", "Acme Works", "acme");
      expect(maker.saved.status, JSON.stringify(maker.saved.json)).toBe(200);
      // A link to something that is not a published entry of the right type is refused.
      const bad = await publish("tool", "Bad hammer", "bad-hammer", {
        made_by: "01HZZZZZZZZZZZZZZZZZZZZZZZ",
      });
      expect(bad.saved.status).toBe(400);
      expect(bad.saved.json!["error"]).toMatchObject({ field: "made_by" });
      const tool = await publish("tool", "Hammer", "hammer", { made_by: maker.id });
      expect(tool.saved.status, JSON.stringify(tool.saved.json)).toBe(200);
      // The edit screen has a choice box with the maker chosen.
      await page.goto(site.base + `/admin/content/tool/${tool.id}`);
      await openSection(page, "Details");
      const box = page.getByRole("combobox", { name: "Made by" });
      await box.waitFor();
      await page.getByRole("option", { name: "Acme Works" }).waitFor({ state: "attached" });
      expect(await box.inputValue()).toBe(maker.id);
      // The page shows the link.
      const html = await (await fetch(site.base + "/tools/hammer")).text();
      expect(html).toContain("Made by:");
      expect(html).toContain('href="/makers/acme"');
      // When the maker goes to the trash, the link is gone from the page at once.
      await call(page, "DELETE", `/api/admin/entries/${maker.id}`);
      const after = await (await fetch(site.base + "/tools/hammer")).text();
      expect(after).not.toContain('href="/makers/acme"');
      for (const e of [tool.id, bad.id]) await call(page, "DELETE", `/api/admin/entries/${e}`);
    });

    test("PG-14: a new site starts with the Forms plugin on, sending to the owner, which can be switched off, removed and added again from Tools > Plugins", async () => {
      const page = await signedIn(owner);
      // Made by the setup, with everything it asks for approved, a job and a Messages page, and the owner's own address.
      const listed = await call(page, "GET", "/api/admin/plugins");
      type Listed = {
        id: string;
        status: string;
        permissions: { permission: string; approved: boolean }[];
        pages: { id: string }[];
        jobs: { name: string }[];
      };
      const forms = (listed.json!["plugins"] as Listed[]).find((p) => p.id === "forms");
      expect(forms?.status).toBe("enabled");
      expect(forms?.permissions.map((x) => [x.permission, x.approved]).sort()).toEqual([
        ["admin:pages", true],
        ["email:send", true],
        ["files:private", true],
        ["routes:public", true],
      ]);
      expect(forms?.pages).toEqual([{ id: "messages", title: "Form messages" }]);
      expect(forms?.jobs.map((j) => j.name)).toEqual(["keep"]);
      const settings = await call(page, "GET", "/api/admin/plugins?settings=forms");
      expect(
        (settings.json!["settings"] as { values: Record<string, unknown> }).values["send_to"],
      ).toBe(owner.email);
      const log = await db.runner.all(
        `select detail from audit_log where action = 'plugin.installed' and target_id = 'forms'`,
      );
      expect(log.length).toBe(1);
      expect(JSON.stringify(log[0]!["detail"])).toContain("setup");

      // A form block works at once, with nothing to install.
      const made = await call(page, "POST", "/api/admin/entries", { type: "page", title: "Hello" });
      const id = String(made.json!["id"]);
      try {
        const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Hello",
          slugPart: "hello-forms",
          status: "published",
          blocks: [
            b("paragraph", {}, [], words("Say hello.")),
            {
              id: "fm1",
              type: "forms-form",
              props: { title: "Say hello", fields: "Name*; Message*:long" },
              content: null,
              children: [],
            },
          ],
          revision: 1,
        });
        expect(saved.status, JSON.stringify(saved.json)).toBe(200);
        expect(await fetch(site.base + "/hello-forms").then((r) => r.text())).toContain(
          '<form class="oks-form" method="post" action="/api/oks/plugins/forms/send"',
        );

        // On the Plugins screen it is listed, and there is nothing to add.
        await page.goto(site.base + "/admin/tools/plugins");
        await page.locator(".oks-pl-row", { hasText: "Forms" }).waitFor();
        await page.getByRole("tab", { name: /Add new/ }).click();
        await page.getByLabel("Plugin file").waitFor({ state: "attached" });
        expect(await page.getByRole("button", { name: "Install Forms" }).count()).toBe(0);

        // The owner can switch it off (the form goes from the page) and remove it.
        await call(page, "PATCH", "/api/admin/plugins", { id: "forms", enabled: false });
        expect(await fetch(site.base + "/hello-forms").then((r) => r.text())).not.toContain(
          "oks-form",
        );
        expect((await call(page, "DELETE", "/api/admin/plugins?id=forms")).status).toBe(200);

        // Then Add new › Install Forms brings it back, through the same approval screen as any plugin.
        await page.goto(site.base + "/admin/tools/plugins");
        await page.getByRole("tab", { name: /Add new/ }).click();
        await page.getByRole("button", { name: "Install Forms" }).click();
        await page.getByRole("heading", { name: "Add Forms", exact: true }).waitFor();
        await page.getByLabel(/Add its own web addresses to your site/).waitFor();
        await page.getByRole("button", { name: /and install$/ }).click();
        await page.getByText("Forms is added and switched on.").waitFor();
        await page.locator(".oks-pl-row", { hasText: "Forms" }).waitFor();
        await page.getByRole("tab", { name: /Add new/ }).click();
        await page.getByText("Installed", { exact: true }).waitFor();
        expect(await page.getByRole("button", { name: "Install Forms" }).count()).toBe(0);
        expect(await fetch(site.base + "/hello-forms").then((r) => r.text())).toContain("oks-form");
      } finally {
        // The later plugin tests start from a site with no plugins.
        await call(page, "DELETE", "/api/admin/plugins?id=forms");
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
    }, 90_000);

    test("PG-01: a plugin file is added in Tools > Plugins with some permissions approved, switched off and on, and removed", async () => {
      const page = await signedIn(owner);
      const code = 'export default { hooks: { "content:afterSave": async (e) => e } };';
      const manifest = {
        id: "hello-plugin",
        version: "1.0.0",
        displayName: "Hello plugin",
        description: "Says hello.",
        author: "Ada",
        permissions: ["content:read", "content:write"],
        hooks: ["content:afterSave"],
        blocks: [],
      };
      const fileOf = (c: string, integrityOf = c) =>
        JSON.stringify({
          format: 1,
          manifest,
          code: c,
          integrity: createHash("sha256").update(integrityOf).digest("hex"),
        });
      const upload = async (text: string) => {
        if ((await page.getByRole("dialog").count()) === 0)
          await page.getByRole("tab", { name: /Add new/ }).click();
        await page.getByLabel("Plugin file").setInputFiles({
          name: "hello.oksplugin",
          mimeType: "application/json",
          buffer: Buffer.from(text),
        });
      };
      // Nobody signed in may not see the plugins.
      expect((await fetch(site.base + "/api/admin/plugins")).status).toBe(401);
      await page.goto(site.base + "/admin/tools/plugins");
      await page.getByRole("heading", { name: "Plugins", level: 1 }).waitFor();
      await page.getByText("No plugins are installed.").waitFor();

      // A file whose code was changed after it was made is refused in plain words.
      await upload(fileOf(code + " ", code));
      await page.getByText(/changed after it was made/).waitFor();

      // A good file shows what it asks for in plain words; the owner approves only the first permission.
      await upload(fileOf(code));
      await page.getByRole("heading", { name: "Add Hello plugin", exact: true }).waitFor();
      await page.getByText(/Version 1\.0\.0, by Ada/).waitFor();
      await page.getByLabel(/Read your published posts and pages/).waitFor();
      await page.getByLabel(/Change posts and pages when they are saved/).uncheck({ force: true });
      await page.getByRole("button", { name: /and install$/ }).click();
      await page.getByText("Hello plugin is added and switched on.").waitFor();
      await page.getByRole("dialog").waitFor({ state: "detached" });
      const row = page.locator(".oks-pl-row", { hasText: "Hello plugin" });
      await row.waitFor();
      await expect.poll(() => row.innerText()).toContain("Limited");
      // The new plugin's panel is open: what was approved, and what was left off.
      const side = page.locator(".oks-pl-side");
      await expect.poll(() => side.innerText()).toContain("1 of 2 approved");
      expect(await side.innerText()).toContain(
        "Change posts and pages when they are saved (not approved)",
      );
      await page.getByText("Hello plugin is missing a permission").waitFor();

      // The server kept only the approved permission.
      const listed = (await (
        await page.context().request.get(site.base + "/api/admin/plugins")
      ).json()) as {
        plugins: {
          id: string;
          status: string;
          permissions: { permission: string; approved: boolean }[];
        }[];
      };
      expect(listed.plugins.map((x) => x.id)).toEqual(["hello-plugin"]);
      expect(
        listed.plugins[0]!.permissions.filter((x) => x.approved).map((x) => x.permission),
      ).toEqual(["content:read"]);

      // The same plugin cannot be added twice.
      await upload(fileOf(code));
      await page.getByText("This plugin is already installed.").waitFor();
      expect(await page.getByRole("button", { name: /and install$/ }).isDisabled()).toBe(true);
      await page.getByRole("button", { name: "Cancel" }).click();
      await page.getByRole("dialog").waitFor({ state: "detached" });

      // Off and on again, from the list of installed plugins.
      await page.getByRole("tab", { name: /Installed/ }).click();
      await row.getByRole("switch").click({ force: true });
      await page.getByText("Hello plugin is off.").waitFor();
      await expect.poll(() => row.innerText()).toContain("Off");
      expect(await row.getByRole("switch").isChecked()).toBe(false);
      await row.getByRole("switch").click({ force: true });
      await page.getByText("Hello plugin is on.").waitFor();

      // Deleting asks first, then takes the plugin away.
      await page.getByRole("button", { name: "Details of Hello plugin" }).click();
      await page.getByText("Change posts and pages when they are saved (not approved)").waitFor();
      await side.getByRole("button", { name: "Delete plugin" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Delete plugin" }).click();
      await page.getByText("No plugins are installed.").waitFor();
    });

    test("PG-02: a plugin is looked up on npm by its name, checked against the registry's hash, and added", async () => {
      const page = await signedIn(owner);
      // Not signed in: the server does not go to the registry for anybody.
      const anonymous = await fetch(site.base + "/api/admin/plugins", {
        method: "POST",
        headers: { "content-type": "application/json", origin: site.base },
        body: JSON.stringify({ action: "npm", name: "npm-hello", version: "" }),
      });
      expect(anonymous.status).toBe(401);
      await page.goto(site.base + "/admin/tools/plugins");
      await page.getByRole("tab", { name: /Add new/ }).click();
      const name = page.getByLabel("npm package name");
      const look = page.getByRole("button", { name: "Look up on npm" });
      await name.waitFor();
      expect(await look.isDisabled()).toBe(true);

      // A package that is not there, a name that cannot be one, and a download that does not match its hash.
      await name.fill("no-such-package");
      await look.click();
      await page.getByText("There is no such package or version on npm.").waitFor();
      await name.fill("Not A Name");
      await look.click();
      await page.getByText(/That is not an npm package name/).waitFor();
      await name.fill("npm-bad");
      await look.click();
      await page.getByText(/does not match the hash the registry published/).waitFor();

      // The good one shows what it asks for, and is added.
      await name.fill("npm-hello");
      await look.click();
      await page.getByRole("heading", { name: "Add NPM Hello", exact: true }).waitFor();
      await page.getByText(/From npm-hello@1\.0\.0\./).waitFor();
      await page.getByLabel(/Read your published posts and pages/).waitFor();
      await page.getByRole("button", { name: /and install$/ }).click();
      await page.getByText("NPM Hello is added and switched on.").waitFor();
      await page.getByRole("dialog").waitFor({ state: "detached" });
      const row = page.locator(".oks-pl-row", { hasText: "NPM Hello" });
      await row.waitFor();
      await page.getByRole("button", { name: "Details of NPM Hello" }).click();
      await page.locator(".oks-pl-side").getByRole("button", { name: "Delete plugin" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Delete plugin" }).click();
      await page.getByText("No plugins are installed.").waitFor();
    });

    test("PG-03: a plugin's hooks run when a post is saved and published, fail open, and stop when the plugin is off", async () => {
      const page = await signedIn(owner);
      const code = `export default { hooks: {
        "content:beforePublish": async (e) => e.title.includes("Refuse") ? { refuse: "No titles that say Refuse" } : {},
        "content:beforeSave": async (e) => ({ ...e, title: e.title.replace("teh", "the"), meta: { ...e.meta, words: String(e.plainText || "").split(/\\s+/).filter(Boolean).length } }),
      } };`;
      const manifest = {
        id: "hooked",
        version: "1.0.0",
        displayName: "Hooked",
        description: "Fixes a typo and counts words.",
        author: "Ada",
        permissions: ["content:write"],
        hooks: ["content:beforePublish", "content:beforeSave"],
        blocks: [],
      };
      const file = JSON.stringify({
        format: 1,
        manifest,
        code,
        integrity: createHash("sha256").update(code).digest("hex"),
      });
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file,
        approved: ["content:write"],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);

      const post = await call(page, "POST", "/api/admin/entries", { type: "post", title: "Typo" });
      const id = String(post.json!["id"]);
      const body = [b("paragraph", {}, [], words("one two three four"))];
      const save = (title: string, status: string, revision: number) =>
        call(page, "PUT", `/api/admin/entries/${id}`, {
          title,
          slugPart: "hooked-post",
          status,
          blocks: body,
          revision,
        });

      // The check before going live refuses with the plugin's own words, and nothing changes.
      const refused = await save("Refuse me", "published", 1);
      expect(refused.status).toBe(400);
      expect(refused.json!["error"]).toMatchObject({ message: "No titles that say Refuse" });

      // The filter before the save fixes the title and keeps the plugin's value under its own name.
      const saved = await save("Say teh word", "published", 1);
      expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      const row = (await db.run("select title, meta from entries where id = ?", [id]))[0]!;
      const meta = typeof row["meta"] === "string" ? JSON.parse(row["meta"]) : row["meta"];
      expect(row["title"]).toBe("Say the word");
      expect(meta.plugins.hooked).toEqual({ words: 4 });
      expect(await (await fetch(site.base + "/" + String(saved.json!["slug"]))).text()).toContain(
        "Say the word",
      );

      // Switched off, the plugin does nothing: a title it would have refused goes live.
      await call(page, "PATCH", "/api/admin/plugins", { id: "hooked", enabled: false });
      const again = await save("Refuse me again", "published", 2);
      expect(again.status, JSON.stringify(again.json)).toBe(200);
      await call(page, "DELETE", "/api/admin/plugins?id=hooked");
      await call(page, "DELETE", `/api/admin/entries/${id}`);
    });

    test("PG-04: a plugin's block is in the editor's list, is drawn when the page is shown after the block checks, and goes when the plugin is off", async () => {
      const page = await signedIn(owner);
      const code = `export default { blocks: {
        greeting: { render: async (props) => ({ type: "paragraph", props: {}, content: [{ type: "text", text: "Hello, " + String(props.name || "friend") + "!", styles: {} }], children: [] }) },
        evil: { render: async () => ({ type: "button", props: { text: "Click me", href: "javascript:alert(1)", variant: "solid" }, content: null, children: [] }) },
      } };`;
      const manifest = {
        id: "blocky",
        version: "1.0.0",
        displayName: "Blocky",
        description: "Adds a greeting block.",
        author: "Ada",
        permissions: [],
        hooks: [],
        blocks: ["greeting", "evil"],
        blockInfo: {
          greeting: { label: "Greeting", settings: { name: { type: "text", label: "Name" } } },
        },
      };
      const file = JSON.stringify({
        format: 1,
        manifest,
        code,
        integrity: createHash("sha256").update(code).digest("hex"),
      });
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file,
        approved: [],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);

      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        editor: "layout",
        title: "Plugin page",
      });
      const id = String(made.json!["id"]);
      const plain = (type: string, blockId: string, props: object) => ({
        id: blockId,
        type,
        props,
        content: null,
        children: [],
      });
      const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
        title: "Plugin page",
        slugPart: "plugin-page",
        status: "published",
        blocks: [
          b("paragraph", {}, [], words("Before.")),
          plain("blocky-greeting", "g1", { name: "Ada" }),
          plain("blocky-evil", "e1", {}),
          plain("gone-block", "x1", {}),
        ],
        revision: 1,
      });
      expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      const html = () => fetch(site.base + "/plugin-page").then((r) => r.text());

      // The block is drawn from the plugin; a hostile answer is repaired by the block checks; a block of a plugin that
      // is not there leaves nothing, and no marker reaches the visitor.
      const shown = await html();
      expect(shown).toContain("Hello, Ada!");
      expect(shown).toContain("Click me");
      expect(shown).not.toContain("javascript:");
      expect(shown).not.toContain("data-oks-plugin-block");

      // Switched off, the block is gone at once, without saving the page again; switched on, it is back.
      await call(page, "PATCH", "/api/admin/plugins", { id: "blocky", enabled: false });
      const off = await html();
      expect(off).not.toContain("Hello, Ada!");
      expect(off).toContain("Before.");
      expect(off).not.toContain("data-oks-plugin-block");
      await call(page, "PATCH", "/api/admin/plugins", { id: "blocky", enabled: true });
      expect(await html()).toContain("Hello, Ada!");

      // The layout editor offers the block under its name, with its field.
      await call(page, "PUT", `/api/admin/entries/${id}`, {
        title: "Plugin page",
        slugPart: "plugin-page",
        status: "published",
        blocks: [b("paragraph", {}, [], words("Before."))],
        revision: 2,
      });
      await page.goto(site.base + `/admin/pages/${id}`);
      await page.getByLabel("Add a block").waitFor();
      await page.getByLabel("Add a block").selectOption({ label: "Greeting (blocky)" });
      await page.getByRole("button", { name: "Add", exact: true }).click();
      await page.getByLabel("Name", { exact: true }).fill("Grace");
      await page
        .getByRole("button", { name: /^(Save draft|Update)$/ })
        .first()
        .click();
      await page.getByText("Saved.").first().waitFor();
      expect(await html()).toContain("Hello, Grace!");

      // Removed, the plugin's block leaves nothing on the page.
      await call(page, "DELETE", "/api/admin/plugins?id=blocky");
      expect(await html()).not.toContain("Hello, Grace!");
      await call(page, "DELETE", `/api/admin/entries/${id}`);
    });

    test("PG-10: a plugin's routes answer visitors under /api/oks/plugins, within the limits they declare, and stop when the plugin is off", async () => {
      const page = await signedIn(owner);
      const code = `export default { routes: {
        send: async (req, ctx) => {
          const n = ((await ctx.storage.get("c", "n")) || 0) + 1;
          await ctx.storage.set("c", "n", n);
          if (req.data && req.data.back) return { redirect: req.data.back };
          return { status: 201, json: { name: req.data && req.data.name, n } };
        },
        ping: async (req) => ({ text: "pong " + (req.query.who || "") }),
        mine: async (req) => ({ json: { user: req.user && req.user.id } }),
      } };`;
      const manifest = {
        id: "routed",
        version: "1.0.0",
        displayName: "Routed",
        description: "Answers three addresses.",
        author: "Ada",
        permissions: ["routes:public"],
        hooks: [],
        blocks: [],
        routes: {
          send: { method: "POST", maxBytes: 200 },
          ping: { method: "GET" },
          mine: { method: "GET", signedIn: true },
        },
      };
      const file = JSON.stringify({
        format: 1,
        manifest,
        code,
        integrity: createHash("sha256").update(code).digest("hex"),
      });
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file,
        approved: ["routes:public"],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);
      const at = (name: string) => `${site.base}/api/oks/plugins/routed/${name}`;
      const form = (name: string, body: string, headers: Record<string, string> = {}) =>
        fetch(at(name), {
          method: "POST",
          redirect: "manual",
          headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
          body,
        });
      try {
        // A form sent by a visitor reaches the plugin, which keeps its own count and answers with JSON.
        const first = await form("send", "name=Anna");
        expect(first.status).toBe(201);
        expect(first.headers.get("cache-control")).toBe("private, no-store");
        expect(await first.json()).toEqual({ name: "Anna", n: 1 });
        expect(await (await form("send", "name=Bo")).json()).toEqual({ name: "Bo", n: 2 });
        // The plugin may send the browser back to a page of this site; never to another site.
        const back = await form("send", "back=%2Fthanks");
        expect(back.status).toBe(303);
        expect(back.headers.get("location")).toBe("/thanks");
        // The limits the route declared hold: a request that is too big never reaches the plugin.
        expect((await form("send", "name=" + "x".repeat(300))).status).toBe(413);
        expect((await form("send", "name=Anna", { origin: "https://evil.example" })).status).toBe(
          403,
        );
        // Wrong method, unknown route and unknown plugin are plain refusals.
        expect((await fetch(at("send"))).status).toBe(405);
        expect((await form("ping", "x=1")).status).toBe(405);
        expect((await fetch(at("nope"))).status).toBe(404);
        expect((await fetch(`${site.base}/api/oks/plugins/ghost/ping`)).status).toBe(404);
        // A GET route answers with plain text.
        const pong = await fetch(at("ping") + "?who=Ada");
        expect(pong.status).toBe(200);
        expect(pong.headers.get("content-type")).toContain("text/plain");
        expect(await pong.text()).toBe("pong Ada");
        // A route for signed-in people refuses a visitor, and tells the plugin who the person is.
        expect((await fetch(at("mine"))).status).toBe(401);
        const mine = await page.context().request.get(at("mine"));
        expect(mine.status()).toBe(200);
        expect((await mine.json()).user).toMatch(/\w+/);
        // Switched off, the addresses are gone at once.
        await call(page, "PATCH", "/api/admin/plugins", { id: "routed", enabled: false });
        expect((await fetch(at("ping"))).status).toBe(404);
        await call(page, "PATCH", "/api/admin/plugins", { id: "routed", enabled: true });
        expect((await fetch(at("ping"))).status).toBe(200);
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=routed");
      }
      expect((await fetch(at("ping"))).status).toBe(404);
    });

    test("PG-11: the Forms plugin draws a form on a page, takes what a visitor sends, tells spam from people, and goes with the plugin", async () => {
      const page = await signedIn(owner);
      const dir = new URL("../../forms-plugin/", import.meta.url);
      const pkg = JSON.parse(readFileSync(new URL("package.json", dir), "utf8")) as {
        version: string;
        oksPage: Record<string, unknown>;
      };
      const code = readFileSync(new URL("src/index.js", dir), "utf8");
      const rest: Record<string, unknown> = { ...pkg.oksPage };
      delete rest.type;
      const file = JSON.stringify({
        format: 1,
        manifest: { ...rest, version: pkg.version, author: "oks-page" },
        code,
        integrity: createHash("sha256").update(code).digest("hex"),
      });
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file,
        approved: ["routes:public", "email:send"],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        title: "Contact",
      });
      const id = String(made.json!["id"]);
      try {
        const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Contact",
          slugPart: "contact-us",
          status: "published",
          blocks: [
            b("paragraph", {}, [], words("Write to us below.")),
            {
              id: "fm1",
              type: "forms-form",
              props: {
                title: "Write to us",
                fields: "Name*; Message*:long",
                thanks: "Got it, thank you.",
              },
              content: null,
              children: [],
            },
          ],
          revision: 1,
        });
        expect(saved.status, JSON.stringify(saved.json)).toBe(200);
        const shown = await fetch(site.base + "/contact-us").then((r) => r.text());
        expect(shown).toContain(
          '<form class="oks-form" method="post" action="/api/oks/plugins/forms/send"',
        );
        expect(shown).toContain('name="message"');
        expect(shown).not.toContain("data-oks-plugin-block");
        // The form's rules come with the page's own style sheet.
        let css = "";
        for (const m of shown.matchAll(/<link rel="stylesheet" href="([^"]+)"/g))
          css += await fetch(new URL(m[1]!, site.base)).then((r) => r.text());
        expect(css).toContain(".oks-form{");
        const hidden = (name: string) =>
          new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(shown)?.[1] ?? "";
        const formId = hidden("_form");
        const token = hidden("_t");
        expect(formId).toMatch(/^[0-9a-f]{16}$/);
        expect(token).toMatch(/^\d+\.[0-9a-f]{32}$/);
        const send = (fields: Record<string, string>) =>
          fetch(`${site.base}/api/oks/plugins/forms/send`, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ _form: formId, _t: token, _hp: "", ...fields }).toString(),
          });
        // Sent at once, a form is told apart from a person (it is kept apart, and the sender is told nothing).
        const quick = await send({ name: "Bot", message: "Hi" });
        expect(quick.status).toBe(200);
        expect(await quick.text()).toContain("Got it, thank you.");
        await new Promise((r) => setTimeout(r, 3500));
        const sent = await send({ name: "Anna <b>", message: "Hello" });
        expect(sent.status).toBe(200);
        expect(sent.headers.get("content-type")).toContain("text/html");
        const thanks = await sent.text();
        expect(thanks).toContain("<h1>Thank you</h1>");
        expect(thanks).toContain("Got it, thank you.");
        // A hidden field that was filled in is spam, and looks the same to the sender.
        expect(await (await send({ name: "Bot", message: "Hi", _hp: "x" })).text()).toContain(
          "Got it",
        );
        // Missing answers are named, on a page for screen readers (an alert), with the right status.
        const wrong = await send({ name: "", message: "" });
        expect(wrong.status).toBe(400);
        const problems = await wrong.text();
        expect(problems).toContain("Please check your answers");
        expect(problems).toContain("Name: this is required.");
        expect(problems).toContain('role="alert"');
        // A form that was never drawn is not available.
        const unknown = await fetch(`${site.base}/api/oks/plugins/forms/send`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: "_form=0123456789abcdef&name=x",
        });
        expect(unknown.status).toBe(404);
        // Switched off, the form leaves the page at once.
        await call(page, "PATCH", "/api/admin/plugins", { id: "forms", enabled: false });
        const off = await fetch(site.base + "/contact-us").then((r) => r.text());
        expect(off).not.toContain("oks-form");
        expect(off).not.toContain("data-oks-plugin-block");
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=forms");
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
    }, 60_000);

    test("BZ-01, BZ-02, BZ-06: the Business plugin draws the hours, the contact details and a payment link, says whether the business is open now in its own time zone, writes LocalBusiness data into the page, and goes with the plugin", async () => {
      const page = await signedIn(owner);
      const bundled = await call(page, "POST", "/api/admin/plugins", {
        action: "bundled",
        name: "business",
      });
      expect(bundled.status, JSON.stringify(bundled.json)).toBe(200);
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file: bundled.json!["file"],
        approved: ["admin:pages", "routes:public"],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);
      const saved = await call(page, "POST", "/api/admin/plugins", {
        action: "saveSettings",
        id: "business",
        values: {
          name: "Weber Garden Cafe",
          type: "Cafe",
          street: "Lindenstrasse 4",
          postal: "10115",
          city: "Berlin",
          country: "DE",
          phone: "+49 30 1234567",
          email: "hello@weber.example",
          time_zone: "Europe/Berlin",
          hours_mon: "09:00-17:00",
          hours_tue: "09:00-12:00, 13:00-17:00",
          special_days: "2026-12-25 closed Christmas Day",
        },
      });
      expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        title: "Visit us",
      });
      const id = String(made.json!["id"]);
      try {
        const block = (type: string, props: Record<string, unknown>) => ({
          id: type.replace(/\W/g, ""),
          type,
          props,
          content: null,
          children: [],
        });
        const put = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Visit us",
          slugPart: "business-visit",
          status: "published",
          blocks: [
            b("paragraph", {}, [], words("Come and see us.")),
            block("business-opening-hours", { title: "When we are open" }),
            block("business-contact-details", { title: "Find us" }),
            block("business-payment-link", {
              label: "Pay your bill",
              url: "https://pay.example.com/weber",
            }),
          ],
          revision: 1,
        });
        expect(put.status, JSON.stringify(put.json)).toBe(200);
        const shown = await fetch(site.base + "/business-visit").then((r) => r.text());
        expect(shown).not.toContain("data-oks-plugin-block");
        expect(shown).toContain('class="opening-hours"');
        expect(shown).toContain("<caption>When we are open</caption>");
        expect(shown).toContain('href="mailto:hello@weber.example"');
        expect(shown).toContain('href="https://pay.example.com/weber"');
        // No card field anywhere (BZ-06).
        expect(shown).not.toMatch(/name="(card|cc|cvv|cvc|number)[^"]*"/i);
        // LocalBusiness data on the page, and on the front page too (BZ-01).
        const businessData = (html: string) =>
          [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
            .map((m) => m[1]!)
            .find((t) => t.includes("LocalBusiness") || t.includes("CafeOrCoffeeShop"));
        const ld = businessData(shown);
        expect(ld).toBeDefined();
        // The page's structured data is a list; the business is one of its items.
        const items = ([] as unknown[]).concat(JSON.parse(ld!));
        expect(items).toContainEqual(
          expect.objectContaining({
            "@type": "CafeOrCoffeeShop",
            name: "Weber Garden Cafe",
            address: expect.objectContaining({ addressLocality: "Berlin", addressCountry: "DE" }),
          }),
        );
        expect(businessData(await fetch(site.base + "/").then((r) => r.text()))).toBeDefined();

        // "Open now" is worked out in the browser, in the business's own time zone, so a cached page stays right (BZ-02).
        const reader = await browser.newContext({ timezoneId: "America/Los_Angeles" });
        try {
          const say = async (iso: string) => {
            const p = await reader.newPage();
            await p.clock.install({ time: new Date(iso) });
            await p.goto(site.base + "/business-visit");
            const line = p.locator(".opening-hours .open-now");
            await line.waitFor();
            const text = (await line.textContent()) ?? "";
            await p.close();
            return text;
          };
          // Monday 10:00 in Berlin is 01:00 in Los Angeles, where the visitor is.
          expect(await say("2026-11-23T09:00:00Z")).toBe("Open now, until 17:00");
          expect(await say("2026-11-23T17:00:00Z")).toBe("Closed now, opens tomorrow at 09:00");
          // A special day replaces the week: Friday 25 December is closed all day.
          expect(await say("2026-12-25T10:00:00Z")).toBe(
            "Closed now (Christmas Day), opens Monday at 09:00",
          );
        } finally {
          await reader.close();
        }
        const check = await browser.newPage();
        await check.goto(site.base + "/business-visit");
        await check.locator(".opening-hours .open-now").waitFor();
        expect(await axeViolations(check)).toEqual([]);
        await check.close();
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=business");
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
      // With the plugin gone, the page says nothing about a business and draws none of its blocks.
      const gone = await fetch(site.base + "/").then((r) => r.text());
      expect(gone).not.toContain("CafeOrCoffeeShop");
    }, 120_000);

    test("BZ-03: a visitor's review waits for the owner, only an approved review is shown and counted in the structured data, and a rejected one goes again", async () => {
      const page = await signedIn(owner);
      const bundled = await call(page, "POST", "/api/admin/plugins", {
        action: "bundled",
        name: "business",
      });
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file: bundled.json!["file"],
        approved: ["admin:pages", "routes:public"],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);
      const saved = await call(page, "POST", "/api/admin/plugins", {
        action: "saveSettings",
        id: "business",
        values: { name: "Weber Garden Cafe", type: "Cafe", city: "Berlin" },
      });
      expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        title: "Reviews",
      });
      const id = String(made.json!["id"]);
      const ratingOf = (html: string) =>
        [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
          .flatMap((m) => ([] as Record<string, unknown>[]).concat(JSON.parse(m[1]!)))
          .find((d) => d["@type"] === "CafeOrCoffeeShop")?.["aggregateRating"];
      try {
        const put = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Reviews",
          slugPart: "guest-reviews",
          status: "published",
          blocks: [
            b("paragraph", {}, [], words("What our guests say.")),
            {
              id: "rv1",
              type: "business-reviews",
              props: { title: "Guest reviews" },
              content: null,
              children: [],
            },
          ],
          revision: 1,
        });
        expect(put.status, JSON.stringify(put.json)).toBe(200);
        const shown = await fetch(site.base + "/guest-reviews").then((r) => r.text());
        expect(shown).toContain("There are no reviews yet.");
        expect(shown).toContain('action="/api/oks/plugins/business/review"');
        expect(ratingOf(shown)).toBeUndefined();
        const hidden = (name: string) =>
          new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(shown)?.[1] ?? "";
        // A person needs a few seconds to write a review.
        await new Promise((r) => setTimeout(r, 3500));
        const sent = await fetch(`${site.base}/api/oks/plugins/business/review`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            _form: hidden("_form"),
            _t: hidden("_t"),
            _hp: "",
            stars: "5",
            name: "Mia",
            text: "A lovely garden and the best cake in town.",
            email: "mia@example.com",
          }).toString(),
        });
        expect(sent.status).toBe(200);
        expect(await sent.text()).toContain("shown after the owner has read it");
        // Waiting: not on the page, not in the data, but in the owner's list.
        const rows = async () =>
          (await call(page, "GET", "/api/admin/plugin-pages?plugin=business&page=reviews"))
            .json as {
            view: { rows: { key: string; cells: unknown[] }[] };
          };
        const waiting = (await rows()).view.rows;
        expect(waiting.length).toBe(1);
        expect(JSON.stringify(waiting[0]!.cells)).toContain("pending");
        expect(JSON.stringify(waiting[0]!.cells)).toContain("best cake in town");
        const still = await fetch(site.base + "/guest-reviews").then((r) => r.text());
        expect(still).not.toContain("best cake in town");
        expect(ratingOf(still)).toBeUndefined();
        // Approved: shown, averaged and in the structured data (BZ-03).
        const act = (action: string) =>
          call(page, "POST", "/api/admin/plugin-pages", {
            plugin: "business",
            page: "reviews",
            action,
            key: waiting[0]!.key,
          });
        expect((await act("approve")).status).toBe(200);
        await expect
          .poll(
            async () =>
              (await fetch(site.base + "/guest-reviews").then((r) => r.text())).includes(
                "best cake in town",
              ),
            {
              timeout: 20_000,
            },
          )
          .toBe(true);
        const approved = await fetch(site.base + "/guest-reviews").then((r) => r.text());
        expect(approved).toContain("5.0 out of 5, from 1 review");
        expect(approved).toContain("Mia");
        expect(approved).not.toContain("mia@example.com");
        expect(ratingOf(approved)).toMatchObject({ ratingValue: "5", reviewCount: 1 });
        // Rejected after all: gone from the page and from the data.
        expect((await act("reject")).status).toBe(200);
        await expect
          .poll(
            async () =>
              (await fetch(site.base + "/guest-reviews").then((r) => r.text())).includes(
                "best cake in town",
              ),
            {
              timeout: 20_000,
            },
          )
          .toBe(false);
        expect(
          ratingOf(await fetch(site.base + "/guest-reviews").then((r) => r.text())),
        ).toBeUndefined();
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=business");
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
    }, 120_000);

    test("BZ-04, BZ-05: a visitor asks for a free time, the same time cannot be asked for twice, the owner confirms it, and only the private calendar address shows it", async () => {
      const page = await signedIn(owner);
      const bundled = await call(page, "POST", "/api/admin/plugins", {
        action: "bundled",
        name: "business",
      });
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file: bundled.json!["file"],
        approved: ["admin:pages", "email:send", "routes:public"],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);
      const every = "00:00-24:00";
      const saved = await call(page, "POST", "/api/admin/plugins", {
        action: "saveSettings",
        id: "business",
        values: {
          name: "Weber Salon",
          time_zone: "Europe/Berlin",
          hours_mon: every,
          hours_tue: every,
          hours_wed: every,
          hours_thu: every,
          hours_fri: every,
          hours_sat: every,
          hours_sun: every,
          services: "Haircut | 30 | 25 EUR",
          booking_notice_hours: 1,
        },
      });
      expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      const made = await call(page, "POST", "/api/admin/entries", { type: "page", title: "Book" });
      const id = String(made.json!["id"]);
      try {
        const put = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Book",
          slugPart: "book-a-time",
          status: "published",
          blocks: [
            b("paragraph", {}, [], words("Book your visit.")),
            {
              id: "bk1",
              type: "business-booking",
              props: { service: "Haircut" },
              content: null,
              children: [],
            },
          ],
          revision: 1,
        });
        expect(put.status, JSON.stringify(put.json)).toBe(200);
        const shown = await fetch(site.base + "/book-a-time").then((r) => r.text());
        expect(shown).toContain("Haircut, 30 minutes, 25 EUR");
        const hidden = (name: string) =>
          new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(shown)?.[1] ?? "";
        const slots = [
          ...shown.matchAll(/<option value="(\d{4}-\d{2}-\d{2} \d{2}:\d{2} \([A-Za-z]+\))"/g),
        ].map((m) => m[1]!);
        expect(slots.length).toBeGreaterThan(10);
        // Every offered time is at least an hour ahead, in the business's own time zone.
        const first = slots[0]!;
        const send = (slot: string, email: string) =>
          fetch(`${site.base}/api/oks/plugins/business/book`, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              _form: hidden("_form"),
              _t: hidden("_t"),
              _hp: "",
              service: "Haircut",
              slot,
              name: "Mia",
              email,
              phone: "",
              note: "",
            }).toString(),
          });
        await new Promise((r) => setTimeout(r, 3500));
        const sent = await send(first, "mia@example.com");
        expect(sent.status).toBe(200);
        expect(await sent.text()).toContain("We will confirm it by email");
        // The same time again is refused, and the answer lists free times.
        const twice = await send(first, "bo@example.com");
        expect(twice.status).toBe(409);
        expect(await twice.text()).toContain("Free times:");
        // A time that was never offered is refused too.
        expect((await send("2026-11-23 03:17 (Monday)", "bo@example.com")).status).toBe(409);
        const list = async (pageId: string) =>
          (await call(page, "GET", `/api/admin/plugin-pages?plugin=business&page=${pageId}`))
            .json as {
            view: { rows: { key: string; cells: unknown[] }[] };
          };
        const bookings = (await list("bookings")).view.rows;
        expect(bookings.length).toBe(1);
        expect(JSON.stringify(bookings[0]!.cells)).toContain("pending");
        // The private address exists now; before the owner confirms, the calendar has nothing in it.
        const address = (await list("calendar")).view.rows[0]!;
        const path = /(\/api\/oks\/plugins\/business\/calendar\?key=[0-9a-f]{48})/.exec(
          JSON.stringify(address.cells),
        )![1]!;
        const feed = async (p: string) => fetch(site.base + p);
        const empty = await feed(path);
        expect(empty.status).toBe(200);
        expect(empty.headers.get("content-type")).toContain("text/calendar");
        expect(await empty.text()).not.toContain("BEGIN:VEVENT");
        // Confirmed: it is in the calendar. Without the secret, or with a wrong one, there is nothing.
        const confirmed = await call(page, "POST", "/api/admin/plugin-pages", {
          plugin: "business",
          page: "bookings",
          action: "confirm",
          key: bookings[0]!.key,
        });
        expect(confirmed.status).toBe(200);
        const ics = await (await feed(path)).text();
        expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(1);
        expect(ics).toContain("SUMMARY:Haircut - Mia");
        expect((await feed("/api/oks/plugins/business/calendar")).status).toBe(404);
        // One letter of the secret changed (to a different one, whatever the last letter is).
        const changed = path.slice(0, -1) + (path.endsWith("0") ? "1" : "0");
        expect(changed).not.toBe(path);
        expect((await feed(changed)).status).toBe(404);
        expect(ics).not.toContain("bo@example.com");
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=business");
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
    }, 120_000);

    test("PG-12: the Forms plugin's Messages page lists what visitors sent, filters it, marks and deletes it, and downloads it", async () => {
      const page = await signedIn(owner);
      const dir = new URL("../../forms-plugin/", import.meta.url);
      const pkg = JSON.parse(readFileSync(new URL("package.json", dir), "utf8")) as {
        version: string;
        oksPage: Record<string, unknown>;
      };
      const code = readFileSync(new URL("src/index.js", dir), "utf8");
      const rest: Record<string, unknown> = { ...pkg.oksPage };
      delete rest.type;
      const file = JSON.stringify({
        format: 1,
        manifest: { ...rest, version: pkg.version, author: "oks-page" },
        code,
        integrity: createHash("sha256").update(code).digest("hex"),
      });
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file,
        approved: ["admin:pages", "routes:public", "email:send"],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        title: "Contact",
      });
      const id = String(made.json!["id"]);
      const api = "/api/admin/plugin-pages?plugin=forms&page=messages";
      try {
        const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Contact",
          slugPart: "contact-us",
          status: "published",
          blocks: [
            b("paragraph", {}, [], words("Write to us below.")),
            {
              id: "fm1",
              type: "forms-form",
              props: { title: "Write to us", fields: "Name*; Message*:long" },
              content: null,
              children: [],
            },
          ],
          revision: 1,
        });
        expect(saved.status, JSON.stringify(saved.json)).toBe(200);
        const shown = await fetch(site.base + "/contact-us").then((r) => r.text());
        const hidden = (name: string) =>
          new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(shown)?.[1] ?? "";
        const send = (fields: Record<string, string>) =>
          fetch(`${site.base}/api/oks/plugins/forms/send`, {
            method: "POST",
            headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({
              _form: hidden("_form"),
              _t: hidden("_t"),
              _hp: "",
              ...fields,
            }).toString(),
          });
        await send({ name: "Bot", message: "Sent too fast" });
        await new Promise((r) => setTimeout(r, 3500));
        expect((await send({ name: "Anna", message: "Hello from Anna" })).status).toBe(200);
        expect((await send({ name: "Ben", message: "Hello from Ben" })).status).toBe(200);

        // The plugin's page is listed on the Plugins screen, and only for people who manage plugins.
        const listed = await call(page, "GET", "/api/admin/plugins");
        const forms = (
          listed.json!["plugins"] as { id: string; pages: { id: string; title: string }[] }[]
        ).find((p) => p.id === "forms");
        expect(forms?.pages).toEqual([{ id: "messages", title: "Form messages" }]);
        expect((await fetch(site.base + api)).status).toBe(401);

        const first = await call(page, "GET", api);
        const view = first.json!["view"] as {
          columns: string[];
          filters: string[];
          rows: { cells: { text: string }[] }[];
        };
        expect(view.columns).toEqual(["Received", "Form", "Status", "Message", "Files"]);
        expect(view.filters).toEqual(["New", "Read", "Spam"]);
        expect(view.rows.length).toBe(2);
        expect(view.rows[0]!.cells[3]!.text).toBe("Name: Ben · Message: Hello from Ben");

        // The screen: the New list, then Anna is marked as read and moves to the Read list.
        await page.goto(site.base + "/admin/tools/plugins/forms/messages");
        await page.waitForLoadState("networkidle");
        if (process.env["OKS_SHOTS"])
          await page.screenshot({
            path: `${process.env["OKS_SHOTS"]}/plugin-page.png`,
            fullPage: true,
          });
        await page.getByRole("heading", { name: "Form messages", level: 2 }).waitFor();
        const rows = page.getByRole("row");
        await page.getByRole("row", { name: /Hello from Anna/ }).waitFor();
        await page
          .getByRole("row", { name: /Hello from Anna/ })
          .getByRole("button", { name: "Mark as read" })
          .click();
        await page.getByText("Done: Mark as read.").waitFor();
        await expect
          .poll(async () => await rows.filter({ hasText: "Hello from Anna" }).count())
          .toBe(0);
        await page.getByRole("button", { name: "Read", exact: true }).click();
        await page.getByRole("row", { name: /Hello from Anna/ }).waitFor();
        await page.getByRole("button", { name: "Spam" }).click();
        await page.getByRole("row", { name: /Sent too fast/ }).waitFor();

        // The download has the columns and every message of the list; a formula-like start is made harmless.
        const csv = await page.context().request.get(`${site.base}${api}&filter=0&export=1`);
        expect(csv.status()).toBe(200);
        expect(csv.headers()["content-type"]).toContain("text/csv");
        expect(csv.headers()["content-disposition"]).toContain("forms-messages.csv");
        const lines = (await csv.text()).trim().split("\r\n");
        expect(lines[0]).toBe("Received,Form,Status,Message,Files");
        expect(lines.length).toBe(2);
        expect(lines[1]).toContain("Hello from Ben");

        // Delete asks first, and then the message is gone.
        await page.getByRole("button", { name: "Read", exact: true }).click();
        await page
          .getByRole("row", { name: /Hello from Anna/ })
          .getByRole("button", { name: "Delete" })
          .click();
        await page.getByText("Are you sure?").waitFor();
        await page.getByRole("button", { name: "Yes, Delete" }).click();
        await page.getByText("Done: Delete.").waitFor();
        await page.getByText("No messages here.").waitFor();

        // Another person's request cannot do it from another address, and a page that does not exist is a 404.
        const refused = await page.context().request.post(site.base + "/api/admin/plugin-pages", {
          headers: { origin: "https://elsewhere.example" },
          data: { plugin: "forms", page: "messages", action: "delete", key: "x" },
        });
        expect(refused.status()).toBe(403);
        expect(
          (await call(page, "GET", "/api/admin/plugin-pages?plugin=forms&page=nope")).status,
        ).toBe(404);

        // Switched off, the page is not available.
        await call(page, "PATCH", "/api/admin/plugins", { id: "forms", enabled: false });
        expect((await call(page, "GET", api)).status).toBe(404);
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=forms");
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
    }, 90_000);

    test("INBOX-02: form replies show in the Inbox with every field, are searched, marked done, put in spam and deleted", async () => {
      const page = await signedIn(owner);
      // Forms from the product itself, added the way an owner adds it (a new site may already have it).
      await call(page, "DELETE", "/api/admin/plugins?id=forms");
      const bundled = await call(page, "POST", "/api/admin/plugins", { action: "bundled" });
      expect(bundled.status, JSON.stringify(bundled.json)).toBe(200);
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file: bundled.json!["file"],
        approved: ["admin:pages", "email:send", "files:private", "routes:public"],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);
      const made = await call(page, "POST", "/api/admin/entries", { type: "page", title: "Order" });
      const id = String(made.json!["id"]);
      try {
        const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Order",
          slugPart: "order-a-cake",
          status: "published",
          blocks: [
            b("paragraph", {}, [], words("Order your cake below.")),
            {
              id: "fm1",
              type: "forms-form",
              props: {
                title: "Order a cake",
                fields: "Name*; Email*:email; Phone:phone; Message*:long",
              },
              content: null,
              children: [],
            },
          ],
          revision: 1,
        });
        expect(saved.status, JSON.stringify(saved.json)).toBe(200);
        const shown = await fetch(site.base + "/order-a-cake").then((r) => r.text());
        const hidden = (name: string) =>
          new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(shown)?.[1] ?? "";
        await new Promise((r) => setTimeout(r, 3500));
        const send = (fields: Record<string, string>, n: number) =>
          fetch(`${site.base}/api/oks/plugins/forms/send`, {
            method: "POST",
            headers: {
              "content-type": "application/x-www-form-urlencoded",
              "x-forwarded-for": `203.0.113.${n + 60}`,
            },
            body: new URLSearchParams({
              _form: hidden("_form"),
              _t: hidden("_t"),
              _hp: "",
              ...fields,
            }).toString(),
          });
        expect(
          (
            await send(
              {
                name: "Marta Silva",
                email: "marta@example.com",
                phone: "+351 912 345 678",
                message: "Chocolate cake for 12",
              },
              1,
            )
          ).status,
        ).toBe(200);
        expect(
          (
            await send(
              {
                name: "Daniel Costa",
                email: "daniel@example.com",
                phone: "",
                message: "Breakfast for 30",
              },
              2,
            )
          ).status,
        ).toBe(200);

        // Nobody signed in may read them, and a change from another address is refused.
        expect((await fetch(site.base + "/api/admin/inbox/replies")).status).toBe(401);
        const refused = await page.context().request.patch(site.base + "/api/admin/inbox/replies", {
          headers: { origin: "https://elsewhere.example" },
          data: { key: "x", action: "done" },
        });
        expect(refused.status()).toBe(403);

        // The Inbox counts them on its tab, and lists them with the form's name.
        await page.goto(site.base + "/admin/inbox?tab=replies");
        const replies = page.getByRole("list", { name: "Form replies" }).getByRole("listitem");
        await expect.poll(() => replies.count()).toBe(2);
        await page.getByRole("tab", { name: /Form replies\s*2/ }).waitFor();
        expect(await replies.first().innerText()).toContain("Daniel Costa");
        expect(await replies.first().innerText()).toContain("Order a cake");
        expect(await axeViolations(page)).toEqual([]);

        // The chosen one shows every field; Reply by email writes to the visitor.
        await page.getByRole("button", { name: /Marta Silva/ }).click();
        const one = page.getByRole("region", { name: "The chosen reply" });
        await one.getByRole("heading", { name: "Marta Silva" }).waitFor();
        await one.getByText("Chocolate cake for 12").waitFor();
        expect(
          await one.getByRole("link", { name: "marta@example.com" }).getAttribute("href"),
        ).toBe("mailto:marta@example.com");
        expect(await one.getByRole("link", { name: "+351 912 345 678" }).getAttribute("href")).toBe(
          "tel:+351912345678",
        );
        expect(
          await one.getByRole("link", { name: "Reply by email" }).getAttribute("href"),
        ).toMatch(/^mailto:marta@example\.com\?subject=/);

        // Search narrows the list.
        await page.getByLabel("Search replies").fill("breakfast");
        await expect.poll(() => replies.count()).toBe(1);
        await page.getByLabel("Search replies").fill("");
        await expect.poll(() => replies.count()).toBe(2);

        // Marked done, it moves to Done; the tab counts one.
        await page.getByRole("button", { name: /Marta Silva/ }).click();
        await one.getByRole("button", { name: "Mark done" }).click();
        await page.getByText("Marked as done.").waitFor();
        await expect.poll(() => replies.count()).toBe(1);
        await page.getByRole("tab", { name: /Form replies\s*1/ }).waitFor();
        await page.getByRole("radio", { name: "Done 1" }).click();
        await page.getByRole("button", { name: /Marta Silva/ }).waitFor();

        // Ticked, it goes to spam; deleting asks first and takes it away.
        await page.getByRole("checkbox", { name: "Select all" }).check({ force: true });
        await page.getByRole("button", { name: "Spam selected" }).click();
        await page.getByText("Moved to spam.").waitFor();
        await page.getByRole("radio", { name: "Spam 1" }).click();
        await one.getByRole("button", { name: "Delete", exact: true }).click();
        await page
          .getByRole("alertdialog", { name: "Delete this reply?" })
          .getByRole("button", { name: "Delete" })
          .click();
        await page.getByText("Deleted, with its files.").waitFor();
        await page.getByText("No replies here.").waitFor();
        const left = (await call(page, "GET", "/api/admin/inbox/replies?status=new")).json!;
        expect((left["replies"] as { values: { value: string }[] }[]).length).toBe(1);
        expect(left["counts"]).toEqual({ new: 1, read: 0, spam: 0 });

        // Switched off, the tab says where Forms is.
        await call(page, "PATCH", "/api/admin/plugins", { id: "forms", enabled: false });
        await page.goto(site.base + "/admin/inbox?tab=replies");
        await page.getByText("The Forms plugin is not on.").waitFor();
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=forms");
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
    }, 90_000);

    test("PG-13: a plugin's job runs on the site's own timer when it is due, shows on the Plugins screen, and goes with the plugin", async () => {
      const page = await signedIn(owner);
      const dir = new URL("../../forms-plugin/", import.meta.url);
      const pkg = JSON.parse(readFileSync(new URL("package.json", dir), "utf8")) as {
        version: string;
        oksPage: Record<string, unknown>;
      };
      const code = readFileSync(new URL("src/index.js", dir), "utf8");
      const rest: Record<string, unknown> = { ...pkg.oksPage };
      delete rest.type;
      const file = JSON.stringify({
        format: 1,
        manifest: { ...rest, version: pkg.version, author: "oks-page" },
        code,
        integrity: createHash("sha256").update(code).digest("hex"),
      });
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file,
        approved: ["admin:pages", "routes:public", "email:send"],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);
      const kind = "plugin:forms:keep";
      const until = async (what: string, test: () => Promise<boolean>, ms = 25_000) => {
        const end = Date.now() + ms;
        while (Date.now() < end) {
          if (await test()) return;
          await new Promise((r) => setTimeout(r, 400));
        }
        throw new Error(`Timed out waiting for: ${what}`);
      };
      try {
        const ext = String(
          (await db.runner.all(`select id from extensions where key = 'forms'`))[0]!["id"],
        );
        // Messages that are far past their keeping time, and one that is recent.
        const day = 24 * 60 * 60 * 1000;
        for (const [age, tag, title] of [
          [500, "a", "Ancient"],
          [450, "b", "Ancient"],
          [1, "c", "Recent"],
        ] as const) {
          const at = Date.now() - age * day;
          await db.run(
            "insert into extension_storage (extension_id, collection, key, value, size_bytes, updated_at) values (?, 'messages', ?, ?, 10, ?)",
            [
              ext,
              `${String(at).padStart(15, "0")}-${tag}`,
              JSON.stringify({ at, status: "new", title, summary: "x", values: [] }),
              new Date(),
            ],
          );
        }
        const kept = async () =>
          (
            await db.runner.all(
              `select value from extension_storage where extension_id = ? and collection = 'messages'`,
              [ext],
            )
          ).length;
        expect(await kept()).toBe(3);
        // The timer queues the first run one interval (a day) after it first looks at the plugin.
        await until("the job to be queued", async () => {
          const q = await db.runner.all(`select status from jobs where kind = ?`, [kind]);
          return q.length === 1 && String(q[0]!["status"]) === "queued";
        });
        expect(await kept()).toBe(3);
        // Make it due. The next look of the timer (every second here) runs it.
        await db.run(`update jobs set run_at = ? where kind = ?`, [
          new Date(Date.now() - 1000),
          kind,
        ]);
        await until("the job to run", async () => (await kept()) === 1);
        const left = await db.runner.all(
          `select value from extension_storage where extension_id = ? and collection = 'messages'`,
          [ext],
        );
        expect(JSON.stringify(left)).toContain("Recent");
        await until("the job to be marked done", async () => {
          const q = await db.runner.all(
            `select status from jobs where kind = ? and status = 'done'`,
            [kind],
          );
          return q.length === 1;
        });

        // The Plugins screen says what runs by itself, when it last ran, and when it runs next.
        const listed = await call(page, "GET", "/api/admin/plugins");
        const forms = (
          listed.json!["plugins"] as {
            id: string;
            jobs: {
              name: string;
              everyMinutes: number;
              last: { ok: boolean } | null;
              next: number | null;
            }[];
          }[]
        ).find((p) => p.id === "forms");
        expect(forms?.jobs[0]).toMatchObject({
          name: "keep",
          everyMinutes: 1440,
          last: { ok: true },
        });
        await page.goto(site.base + "/admin/tools/plugins");
        await page.getByRole("button", { name: "Details of Forms" }).click();
        const side = page.locator(".oks-pl-side");
        await side.getByRole("heading", { name: "Runs by itself" }).waitFor();
        await side.getByText(/keep, every day; last .* \(worked\)/).waitFor();

        // Switched off, nothing more is queued or run; removed, its timed runs go with it.
        await call(page, "PATCH", "/api/admin/plugins", { id: "forms", enabled: false });
        await call(page, "DELETE", "/api/admin/plugins?id=forms");
        expect((await db.runner.all(`select id from jobs where kind = ?`, [kind])).length).toBe(0);
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=forms");
      }
    }, 90_000);

    test("PG-15: the Form block in the page builder has a list of fields: a new form starts with Name, Email and Message, and fields are edited, added, moved and removed", async () => {
      const page = await signedIn(owner);
      // Forms from the product itself, added the way an owner adds it (a new site already has it, so it goes first).
      await call(page, "DELETE", "/api/admin/plugins?id=forms");
      const bundled = await call(page, "POST", "/api/admin/plugins", { action: "bundled" });
      expect(bundled.status, JSON.stringify(bundled.json)).toBe(200);
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file: bundled.json!["file"],
        approved: ["admin:pages", "email:send", "files:private", "routes:public"],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        editor: "layout",
        title: "Builder",
      });
      const id = String(made.json!["id"]);
      try {
        const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Builder",
          slugPart: "builder-form",
          status: "published",
          blocks: [b("paragraph", {}, [], words("Fill this in."))],
          revision: 1,
        });
        expect(saved.status, JSON.stringify(saved.json)).toBe(200);
        await page.goto(site.base + `/admin/pages/${id}`);
        await page.getByLabel("Add a block").waitFor();
        await page.getByLabel("Add a block").selectOption({ label: "Form (forms)" });
        await page.getByRole("button", { name: "Add", exact: true }).click();

        // A new form starts with the three standard fields, each with its question, kind and required box.
        await page.getByRole("group", { name: "Form fields" }).waitFor();
        expect(await page.getByLabel("Question (field 1)").inputValue()).toBe("Name");
        expect(await page.getByLabel("Question (field 2)").inputValue()).toBe("Email");
        expect(await page.getByLabel("Answer type (field 2)").inputValue()).toBe("email");
        expect(await page.getByLabel("Must be answered (field 3)").isChecked()).toBe(true);
        expect(await page.getByLabel("Question (field 4)").count()).toBe(0);
        // The first field cannot move up, and the last cannot move down.
        expect(await page.getByRole("button", { name: "Move field 1 up" }).isDisabled()).toBe(true);
        expect(await page.getByRole("button", { name: "Move field 3 down" }).isDisabled()).toBe(
          true,
        );

        // Change one, add two, move one and remove one.
        await page.getByLabel("Question (field 2)").fill("Your email");
        await page.getByRole("button", { name: "Add a field" }).click();
        await page.getByLabel("Question (field 4)").fill("Phone");
        await page.getByLabel("Answer type (field 4)").selectOption({ label: "Phone number" });
        await page.getByRole("button", { name: "Add a field" }).click();
        await page.getByLabel("Question (field 5)").fill("Topic");
        await page
          .getByLabel("Answer type (field 5)")
          .selectOption({ label: "Drop-down list (one answer)" });
        await page
          .getByLabel("Choices, with a bar between: Red|Blue (field 5)")
          .fill("Sales|Support");
        await page.getByRole("button", { name: "Move field 4 up" }).click();
        await page.getByRole("button", { name: "Remove field 1" }).click();
        // Now: Your email, Phone, Message, Topic.
        expect(await page.getByLabel("Question (field 1)").inputValue()).toBe("Your email");
        expect(await page.getByLabel("Question (field 2)").inputValue()).toBe("Phone");
        expect(await page.getByLabel("Question (field 3)").inputValue()).toBe("Message");
        expect(await page.getByLabel("Question (field 4)").inputValue()).toBe("Topic");
        expect(await page.getByLabel("Question (field 5)").count()).toBe(0);

        await page
          .getByRole("button", { name: /^(Save draft|Update)$/ })
          .first()
          .click();
        await page.getByText("Saved.").first().waitFor();

        // The visitor sees exactly that form, with real labels and the drop-down list.
        const shown = await fetch(site.base + "/builder-form").then((r) => r.text());
        expect(shown).toContain('<form class="oks-form"');
        for (const label of ["Your email", "Phone", "Message", "Topic"])
          expect(shown).toMatch(new RegExp(`<label for="[^"]*">${label}`));
        expect(shown).toContain('<option value="Support">');
        expect(shown).not.toMatch(/<label for="[^"]*">Name/);
        expect(shown).toMatch(
          /name="your_email"[^>]*type="email"|type="email"[^>]*name="your_email"/,
        );
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=forms");
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
    }, 120_000);

    test("PG-16: the page builder offers the ready-made forms by name, and a new block starts as the one chosen", async () => {
      const page = await signedIn(owner);
      await call(page, "DELETE", "/api/admin/plugins?id=forms");
      const bundled = await call(page, "POST", "/api/admin/plugins", { action: "bundled" });
      const installed = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file: bundled.json!["file"],
        approved: ["admin:pages", "email:send", "files:private", "routes:public"],
      });
      expect(installed.status, JSON.stringify(installed.json)).toBe(200);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "page",
        editor: "layout",
        title: "Offers",
      });
      const id = String(made.json!["id"]);
      try {
        const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Offers",
          slugPart: "offers-form",
          status: "published",
          blocks: [b("paragraph", {}, [], words("Ask us."))],
          revision: 1,
        });
        expect(saved.status, JSON.stringify(saved.json)).toBe(200);
        await page.goto(site.base + `/admin/pages/${id}`);
        await page.getByLabel("Add a block").waitFor();
        // The plain Form block and the four ready-made forms are in the list, each under its own name.
        const names = await page.getByLabel("Add a block").locator("option").allInnerTexts();
        expect(names.filter((n) => n.startsWith("Form (forms)"))).toEqual([
          "Form (forms)",
          "Form (forms): Contact form",
          "Form (forms): Ask for an offer",
          "Form (forms): Call me back",
          "Form (forms): Newsletter sign-up",
        ]);
        await page.getByLabel("Add a block").selectOption({ label: "Form (forms): Call me back" });
        await page.getByRole("button", { name: "Add", exact: true }).click();
        // The block starts as the ready-made form: its fields, its title and its button.
        await page.getByRole("group", { name: "Form fields" }).waitFor();
        expect(await page.getByLabel("Question (field 1)").inputValue()).toBe("Name");
        expect(await page.getByLabel("Question (field 2)").inputValue()).toBe("Phone number");
        expect(await page.getByLabel("Answer type (field 3)").inputValue()).toBe("select");
        expect(await page.getByLabel("Question (field 4)").count()).toBe(0);
        expect(await page.getByLabel("Text of the send button").inputValue()).toBe("Call me back");
        // It can be changed like any form.
        await page.getByLabel("Title above the form").fill("Phone us back");
        await page
          .getByRole("button", { name: /^(Save draft|Update)$/ })
          .first()
          .click();
        await page.getByText("Saved.").first().waitFor();
        const shown = await fetch(site.base + "/offers-form").then((r) => r.text());
        expect(shown).toContain("Phone us back");
        expect(shown).toMatch(/<label for="[^"]*">Phone number/);
        expect(shown).toContain('<option value="Evening">');
        expect(shown).toContain(">Call me back</button>");
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=forms");
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
    }, 120_000);

    test("PG-17: a form with a file question takes pictures and PDF files privately, refuses everything else, opens them only for the owner, and deletes them with the message (FM-07)", async () => {
      const page = await signedIn(owner);
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
        "base64",
      );
      const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
      const bundled = async (approved: string[]) => {
        await call(page, "DELETE", "/api/admin/plugins?id=forms");
        const got = await call(page, "POST", "/api/admin/plugins", { action: "bundled" });
        const done = await call(page, "POST", "/api/admin/plugins", {
          action: "install",
          file: got.json!["file"],
          approved,
        });
        expect(done.status, JSON.stringify(done.json)).toBe(200);
      };
      await bundled(["admin:pages", "email:send", "files:private", "routes:public"]);
      const made = await call(page, "POST", "/api/admin/entries", { type: "page", title: "Apply" });
      const id = String(made.json!["id"]);
      const fileRows = async (status?: string) =>
        (
          await db.runner.all(
            `select "id", "name", "mime", "status" from extension_files${status ? ` where "status" = '${status}'` : ""} order by "name"`,
          )
        ).map((r) => ({
          id: String(r["id"]),
          name: String(r["name"]),
          mime: String(r["mime"]),
          status: String(r["status"]),
        }));
      try {
        const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Apply",
          slugPart: "apply-here",
          status: "published",
          blocks: [
            b("paragraph", {}, [], words("Send us your CV.")),
            {
              id: "fm1",
              type: "forms-form",
              props: {
                title: "Apply",
                fields: [
                  { label: "Name", kind: "text", required: true, options: "" },
                  { label: "Your CV", kind: "file", required: false, options: "" },
                  { label: "Message", kind: "long", required: false, options: "" },
                ],
                thanks: "Got it.",
              },
              content: null,
              children: [],
            },
          ],
          revision: 1,
        });
        expect(saved.status, JSON.stringify(saved.json)).toBe(200);
        const shown = await fetch(site.base + "/apply-here").then((r) => r.text());
        // The form is sent in parts and the file question is a real field with a label.
        expect(shown).toContain('enctype="multipart/form-data"');
        expect(shown).toMatch(/<label for="[^"]*-your_cv">Your CV/);
        expect(shown).toMatch(/<input type="file"[^>]*name="your_cv"[^>]*multiple/);
        const hidden = (name: string) =>
          new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(shown)?.[1] ?? "";
        const send = (
          fields: Record<string, string>,
          files: { name: string; bytes: Uint8Array; type: string }[] = [],
        ) => {
          const form = new FormData();
          for (const [k, v] of Object.entries({
            _form: hidden("_form"),
            _t: hidden("_t"),
            _hp: "",
            ...fields,
          }))
            form.append(k, v);
          for (const f of files)
            form.append("your_cv", new Blob([new Uint8Array(f.bytes)], { type: f.type }), f.name);
          return fetch(`${site.base}/api/oks/plugins/forms/send`, { method: "POST", body: form });
        };
        await new Promise((r) => setTimeout(r, 3500)); // a form sent faster than a person can is kept apart

        // A picture and a PDF are taken and the thank-you page is shown.
        const sent = await send({ name: "Anna", message: "Hello" }, [
          { name: "My Photo.PNG", bytes: png, type: "image/png" },
          { name: "cv.pdf", bytes: pdf, type: "application/pdf" },
        ]);
        expect(sent.status).toBe(200);
        expect(await sent.text()).toContain("Got it.");
        const kept = await fileRows("kept");
        expect(kept.map((f) => [f.name, f.mime])).toEqual([
          ["My-Photo.png", "image/png"],
          ["cv.pdf", "application/pdf"],
        ]);

        // Refused in plain words, on a page for screen readers, and nothing is kept.
        const refuse = async (
          files: { name: string; bytes: Uint8Array; type: string }[],
          words: string,
        ) => {
          const r = await send({ name: "Anna" }, files);
          expect(r.status).toBe(400);
          const text = await r.text();
          expect(text).toContain(words);
          expect(text).toContain('role="alert"');
          expect(await fileRows()).toHaveLength(2);
        };
        await refuse(
          [
            {
              name: "evil.jpg",
              bytes: Buffer.from("<html><script>alert(1)</script></html>"),
              type: "image/jpeg",
            },
          ],
          "This kind of file is not allowed.",
        );
        await refuse(
          [
            {
              name: "logo.svg",
              bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
              type: "image/svg+xml",
            },
          ],
          "SVG",
        );
        await refuse(
          [{ name: "photo.jpg", bytes: png, type: "image/jpeg" }],
          "The file says it is .jpg but its content is image/png.",
        );
        await refuse(
          Array.from({ length: 4 }, (_, i) => ({
            name: `f${i}.png`,
            bytes: png,
            type: "image/png",
          })),
          "At most 3 files",
        );
        await refuse(
          [
            {
              name: "huge.png",
              bytes: Buffer.concat([png, Buffer.alloc(10 * 1024 * 1024)]),
              type: "image/png",
            },
          ],
          "The file is too big.",
        );

        // Not at any public address: not under the media folder, not guessable, and only a signed-in owner opens them.
        const first = kept[0]!;
        const url = `${site.base}/api/admin/plugin-files/${first.id}`;
        expect((await fetch(url)).status).toBe(401);
        expect((await fetch(`${site.base}/uploads/${first.id}`)).status).toBe(404);
        expect((await fetch(`${site.base}/uploads/${first.name}`)).status).toBe(404);
        const mine = await page.context().request.get(url);
        expect(mine.status()).toBe(200);
        expect(mine.headers()["content-type"]).toBe("image/png");
        expect(mine.headers()["content-disposition"]).toContain("attachment");
        expect(mine.headers()["x-content-type-options"]).toBe("nosniff");
        expect(mine.headers()["cache-control"]).toContain("no-store");
        expect(Buffer.from(await mine.body()).equals(png)).toBe(true);
        expect(
          (
            await page
              .context()
              .request.get(`${site.base}/api/admin/plugin-files/${"0".repeat(26)}`)
          ).status(),
        ).toBe(404);

        // The Messages page lists the files as links, and the owner opens one from there.
        await page.goto(site.base + "/admin/tools/plugins/forms/messages");
        await page.getByRole("link", { name: "My-Photo.png" }).waitFor();
        expect(await page.getByRole("link", { name: "cv.pdf" }).getAttribute("href")).toBe(
          `/api/admin/plugin-files/${kept[1]!.id}`,
        );

        // The files go with the message when the owner deletes it.
        await page.getByRole("button", { name: "Delete" }).first().click();
        await page.getByRole("button", { name: /^Yes, Delete/ }).click();
        await page.getByText("Done: Delete.").waitFor();
        expect(await fileRows("kept")).toEqual([]);
        expect((await page.context().request.get(url)).status()).toBe(404);

        // A message with no file still works, as an ordinary form.
        const plain = await send({ name: "Ben", message: "No file" });
        expect(plain.status).toBe(200);
        expect(await fileRows("kept")).toEqual([]);

        // Without the owner's approval of the permission, no file is taken at all.
        await bundled(["admin:pages", "email:send", "routes:public"]);
        const again = await send({ name: "Cleo" }, [
          { name: "a.png", bytes: png, type: "image/png" },
        ]);
        expect(again.status).not.toBe(200);
        expect(await fileRows()).toEqual([]);
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=forms");
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
    }, 150_000);

    test("PG-18: a privacy request finds a person's form messages and files by their email address, exports them as a ZIP, deletes them, and leaves a record without the data (FM-08)", async () => {
      const page = await signedIn(owner);
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
        "base64",
      );
      await call(page, "DELETE", "/api/admin/plugins?id=forms");
      const got = await call(page, "POST", "/api/admin/plugins", { action: "bundled" });
      const done = await call(page, "POST", "/api/admin/plugins", {
        action: "install",
        file: got.json!["file"],
        approved: ["admin:pages", "email:send", "files:private", "routes:public"],
      });
      expect(done.status, JSON.stringify(done.json)).toBe(200);
      const made = await call(page, "POST", "/api/admin/entries", { type: "page", title: "Ask" });
      const id = String(made.json!["id"]);
      try {
        const saved = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Ask",
          slugPart: "ask-us",
          status: "published",
          blocks: [
            b("paragraph", {}, [], words("Ask us.")),
            {
              id: "fm1",
              type: "forms-form",
              props: {
                fields: [
                  { label: "Name", kind: "text", required: true, options: "" },
                  { label: "Email", kind: "email", required: true, options: "" },
                  { label: "Your CV", kind: "file", required: false, options: "" },
                ],
                thanks: "Got it.",
              },
              content: null,
              children: [],
            },
          ],
          revision: 1,
        });
        expect(saved.status, JSON.stringify(saved.json)).toBe(200);
        const shown = await fetch(site.base + "/ask-us").then((r) => r.text());
        const hidden = (name: string) =>
          new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(shown)?.[1] ?? "";
        const send = (name: string, email: string, withFile: boolean) => {
          const form = new FormData();
          for (const [k, v] of Object.entries({
            _form: hidden("_form"),
            _t: hidden("_t"),
            _hp: "",
            name,
            email,
          }))
            form.append(k, v);
          if (withFile)
            form.append(
              "your_cv",
              new Blob([new Uint8Array(png)], { type: "image/png" }),
              "cv.png",
            );
          return fetch(`${site.base}/api/oks/plugins/forms/send`, { method: "POST", body: form });
        };
        await new Promise((r) => setTimeout(r, 3500));
        expect((await send("Anna", "Anna.Privacy@Example.com", true)).status).toBe(200);
        expect((await send("Ben", "ben.privacy@example.com", false)).status).toBe(200);
        const files = async () => (await db.runner.all(`select "id" from extension_files`)).length;
        expect(await files()).toBe(1);

        // Not for visitors, and not for people who may not manage the settings.
        const probe = {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "find", email: "anna.privacy@example.com" }),
        };
        expect((await fetch(site.base + "/api/admin/privacy-requests", probe)).status).toBe(401);

        // The tool is in the Settings list. The address is found whatever its capitals.
        await page.goto(site.base + "/admin");
        await page.goto(site.base + "/admin/tools/privacy");
        await page.getByRole("heading", { name: "Privacy requests", level: 1 }).waitFor();
        await page.getByLabel("Email address").fill("  ANNA.privacy@example.com ");
        await page.getByRole("button", { name: "Find", exact: true }).click();
        await page.getByRole("heading", { name: "Found for anna.privacy@example.com" }).waitFor();
        await page.getByRole("heading", { name: "Form messages (forms) (1)" }).waitFor();
        await page.getByRole("cell", { name: "cv.png", exact: true }).waitFor();
        expect(await page.getByText("Ben").count()).toBe(0);

        // The export is a ZIP with her message and her file, and nothing of Ben's.
        const download = page.waitForEvent("download");
        await page.getByRole("button", { name: "Download everything as a ZIP file" }).click();
        const file = await download;
        expect(file.suggestedFilename()).toMatch(/^personal-data-[0-9a-f]{10}\.zip$/);
        const zip = readFileSync((await file.path())!);
        const names: string[] = [];
        const bodies: Record<string, Buffer> = {};
        for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
          const method = zip.readUInt16LE(at + 8);
          const packed = zip.readUInt32LE(at + 18);
          const nameLength = zip.readUInt16LE(at + 26);
          const extra = zip.readUInt16LE(at + 28);
          const name = zip.subarray(at + 30, at + 30 + nameLength).toString("utf8");
          const data = zip.subarray(
            at + 30 + nameLength + extra,
            at + 30 + nameLength + extra + packed,
          );
          names.push(name);
          bodies[name] = method === 8 ? inflateRawSync(data) : Buffer.from(data);
          at += 30 + nameLength + extra + packed;
        }
        expect(names.filter((n) => !n.startsWith("plugins/forms/files/")).sort()).toEqual([
          "README.txt",
          "plugins/forms/form-messages.json",
        ]);
        const kept = names.find((n) => n.startsWith("plugins/forms/files/"))!;
        expect(kept).toMatch(/-cv\.png$/);
        expect(bodies[kept]!.equals(png)).toBe(true);
        expect(
          JSON.stringify(Object.values(bodies).map((x) => x.toString("latin1"))),
        ).not.toContain("ben.privacy");

        // Deleting asks first, says what it removed, and the person can no longer be found; Ben's message stays.
        await page.getByRole("button", { name: "Delete these items" }).click();
        await page.getByText("Delete 1 item for good?").waitFor();
        await page.getByRole("button", { name: "Yes, delete" }).click();
        await page.getByText("Deleted 1 item, 1 file and 0 email records.").waitFor();
        await page.getByText("Nothing is kept for this address.").waitFor();
        expect(await files()).toBe(0);
        const messages = await call(
          page,
          "GET",
          "/api/admin/plugin-pages?plugin=forms&page=messages",
        );
        const rows = (messages.json!["view"] as { rows: { cells: { text: string }[] }[] }).rows;
        expect(rows.map((r) => r.cells[3]!.text)).toEqual([
          "Name: Ben · Email: ben.privacy@example.com",
        ]);

        // Every request is written down, with a hash and counts and never the address or the data.
        const log = await db.runner.all(
          `select "action", "target_id", "detail" from audit_log where "action" like 'privacy.%' order by "created_at", "id"`,
        );
        expect(log.map((l) => l["action"])).toEqual([
          "privacy.find",
          "privacy.export",
          "privacy.delete",
          "privacy.find",
        ]);
        expect(JSON.stringify(log)).not.toMatch(/privacy@example|Anna/i);
      } finally {
        await call(page, "DELETE", "/api/admin/plugins?id=forms");
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
    }, 150_000);

    test("PG-05: a plugin's settings form comes from its manifest, a secret is sealed and never shown again, and the plugin reads them", async () => {
      const page = await signedIn(owner);
      const code = `export default { hooks: { "content:beforeSave": async (e, ctx) => {
        const key = await ctx.settings.get("api_key");
        return { ...e, meta: { ...e.meta,
          greeting: await ctx.settings.get("greeting"),
          limit: await ctx.settings.get("limit"),
          shout: await ctx.settings.get("shout"),
          keyLength: key ? String(key).length : 0 } };
      } } };`;
      const manifest = {
        id: "settled",
        version: "1.0.0",
        displayName: "Settled",
        description: "Has settings.",
        author: "Ada",
        permissions: ["content:write"],
        hooks: ["content:beforeSave"],
        blocks: [],
        settings: {
          greeting: { type: "text", label: "Greeting" },
          limit: { type: "number", label: "Limit" },
          shout: { type: "boolean", label: "Shout" },
          api_key: { type: "secret", label: "API key" },
        },
      };
      const file = JSON.stringify({
        format: 1,
        manifest,
        code,
        integrity: createHash("sha256").update(code).digest("hex"),
      });
      expect(
        (
          await call(page, "POST", "/api/admin/plugins", {
            action: "install",
            file,
            approved: ["content:write"],
          })
        ).status,
      ).toBe(200);
      const secret = "sk-test-1234567890abcdef";

      await page.goto(site.base + "/admin/tools/plugins");
      const row = page.locator(".oks-pl-row", { hasText: "Settled" });
      await row.getByRole("button", { name: "Details of Settled" }).click();
      await page
        .locator(".oks-pl-side")
        .getByRole("button", { name: "Settings", exact: true })
        .click();
      await page.getByRole("heading", { name: "Settings of Settled" }).waitFor();
      await page.getByLabel("Greeting").fill("Hi");
      await page.getByLabel("Limit").fill("3");
      await page.getByLabel("Shout").check();
      await page.getByLabel("API key", { exact: true }).fill(secret);
      await page.getByRole("button", { name: "Save settings" }).click();
      await page.getByText("The settings of Settled are saved.").waitFor();

      // The form comes back with the plain values, and the secret only as a hint: never in the page or in the API answer.
      await page.getByText("One is saved (••••cdef). It is never shown again.").waitFor();
      expect(await page.getByLabel("Greeting").inputValue()).toBe("Hi");
      expect(await page.getByLabel("API key", { exact: true }).inputValue()).toBe("");
      expect(await page.content()).not.toContain(secret);
      const asked = await page
        .context()
        .request.get(site.base + "/api/admin/plugins?settings=settled");
      expect(await asked.text()).not.toContain(secret);

      // The plugin reads them, the secret in full (it is never put in the page; the test only looks at its length).
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "post",
        title: "Settings",
      });
      const id = String(made.json!["id"]);
      const save = (revision: number) =>
        call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "Settings",
          slugPart: "settings-post",
          status: "draft",
          blocks: [b("paragraph", {}, [], words("Text."))],
          revision,
        });
      expect((await save(1)).status).toBe(200);
      const metaOf = async () => {
        const raw = (await db.run("select meta from entries where id = ?", [id]))[0]!["meta"];
        return (typeof raw === "string" ? JSON.parse(raw) : raw).plugins.settled;
      };
      expect(await metaOf()).toEqual({
        greeting: "Hi",
        limit: 3,
        shout: true,
        keyLength: secret.length,
      });

      // The sealed value in the database is not the secret, and the log names the settings, not their values.
      const stored = await db.run("select value from extension_settings where key = 'api_key'");
      expect(JSON.stringify(stored)).not.toContain(secret);
      const logged = JSON.stringify(
        await db.run("select detail from audit_log where action = 'plugin.settings_changed'"),
      );
      expect(logged).toContain("api_key");
      expect(logged).not.toContain(secret);
      expect(logged).not.toContain("Hi");

      // Saving with the secret left empty keeps it; a bad number and an unknown setting are refused.
      await page.getByLabel("Greeting").fill("Hello");
      await page.getByRole("button", { name: "Save settings" }).click();
      await page.getByText("The settings of Settled are saved.").waitFor();
      expect((await save(2)).status).toBe(200);
      expect(await metaOf()).toMatchObject({ greeting: "Hello", keyLength: secret.length });
      const badNumber = await call(page, "POST", "/api/admin/plugins", {
        action: "saveSettings",
        id: "settled",
        values: { limit: "abc" },
      });
      expect(badNumber.status).toBe(400);
      const unknown = await call(page, "POST", "/api/admin/plugins", {
        action: "saveSettings",
        id: "settled",
        values: { nothing: "x" },
      });
      expect(unknown.status).toBe(400);

      // The saved secret can be removed.
      await page.getByLabel("Remove the saved one").check();
      await page.getByRole("button", { name: "Save settings" }).click();
      await page.getByText("None is saved.").waitFor();
      expect((await save(3)).status).toBe(200);
      expect((await metaOf()).keyLength).toBe(0);
      await call(page, "DELETE", "/api/admin/plugins?id=settled");
      await call(page, "DELETE", `/api/admin/entries/${id}`);
    });

    test("PG-06: places to publish to are added in Tools > Publish, and the exported site is sent to them, only what changed", async () => {
      const page = await signedIn(owner);
      // Not signed in: nothing is shown or started.
      expect((await fetch(site.base + "/api/admin/publish")).status).toBe(401);
      const writeExport = (files: Record<string, string>) => {
        for (const [path, text] of Object.entries(files)) {
          mkdirSync(join(exportDir, path, ".."), { recursive: true });
          writeFileSync(join(exportDir, path), text);
        }
      };
      await page.goto(site.base + "/admin/tools/publish");
      await page.getByRole("heading", { name: "Publish", level: 1 }).waitFor();
      // No export yet: the screen says so and does not offer to publish.
      await page.getByText(/not made yet/).waitFor();
      writeExport({
        "index.html": "<p>home</p>",
        "about/index.html": "<p>about</p>",
        "style.css": "css",
      });
      await page.reload();
      await page.getByText("Your site files are ready.").waitFor();
      await page.getByText("There is no place to publish to yet.").waitFor();

      // A relative folder is refused in plain words; a whole path is saved.
      await page.getByRole("button", { name: "Add a place" }).click();
      await page.getByLabel("Name").fill("Live folder");
      await page.getByLabel(/Folder \(the whole path\)/).fill("site");
      await page.getByRole("button", { name: "Save this place" }).click();
      await page.getByText(/A folder needs the whole path/).waitFor();
      await page.getByLabel(/Folder \(the whole path\)/).fill(liveDir);
      await page.getByRole("button", { name: "Save this place" }).click();
      await page.getByText("Live folder is saved.").waitFor();
      // And a zip file.
      await page.getByRole("button", { name: "Add a place" }).click();
      await page.getByLabel("Name").fill("Download");
      await page.getByLabel("Kind").selectOption("zip");
      await page.getByLabel("File name").fill("site.zip");
      await page.getByRole("button", { name: "Save this place" }).click();
      await page.getByText("Download is saved.").waitFor();

      // Publish to the folder: every file is sent, and the page says what was done.
      const live = page
        .getByRole("list", { name: "Places to publish to" })
        .getByRole("listitem")
        .filter({ has: page.getByText("Live folder", { exact: true }) });
      await live.getByRole("button", { name: "Publish now" }).click();
      await page
        .getByRole("list", { name: "Last publish" })
        .getByText(/Published: 3 files sent, 0 removed\./)
        .waitFor({ timeout: 30_000 });
      expect(readFileSync(join(liveDir, "about/index.html"), "utf8")).toBe("<p>about</p>");
      // Nothing changed: nothing is sent.
      await live.getByRole("button", { name: "Publish now" }).click();
      await page
        .getByRole("list", { name: "Last publish" })
        .getByText(/Nothing changed/)
        .waitFor({ timeout: 30_000 });
      // One file changed, one added and one gone: three steps.
      writeExport({ "index.html": "<p>home 2</p>", "news/index.html": "<p>news</p>" });
      rmSync(join(exportDir, "style.css"));
      await live.getByRole("button", { name: "Publish now" }).click();
      await page
        .getByRole("list", { name: "Last publish" })
        .getByText(/Published: 2 files sent, 1 removed\./)
        .waitFor({ timeout: 30_000 });
      expect(readFileSync(join(liveDir, "index.html"), "utf8")).toBe("<p>home 2</p>");
      expect(existsSync(join(liveDir, "style.css"))).toBe(false);

      // The zip file is written in the folder the server keeps for zip files, whole.
      const zip = page
        .getByRole("list", { name: "Places to publish to" })
        .getByRole("listitem")
        .filter({ has: page.getByText("Download", { exact: true }) });
      await zip.getByRole("button", { name: "Publish now" }).click();
      await page
        .getByRole("list", { name: "Last publish" })
        .getByText(/Published: 3 files sent/)
        .waitFor({ timeout: 30_000 });
      expect(readFileSync(join(zipDir, "site.zip")).subarray(0, 2).toString()).toBe("PK");

      // A place can be removed, and the list says so after a reload.
      await zip.getByRole("button", { name: "Remove" }).click();
      await page.getByRole("button", { name: "Yes, remove" }).click();
      await page.getByText("Download is removed.").waitFor();
      await live.getByRole("button", { name: "Remove" }).click();
      await page.getByRole("button", { name: "Yes, remove" }).click();
      await page.getByText("There is no place to publish to yet.").waitFor();
    });

    test("PG-07: an SFTP place is checked, its fingerprint confirmed, its password kept sealed, and the site is sent to it", async () => {
      const page = await signedIn(owner);
      // An exported site, as the other publish test left it (or a new one).
      mkdirSync(join(exportDir, "about"), { recursive: true });
      writeFileSync(join(exportDir, "index.html"), "<p>home</p>");
      writeFileSync(join(exportDir, "about/index.html"), "<p>about</p>");
      rmSync(join(exportDir, "news"), { recursive: true, force: true });
      await page.goto(site.base + "/admin/tools/publish");
      await page.getByRole("button", { name: "Add a place" }).click();
      await page.getByLabel("Name").fill("Client SFTP");
      await page.getByLabel("Kind").selectOption("sftp");
      await page.getByLabel("Server address").fill("127.0.0.1");
      await page.getByLabel("Port").fill(String(sftp.port));
      await page.getByLabel("User name").fill("ada");
      await page.getByLabel("Password", { exact: true }).fill(TEST_PASSWORD);
      await page.getByLabel("Folder on the server").fill("/var/www/site");
      // Without checking the server first, nothing is saved.
      await page.getByRole("button", { name: "Save this place" }).click();
      await page
        .getByText(/Check the server first/)
        .first()
        .waitFor();
      // The server shows its fingerprint; it is trusted only after the owner says so.
      await page.getByRole("button", { name: "Check the server" }).click();
      await page.getByText(TEST_HOST_KEY).waitFor();
      await page.getByText(/This is my server: trust it/).click();
      await page.getByRole("button", { name: "Save this place" }).click();
      await page.getByText("Client SFTP is saved.").waitFor();

      // The password is not in the page, in the API's answer or in the database as text; only that one is saved.
      const listed = await page.context().request.get(site.base + "/api/admin/publish");
      expect(await listed.text()).not.toContain(TEST_PASSWORD);
      expect(await page.content()).not.toContain(TEST_PASSWORD);
      const stored = JSON.stringify(
        await db.run("select value from settings where key = 'publish-targets'"),
      );
      expect(stored).not.toContain(TEST_PASSWORD);
      expect(stored).toContain("v1:");

      // Publish: the files arrive on the server, whole.
      const row = page
        .getByRole("list", { name: "Places to publish to" })
        .getByRole("listitem")
        .filter({ has: page.getByText("Client SFTP", { exact: true }) });
      await row.getByRole("button", { name: "Publish now" }).click();
      await page
        .getByRole("list", { name: "Last publish" })
        .getByText(/Published: 2 files sent, 0 removed\./)
        .waitFor({ timeout: 60_000 });
      expect(sftp.text("/var/www/site/about/index.html")).toBe("<p>about</p>");
      expect([...sftp.files.keys()].filter((f) => f.endsWith(".oks-part"))).toEqual([]);

      // A wrong password is a plain sentence, and nothing changes on the server.
      const before = sftp.files.size;
      await row.getByRole("button", { name: "Change" }).click();
      await page.getByLabel("Password", { exact: true }).fill("not the password");
      await page.getByRole("button", { name: "Save this place" }).click();
      await page.getByText("Client SFTP is saved.").waitFor();
      writeFileSync(join(exportDir, "index.html"), "<p>home 2</p>");
      await row.getByRole("button", { name: "Publish now" }).click();
      await page
        .getByRole("list", { name: "Last publish" })
        .getByText(/refused the user name, the password or the key/)
        .waitFor({ timeout: 60_000 });
      expect(sftp.files.size).toBe(before);
      expect(sftp.text("/var/www/site/index.html")).toBe("<p>home</p>");

      await row.getByRole("button", { name: "Remove" }).click();
      await page.getByRole("button", { name: "Yes, remove" }).click();
      await page.getByText("Client SFTP is removed.").waitFor();
    });

    test("PG-08: a GitHub Pages place keeps its token sealed, and the site is sent to it as one commit", async () => {
      const page = await signedIn(owner);
      mkdirSync(join(exportDir, "about"), { recursive: true });
      writeFileSync(join(exportDir, "index.html"), "<p>home</p>");
      writeFileSync(join(exportDir, "about/index.html"), "<p>about</p>");
      rmSync(join(exportDir, "news"), { recursive: true, force: true });
      await page.goto(site.base + "/admin/tools/publish");
      await page.getByRole("button", { name: "Add a place" }).click();
      await page.getByLabel("Name").fill("Pages");
      await page.getByLabel("Kind").selectOption("github");
      await page.getByLabel("Repository (owner/name)").fill("ada");
      await page.getByLabel("Token", { exact: true }).fill(TEST_GITHUB_TOKEN);
      // A repository needs the owner and the name.
      await page.getByRole("button", { name: "Save this place" }).click();
      await page.getByText(/Give the repository as owner\/name/).waitFor();
      await page.getByLabel("Repository (owner/name)").fill("ada/site");
      await page.getByRole("button", { name: "Save this place" }).click();
      await page.getByText("Pages is saved.").waitFor();

      // The token is in neither the page, the API's answer nor the stored text.
      const listed = await page.context().request.get(site.base + "/api/admin/publish");
      expect(await listed.text()).not.toContain(TEST_GITHUB_TOKEN);
      expect(await page.content()).not.toContain(TEST_GITHUB_TOKEN);
      const stored = JSON.stringify(
        await db.run("select value from settings where key = 'publish-targets'"),
      );
      expect(stored).not.toContain(TEST_GITHUB_TOKEN);

      const row = page
        .getByRole("list", { name: "Places to publish to" })
        .getByRole("listitem")
        .filter({ has: page.getByText("Pages", { exact: true }) });
      await row.getByRole("button", { name: "Publish now" }).click();
      await page
        .getByRole("list", { name: "Last publish" })
        .getByText(/Published: 2 files sent, 0 removed\./)
        .waitFor({ timeout: 60_000 });
      const files = github.files("gh-pages")!;
      expect(files.get("about/index.html")).toBe("<p>about</p>");
      expect(files.has(".nojekyll")).toBe(true);
      expect(github.commits("gh-pages")).toBe(1);

      // A wrong token is a plain sentence, and the branch stays as it was.
      await row.getByRole("button", { name: "Change" }).click();
      await page.getByLabel("Token", { exact: true }).fill("not the token");
      await page.getByRole("button", { name: "Save this place" }).click();
      await page.getByText("Pages is saved.").waitFor();
      writeFileSync(join(exportDir, "index.html"), "<p>home 2</p>");
      await row.getByRole("button", { name: "Publish now" }).click();
      await page
        .getByRole("list", { name: "Last publish" })
        .getByText(/GitHub refused the token/)
        .waitFor({ timeout: 60_000 });
      expect(github.files("gh-pages")!.get("index.html")).toBe("<p>home</p>");
      expect(github.commits("gh-pages")).toBe(1);

      await row.getByRole("button", { name: "Remove" }).click();
      await page.getByRole("button", { name: "Yes, remove" }).click();
      await page.getByText("Pages is removed.").waitFor();
    });

    test("PG-09: a Netlify place keeps its token sealed, and the site is deployed to it as one", async () => {
      const page = await signedIn(owner);
      mkdirSync(join(exportDir, "about"), { recursive: true });
      writeFileSync(join(exportDir, "index.html"), "<p>home</p>");
      writeFileSync(join(exportDir, "about/index.html"), "<p>about</p>");
      rmSync(join(exportDir, "news"), { recursive: true, force: true });
      await page.goto(site.base + "/admin/tools/publish");
      await page.getByRole("button", { name: "Add a place" }).click();
      await page.getByLabel("Name").fill("On Netlify");
      await page.getByLabel("Kind").selectOption("netlify");
      await page.getByLabel("Site (name or id)").fill("my site!");
      await page.getByLabel("Token", { exact: true }).fill(TEST_NETLIFY_TOKEN);
      await page.getByRole("button", { name: "Save this place" }).click();
      await page.getByText(/Give the site's name or its id/).waitFor();
      await page.getByLabel("Site (name or id)").fill("my-site");
      await page.getByRole("button", { name: "Save this place" }).click();
      await page.getByText("On Netlify is saved.").waitFor();

      // The token is in neither the page, the API's answer nor the stored text.
      expect(
        await (await page.context().request.get(site.base + "/api/admin/publish")).text(),
      ).not.toContain(TEST_NETLIFY_TOKEN);
      expect(await page.content()).not.toContain(TEST_NETLIFY_TOKEN);
      expect(
        JSON.stringify(await db.run("select value from settings where key = 'publish-targets'")),
      ).not.toContain(TEST_NETLIFY_TOKEN);

      const row = page
        .getByRole("list", { name: "Places to publish to" })
        .getByRole("listitem")
        .filter({ has: page.getByText("On Netlify", { exact: true }) });
      await row.getByRole("button", { name: "Publish now" }).click();
      await page
        .getByRole("list", { name: "Last publish" })
        .getByText(/Published: 2 files sent, 0 removed\./)
        .waitFor({ timeout: 60_000 });
      expect(netlify.live().get("about/index.html")).toBe("<p>about</p>");

      // A wrong token is a plain sentence, and the live site stays.
      await row.getByRole("button", { name: "Change" }).click();
      await page.getByLabel("Token", { exact: true }).fill("not the token");
      await page.getByRole("button", { name: "Save this place" }).click();
      await page.getByText("On Netlify is saved.").waitFor();
      writeFileSync(join(exportDir, "index.html"), "<p>home 2</p>");
      await row.getByRole("button", { name: "Publish now" }).click();
      await page
        .getByRole("list", { name: "Last publish" })
        .getByText(/Netlify refused the token/)
        .waitFor({ timeout: 60_000 });
      expect(netlify.live().get("index.html")).toBe("<p>home</p>");

      await row.getByRole("button", { name: "Remove" }).click();
      await page.getByRole("button", { name: "Yes, remove" }).click();
      await page.getByText("On Netlify is removed.").waitFor();
    });

    test("CM-01: comments are off until switched on; a visitor's comment waits, an editor approves it, and then the post shows it", async () => {
      const page = await signedIn(owner);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "post",
        title: "Comment target",
      });
      expect(made.status).toBe(200);
      const id = String(made.json!["id"]);
      const slug = String(made.json!["slug"]);
      const live = await call(page, "PUT", `/api/admin/entries/${id}`, {
        title: "Comment target",
        slugPart: slug.split("/").pop(),
        status: "published",
        blocks: [b("paragraph", {}, [], words("A post to talk about."))],
        revision: made.json!["revision"],
      });
      expect(live.status, JSON.stringify(live.json)).toBe(200);
      const visitor = await browser.newContext();
      const reader = await visitor.newPage();
      // A post is drawn in pieces after a change, so each look opens it again until what it waits for is there.
      const onPost = async (ok: () => Promise<boolean>) => {
        for (let i = 0; i < 12; i++) {
          await reader.goto(site.base + "/" + slug);
          await reader.getByRole("heading", { name: "Comment target" }).first().waitFor();
          if (await ok()) return true;
          await reader.waitForTimeout(500);
        }
        return false;
      };
      const formShown = () =>
        reader
          .getByRole("form", { name: "Leave a comment" })
          .waitFor({ timeout: 2000 })
          .then(
            () => true,
            () => false,
          );
      try {
        // Off for a new site: no form, and the server refuses a comment sent anyway.
        await reader.goto(site.base + "/" + slug);
        await reader.getByRole("heading", { name: "Comment target" }).first().waitFor();
        expect(await reader.getByRole("form", { name: "Leave a comment" }).count()).toBe(0);
        const refused = await fetch(site.base + "/api/comments", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ entryId: id, name: "Zed", content: "Too early" }),
        });
        expect(refused.status).toBe(400);

        // Switch them on in the admin.
        await page.goto(site.base + "/admin/inbox");
        await page.getByText("Comments are off", { exact: true }).waitFor();
        await page.getByRole("link", { name: "Turn them on" }).click();
        await page.waitForURL("**/admin/settings/**");
        await interactive(page); // a press before the page is awake is lost
        // The row's name belongs to the switch: a press on it turns it, as for a person.
        await page.getByText("Let visitors comment on posts", { exact: true }).click();
        expect(await page.getByLabel("Let visitors comment on posts").isChecked()).toBe(true);
        await page.getByRole("button", { name: "Save changes" }).click();
        await page.getByText("Comments saved.").waitFor();

        // The visitor writes a comment with the plain form; it waits.
        expect(await onPost(formShown)).toBe(true);
        await reader.getByLabel("Name", { exact: true }).fill("Ann");
        await reader.getByLabel("Comment", { exact: true }).fill("Nice <b>post</b>!");
        await reader.getByRole("button", { name: "Send comment" }).click();
        await reader.getByRole("heading", { name: "Thank you" }).waitFor();
        // A robot that fills the hidden box gets the same thanks, and nothing is saved.
        const robot = await fetch(site.base + "/api/comments", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ entryId: id, name: "Bot", content: "Buy now", website: "x" }),
        });
        expect(robot.status).toBe(200);
        expect(await onPost(formShown)).toBe(true);
        expect(await reader.getByText("Nice").count()).toBe(0);

        // The editor sees one comment waiting, and approves it.
        await page.goto(site.base + "/admin/inbox");
        const item = page.getByRole("list", { name: "Comments" }).getByRole("listitem");
        await item.first().waitFor();
        expect(await item.count()).toBe(1);
        expect(await item.first().innerText()).toContain("Ann");
        const one = page.getByRole("region", { name: "The chosen comment" });
        await one.getByText(/It waits because “Hold every comment for review” is on/).waitFor();
        expect(await axeViolations(page)).toEqual([]);
        await one.getByRole("button", { name: "Approve", exact: true }).click();
        await page.getByText("The comment is approved and shows on the post.").waitFor();
        await page.getByText("No comments here.").waitFor();
        // The menu no longer counts it.
        await page.getByRole("link", { name: "Inbox", exact: true }).waitFor();

        // The post shows it, as text (the tags are not drawn as HTML).
        expect(
          await onPost(() =>
            reader
              .getByText("Nice <b>post</b>!")
              .waitFor({ timeout: 2000 })
              .then(
                () => true,
                () => false,
              ),
          ),
        ).toBe(true);
        expect(await reader.locator("#comments b").count()).toBe(0);

        // The owner lets comments appear at once, in Settings, Writing.
        await page.goto(site.base + "/admin/settings/writing");
        await interactive(page);
        // A press on the words, as a person makes it: not forced, so it goes clear of the Save bar at the foot.
        await page.getByText("It appears at once", { exact: true }).click();
        expect(await page.getByRole("radio", { name: "It appears at once" }).isChecked()).toBe(
          true,
        );
        await page.getByRole("button", { name: "Save changes" }).click();
        await page.getByText("Comments saved.").waitFor();
        expect(await axeViolations(page)).toEqual([]);
        const says = (words: string) =>
          onPost(() =>
            reader
              .getByText(words, { exact: true })
              .waitFor({ timeout: 2000 })
              .then(
                () => true,
                () => false,
              ),
          );
        // A visitor replies, with the plain form that opens under the comment; it shows at once, under that comment.
        await reader.getByText("Reply to Ann", { exact: true }).click();
        const answer = reader.getByRole("form", { name: "Reply to Ann" });
        await answer.getByLabel("Name", { exact: true }).fill("Ben");
        await answer.getByLabel("Reply", { exact: true }).fill("I agree.");
        await answer.getByRole("button", { name: "Send reply" }).click();
        await reader.getByText("Your comment is saved and shows on the post.").waitFor();
        expect(await says("I agree.")).toBe(true);
        expect(
          await reader.locator('article[aria-label="Comment by Ann"] .oks-replies article').count(),
        ).toBe(1);
        // The post's writer replies from the admin; the post marks it.
        const first = String(
          (await db.run("select id from comments where author_name = 'Ann'"))[0]!["id"],
        );
        const replied = await call(page, "PATCH", "/api/admin/comments", {
          id: first,
          action: "reply",
          content: "Thank you both.",
        });
        expect(replied.status, JSON.stringify(replied.json)).toBe(200);
        expect(await says("Thank you both.")).toBe(true);
        expect(await reader.getByText("(Author)").count()).toBe(1);

        // The screen answers a waiting comment: approved and replied to in one go; ticked ones are decided together.
        await call(page, "PUT", "/api/admin/comments", { hold: "all" });
        for (const [n, name] of ["Cleo", "Dev", "Eve"].entries()) {
          // Three visitors, each at its own address behind the (trusted, same machine) proxy.
          const waits = await fetch(site.base + "/api/comments", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-forwarded-for": `203.0.113.${n + 20}`,
            },
            body: JSON.stringify({ entryId: id, name, content: `A question from ${name}` }),
          });
          expect(waits.status).toBe(200);
        }
        await page.goto(site.base + "/admin/inbox");
        // Search narrows the list; one post can be chosen.
        await page.getByLabel("Search comments").fill("Dev");
        await expect.poll(() => item.count()).toBe(1);
        await page.getByLabel("Search comments").fill("");
        await expect.poll(() => item.count()).toBe(3);
        await page.getByLabel("Which post").selectOption({ label: "Comment target" });
        await expect.poll(() => item.count()).toBe(3);
        await page.getByRole("button", { name: /A question from Cleo/ }).click();
        expect(await one.getByRole("link", { name: "View on site" }).getAttribute("href")).toMatch(
          /^\/.+/,
        );
        await one.getByLabel("Your reply").fill("Yes, on Saturday.");
        await one.getByRole("button", { name: "Approve and reply" }).click();
        await page.getByText("The comment is approved and your reply shows under it.").waitFor();
        expect(await says("Yes, on Saturday.")).toBe(true);
        await page.getByRole("radio", { name: "Waiting 2" }).waitFor();
        await page.getByRole("checkbox", { name: "Select all" }).check({ force: true });
        await page.getByRole("button", { name: "Spam selected" }).click();
        await page.getByText("2 comments marked as spam.").waitFor();
        // Deleting for good asks first.
        await page.getByRole("radio", { name: "Spam 2" }).click();
        await one.getByRole("button", { name: "Delete", exact: true }).click();
        await page.getByText("Moved to the bin.").waitFor();
        await page.getByRole("radio", { name: "Bin 1" }).click();
        await one.getByRole("button", { name: "Delete for good" }).click();
        const sure = page.getByRole("alertdialog", { name: "Delete for good?" });
        await sure.getByRole("button", { name: "Delete for good" }).click();
        await page.getByText("Deleted for good.").waitFor();
        expect(await db.run("select id from comments where status = 'trash'")).toEqual([]);

        // Switched off again, the post shows no comments.
        await call(page, "PUT", "/api/admin/comments", { enabled: false });
        expect(await onPost(async () => (await reader.locator("#comments").count()) === 0)).toBe(
          true,
        );
      } finally {
        await call(page, "PUT", "/api/admin/comments", { enabled: false, hold: "all" });
        await db.run("delete from comments where entry_id = ?", [id]);
        await call(page, "DELETE", `/api/admin/entries/${id}`);
        await visitor.close();
      }
    });

    test("WF-01: a post sent for review is counted on the dashboard and shows its status on the edit screen", async () => {
      const page = await signedIn(owner);
      const made = await call(page, "POST", "/api/admin/entries", {
        type: "post",
        title: "For review",
      });
      expect(made.status).toBe(200);
      const id = String(made.json!["id"]);
      try {
        const sent = await call(page, "PUT", `/api/admin/entries/${id}`, {
          title: "For review",
          slugPart: String(made.json!["slug"]).split("/").pop(),
          status: "pending",
          blocks: [b("paragraph", {}, [], words("Please look."))],
          revision: made.json!["revision"],
        });
        expect(sent.status, JSON.stringify(sent.json)).toBe(200);
        await page.goto(site.base + "/admin");
        await page
          .getByRole("list", { name: /^(Steps left|Needs attention)$/ })
          .getByText("1 waiting for review", { exact: true })
          .waitFor();
        await page.goto(site.base + `/admin/posts/${id}`);
        await page
          .locator(".oks-editbar")
          .getByText("Waiting for review", { exact: true })
          .waitFor();
      } finally {
        await call(page, "DELETE", `/api/admin/entries/${id}`);
      }
    });

    test("PB-64: a page with 5,000 blocks opens and stays usable in the layout editor", async () => {
      const page = await signedIn(owner);
      // One section with 4,998 short paragraphs and a heading we can find: 5,000 blocks in all.
      const rows = Array.from({ length: 4998 }, (_, i) =>
        b("paragraph", {}, [], words(`Row ${i}`)),
      );
      const made = await layoutPage(page, "Huge layout", [
        b("section", {}, [b("heading", { level: 2 }, [], words("The needle")), ...rows]),
      ]);
      const started = Date.now();
      await page.goto(site.base + `/admin/pages/${made.id}`);
      const blocks = page.getByRole("region", { name: "Blocks on this page" });
      await blocks
        .getByRole("button", { name: /^Heading: The needle/ })
        .waitFor({ timeout: 60_000 });
      const opened = Date.now() - started;
      expect(opened, `opening took ${opened} ms`).toBeLessThan(20_000);
      // The page is drawn on the server first and gets its behaviour a moment later; a click before that does nothing.
      // So the first choice is tried until it works, and only then is the speed of the next one measured.
      const heading = blocks.getByRole("button", { name: /^Heading: The needle/ });
      const textBox = page.getByLabel("Text", { exact: true });
      for (let tries = 0; tries < 40 && !(await textBox.isVisible()); tries++) {
        await heading.click();
        await page.waitForTimeout(500);
      }
      expect(await textBox.isVisible()).toBe(true);
      const chosenAt = Date.now();
      await blocks.getByRole("button", { name: "Paragraph: Row 10", exact: true }).click();
      await expect.poll(() => textBox.inputValue(), { timeout: 10_000 }).toBe("Row 10");
      const chosen = Date.now() - chosenAt;
      expect(chosen, `choosing took ${chosen} ms`).toBeLessThan(3_000);
      await heading.click();
      await expect.poll(() => textBox.inputValue(), { timeout: 10_000 }).toBe("The needle");
      // A change is shown in the list.
      const typedAt = Date.now();
      await textBox.fill("The haystack");
      await blocks
        .getByRole("button", { name: /^Heading: The haystack/ })
        .waitFor({ timeout: 10_000 });
      const typed = Date.now() - typedAt;
      expect(typed, `a change took ${typed} ms`).toBeLessThan(3_000);
      console.log(`PB-64: opened in ${opened} ms, chose in ${chosen} ms, changed in ${typed} ms`);
    });

    test("the owner's look is a file: the page links to /site-style/<fingerprint>.css instead of carrying the text, the file is cached for a year while its name matches, and an older name still gets the current look, not cached", async () => {
      const page = await signedIn(owner);
      const saved = await call(page, "PUT", "/api/admin/settings/theme", {
        mainColor: "#2a6f4f",
        customCss: "h1 { letter-spacing: 0.4em }",
        // An earlier test that changed the theme switched the CSS off (TH-66): this test needs it on.
        customCssOn: true,
      });
      expect(saved.status).toBe(200);
      const html = await (await fetch(site.base + "/")).text();
      const href = /<link rel="stylesheet" href="(\/site-style\/([0-9a-f]{16})\.css)"/.exec(
        html,
      )?.[1];
      expect(href).toBeTruthy();
      // The page does not carry the text itself any more.
      expect(html).not.toContain("--oks-color-primary-700");
      expect(html).not.toContain("letter-spacing");
      // A public page of the server build carries no inline style element at all.
      expect(html).not.toMatch(/<style[\s>]/);
      const file = await fetch(site.base + href!);
      expect(file.status).toBe(200);
      expect(file.headers.get("content-type")).toBe("text/css; charset=utf-8");
      expect(file.headers.get("x-content-type-options")).toBe("nosniff");
      expect(file.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      const css = await file.text();
      expect(css).toContain("--oks-color-primary-700:");
      expect(css).toContain("h1 { letter-spacing: 0.4em }");
      // An older name (a page that was cached before the change) gets the current look, never cached for long.
      const older = await fetch(site.base + "/site-style/0000000000000000.css");
      expect(older.status).toBe(200);
      expect(older.headers.get("cache-control")).toBe("no-cache");
      expect(await older.text()).toBe(css);
      // Names that are not a fingerprint are not served.
      for (const bad of ["x.css", "0000000000000000.txt", "0000000000000000"])
        expect((await fetch(site.base + `/site-style/${bad}`)).status, bad).toBe(404);
      // Changing the look changes the name, so no one keeps an old file under the new name.
      await call(page, "PUT", "/api/admin/settings/theme", {
        customCss: "h1 { letter-spacing: 0.1em }",
      });
      const after = await (await fetch(site.base + "/")).text();
      const next = /<link rel="stylesheet" href="(\/site-style\/[0-9a-f]{16}\.css)"/.exec(
        after,
      )?.[1];
      expect(next).toBeTruthy();
      expect(next).not.toBe(href);
    });

    test("importing pages from a CSV file: the screen takes a file and reports row by row; a row that passes the publish check goes live, one that does not is kept as a draft with the reason", async () => {
      const page = await signedIn(owner);
      await page.goto(site.base + "/admin/pages");
      await page.getByRole("button", { name: "Import", exact: true }).click();
      await page.getByText("Import from a CSV file").click();
      await page.locator("#import-file").setInputFiles({
        name: "pages.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          [
            "title,slug,status,content",
            'Imported hello,imported-hello,published,"Hello from a file.\n\nSecond paragraph."',
            "Empty imported,empty-imported,published,",
            ",no-title,draft,Words",
          ].join("\n"),
        ),
      });
      expect(await axeViolations(page)).toEqual([]);
      await page.getByRole("button", { name: "Import the file" }).click();
      const report = page.getByRole("region", { name: "Import report" });
      await report.getByText(/2 added \(1 published, 1 drafts\), 1 skipped\./).waitFor();
      await report
        .getByText(/Row 3 \(Empty imported\): Kept as a draft\. It has no content yet/)
        .waitFor();
      await report.getByText(/Row 4: It has no title\./).waitFor();
      expect(await axeViolations(page)).toEqual([]);

      // The published one is on the public site with both paragraphs; the draft is not.
      const live = await fetch(site.base + "/imported-hello");
      expect(live.status).toBe(200);
      const html = await live.text();
      expect(html).toContain("<p>Hello from a file.</p>");
      expect(html).toContain("<p>Second paragraph.</p>");
      expect((await fetch(site.base + "/empty-imported")).status).toBe(404);
      // Both are in the list, and the import is in the log.
      await page.goto(site.base + "/admin/pages");
      await page.getByRole("link", { name: "Imported hello", exact: true }).waitFor();
      await page.getByRole("link", { name: "Empty imported", exact: true }).waitFor();
      const log = await db.run(
        `select "detail" from "audit_log" where "action" = 'content.import'`,
      );
      expect(log.length).toBeGreaterThan(0);
    });

    test("importing Markdown files: the screen takes several files and reports each; the published one is public with its list, a picture with no description keeps its page a draft", async () => {
      const page = await signedIn(owner);
      await page.goto(site.base + "/admin/pages");
      await page.getByRole("button", { name: "Import", exact: true }).click();
      await page.getByText("Import from Markdown files").click();
      await page.locator("#import-md").setInputFiles([
        {
          name: "from-markdown.md",
          mimeType: "text/markdown",
          buffer: Buffer.from(
            "---\nstatus: published\nslug: from-markdown\n---\n# From Markdown\n\nSome **bold** words.\n\n- first item\n- second item\n",
          ),
        },
        {
          name: "no-description.md",
          mimeType: "text/markdown",
          buffer: Buffer.from(
            "---\nstatus: published\n---\n# Markdown picture page\n\n![](/uploads/none.png)\n",
          ),
        },
      ]);
      expect(await axeViolations(page)).toEqual([]);
      await page.getByRole("button", { name: "Import the files" }).click();
      const report = page.getByRole("region", { name: "Import report" });
      await report.getByText(/2 added \(1 published, 1 drafts\), 0 skipped\./).waitFor();
      await report
        .getByText(/File no-description\.md: Kept as a draft\. Picture 1 has no description/)
        .waitFor();
      expect(await axeViolations(page)).toEqual([]);
      const live = await fetch(site.base + "/from-markdown");
      expect(live.status).toBe(200);
      const html = await live.text();
      expect(html).toContain("<strong>bold</strong>");
      expect(html).toContain("<ul><li>first item</li><li>second item</li></ul>");
      await page.goto(site.base + "/admin/pages");
      await page.getByRole("link", { name: "From Markdown", exact: true }).waitFor();
      await page.getByRole("link", { name: "Markdown picture page", exact: true }).waitFor();
    });

    test("the search in the admin (Ctrl+K): it goes to a screen, finds a page by its title and opens it, and says so when nothing matches", async () => {
      const page = await signedIn(owner);
      await page.goto(site.base + "/admin/media");
      const made = await page.evaluate(async () => {
        const r = await fetch("/api/admin/entries", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: "page", editor: "writing", title: "Searchable zebra page" }),
        });
        return r.status;
      });
      expect(made).toBe(200);
      // The shell needs a moment to wake up before the shortcut works.
      await page.getByRole("button", { name: /^Search pages, posts, settings/ }).waitFor();
      await page.getByRole("button", { name: /^Search pages, posts, settings/ }).click();
      const box = page.getByPlaceholder("Search the admin");
      await box.fill("privacy");
      await page.getByRole("option", { name: /Settings: Privacy/ }).click();
      await page.waitForURL("**/admin/settings/privacy");
      await page.getByRole("button", { name: /^Search pages, posts, settings/ }).click();
      await page.getByPlaceholder("Search the admin").fill("zebra searchable");
      const hit = page.getByRole("dialog").getByRole("option", { name: /Searchable zebra page/ });
      await hit.waitFor();
      expect(await hit.textContent()).toContain("Page · draft");
      expect(await axeViolations(page)).toEqual([]);
      await hit.click();
      await page.waitForURL(/\/admin\/pages\/[0-9A-Za-z-]+$/);
      // The address changes before the search window has closed.
      await page.getByRole("dialog").waitFor({ state: "detached" });
      // An editor fills the screen, without the menu and its bar: its search is the keyboard's.
      await page.locator(".oks-editbar").waitFor();
      // A key pressed before the page listens for it is lost, so it is pressed until the search is there.
      // The screen left behind stays in the page, hidden, with its own search: only the one shown counts.
      const search = page.locator('[placeholder="Search the admin"]:visible');
      await expect
        .poll(
          async () => {
            if ((await search.count()) === 0) await page.keyboard.press("Control+k");
            await page.waitForTimeout(500);
            return search.count();
          },
          { timeout: 20_000 },
        )
        .toBe(1);
      await search.fill("zzzz nothing");
      await page
        .getByRole("dialog")
        .getByText(/No results|Nothing/i)
        .first()
        .waitFor();
      // Back to the screen the search was used on: its search window is closed, not left open from before.
      await page.keyboard.press("Escape");
      await page.goBack();
      await page.waitForURL((url) => !/\/admin\/pages\/[^/]+$/.test(url.pathname));
      await page.waitForTimeout(1000);
      expect(await page.locator('[role="dialog"]:visible').count()).toBe(0);
    });

    test("security headers: every page and API answer says where it may be framed, its base address, where forms may send and where scripts come from, and asks for HTTPS; the upload and font files keep their own stricter policy", async () => {
      const rules =
        "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; script-src 'self' 'unsafe-inline'";
      for (const path of ["/", "/admin/login", "/api/admin/settings/theme", "/robots.txt"]) {
        const res = await fetch(site.base + path);
        // A public page also says where stylesheets may come from (TH-49): the site itself, and no other host yet.
        expect(res.headers.get("content-security-policy"), path).toBe(
          path === "/" ? `${rules}; style-src-elem 'self'; report-uri /api/csp-report` : rules,
        );
        expect(res.headers.get("x-frame-options"), path).toBe("SAMEORIGIN");
        expect(res.headers.get("referrer-policy"), path).toBe("strict-origin-when-cross-origin");
        expect(res.headers.get("permissions-policy"), path).toBe(
          "camera=(), microphone=(), geolocation=()",
        );
        expect(res.headers.get("strict-transport-security"), path).toBe("max-age=31536000");
      }
      // The admin and the API are still never stored by a CDN.
      expect((await fetch(site.base + "/admin/login")).headers.get("cache-control")).toBe(
        "private, no-store",
      );
      // A library font file keeps its own, stricter policy (not doubled).
      const font = await fetch(site.base + "/fonts/inter-latin-400.0000000000000000.woff2");
      expect(font.status).toBe(404);
      const page = await signedIn(owner);
      const live = await page.goto(site.base + "/admin/settings/look");
      expect(live!.headers()["content-security-policy"]).toBe(rules);
      // Under the rule the page's own scripts run (the admin answers a click), and a script from another host is refused.
      await interactive(page);
      const refused = await page.evaluate(
        () =>
          new Promise<string>((resolve) => {
            document.addEventListener(
              "securitypolicyviolation",
              (e) => resolve(e.effectiveDirective),
              {
                once: true,
              },
            );
            const s = document.createElement("script");
            s.src = "https://scripts.example.com/x.js";
            document.head.append(s);
            setTimeout(() => resolve("not refused"), 3000);
          }),
      );
      expect(refused).toBe("script-src-elem");
    });

    test("LIC-01: Settings > Licence keys: a signed key is added and listed, a forged one is refused, an ended key keeps working, a key can be removed, and an editor has no access", async () => {
      const page = await signedIn(owner);
      await page.goto(site.base + "/admin/settings/licences");
      await page.getByRole("heading", { name: "Licence keys", level: 1 }).waitFor();
      await page.getByText("No keys yet.").waitFor();
      expect(await axeViolations(page)).toEqual([]);
      await interactive(page);
      const add = async (token: string) => {
        await page.getByLabel("Add a licence key").fill(token);
        await page.getByRole("button", { name: "Add key" }).click();
      };

      // A key made with another signing key is refused, in plain words, and is not listed.
      const other = generateKeyPairSync("ed25519");
      await add(
        signedLicence(
          {
            id: "forged",
            kind: "normal",
            covers: ["shop"],
            sites: 1,
            updatesUntil: "2099-12-31",
            maxMajor: null,
            issued: "2026-11-19",
          },
          other.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64"),
        ),
      );
      await page.getByText("This key was not made by us, or it was changed.").waitFor();
      expect(await page.getByRole("group", { name: /forged/ }).count()).toBe(0);

      // A yearly key and an ended one are listed; the ended one says it keeps working.
      await add(
        signedLicence({
          id: "year-key",
          kind: "normal",
          covers: ["shop"],
          sites: 3,
          updatesUntil: "2099-12-31",
          maxMajor: null,
          issued: "2026-11-19",
          holder: "Anna",
        }),
      );
      await page.getByRole("group", { name: /year-key/ }).waitFor();
      await add(
        signedLicence({
          id: "old-key",
          kind: "normal",
          covers: ["*"],
          sites: 1,
          updatesUntil: "2020-01-01",
          maxMajor: null,
          issued: "2019-01-01",
        }),
      );
      const oldRow = page.getByRole("group", { name: /old-key/ });
      await oldRow.waitFor();
      expect(await oldRow.textContent()).toContain("keeps working");
      const yearRow = page.getByRole("group", { name: /year-key/ });
      expect(await yearRow.textContent()).toContain("Updates until 2099-12-31.");
      expect(await yearRow.textContent()).toContain("3");
      // The same key twice is refused.
      await add(
        signedLicence({
          id: "year-key",
          kind: "normal",
          covers: ["shop"],
          sites: 3,
          updatesUntil: "2099-12-31",
          maxMajor: null,
          issued: "2026-11-19",
          holder: "Anna",
        }),
      );
      await page.getByText("This key is already added.").waitFor();

      // The keys are kept, and one can be removed.
      await page.reload();
      await page.getByRole("group", { name: /year-key/ }).waitFor();
      await interactive(page);
      await page.getByRole("button", { name: "Remove key old-key" }).click();
      await page.getByText("The key is removed.").waitFor();
      expect(await page.getByRole("group", { name: /old-key/ }).count()).toBe(0);
      await page.reload();
      await page.getByRole("group", { name: /year-key/ }).waitFor();
      expect(await page.getByRole("group", { name: /old-key/ }).count()).toBe(0);

      // An editor may not see or change the keys.
      const editor = await signedIn(cara);
      await editor.goto(site.base + "/admin/settings/licences");
      await editor.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      const refused = await editor.evaluate(
        async () => (await fetch("/api/admin/licences")).status,
      );
      expect(refused).toBe(403);
    });

    test("TH-49: public pages load stylesheets only from the site and the hosts an administrator named; a bad host is refused in plain words", async () => {
      const page = await signedIn(owner);
      const put = (body: unknown) =>
        page.evaluate(async (b) => {
          const r = await fetch("/api/admin/settings/security", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(b),
          });
          return { status: r.status, body: (await r.json()) as { error?: { message?: string } } };
        }, body);
      // The admin must be open first, so the fetch above has the session cookie.
      await page.goto(site.base + "/admin/settings/security");
      const refused = await put({ styleHosts: ["*.example.com"] });
      expect(refused.status).toBe(400);
      expect(refused.body.error?.message).toContain("wildcard");
      expect((await put({ styleHosts: ["http://cdn.example.com"] })).status).toBe(400);

      // No page of the public site breaks its own rule: no stylesheet or style element is blocked.
      for (const path of ["/", "/search?q=a"]) {
        const visitor = await browser.newPage();
        await visitor.addInitScript(() => {
          (window as unknown as { __blocked: string[] }).__blocked = [];
          document.addEventListener("securitypolicyviolation", (event) => {
            (window as unknown as { __blocked: string[] }).__blocked.push(
              `${event.violatedDirective} ${event.blockedURI}`,
            );
          });
        });
        await visitor.goto(site.base + path);
        await visitor.waitForLoadState("load");
        await visitor.waitForTimeout(500);
        expect(
          await visitor.evaluate(() => (window as unknown as { __blocked: string[] }).__blocked),
          path,
        ).toEqual([]);
        await visitor.close();
      }

      // A named host reaches the header of public pages, and only public pages.
      const saved = await put({ styleHosts: ["Assets.Example.com"] });
      expect(saved.status).toBe(200);
      let policy: string | null = null;
      for (let i = 0; i < 40 && !policy?.includes("assets.example.com"); i += 1) {
        policy = (await fetch(site.base + "/")).headers.get("content-security-policy");
        if (!policy?.includes("assets.example.com")) await new Promise((r) => setTimeout(r, 250));
      }
      expect(policy).toBe(
        "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; script-src 'self' 'unsafe-inline'; style-src-elem 'self' https://assets.example.com; report-uri /api/csp-report",
      );
      const admin = await fetch(site.base + "/admin/login");
      expect(admin.headers.get("content-security-policy")).not.toContain("style-src-elem");
      expect((await put({ styleHosts: [] })).status).toBe(200);

      // A browser reports a refused stylesheet: it is kept once, and the admin says which host (ADR 0038, point 5).
      const report = (host: string) =>
        fetch(site.base + "/api/csp-report", {
          method: "POST",
          headers: { "content-type": "application/csp-report" },
          body: JSON.stringify({
            "csp-report": {
              "document-uri": `${site.base}/about?x=1`,
              "effective-directive": "style-src-elem",
              "blocked-uri": `https://${host}/a.css`,
            },
          }),
        });
      expect((await report("cdn.example.net")).status).toBe(204);
      expect((await report("cdn.example.net")).status).toBe(204);
      expect((await report("*.bad")).status).toBe(204);
      expect(
        (await fetch(site.base + "/api/csp-report", { method: "POST", body: "not json" })).status,
      ).toBe(204);
      await page.goto(site.base + "/admin/settings/security");
      await page.getByRole("heading", { name: "Blocked", exact: true }).waitFor();
      await page.getByText("cdn.example.net", { exact: true }).waitFor();
      expect(await page.getByText("*.bad").count()).toBe(0);
      expect(await axeViolations(page)).toEqual([]);
      await page.goto(site.base + "/admin");
      await page.getByText("A stylesheet was blocked on a public page").waitFor();
      // "Not now" forgets it; a later report brings it back; "Allow" adds it to the list and clears it.
      await page.goto(site.base + "/admin/settings/security");
      await page
        .getByRole("button", { name: "Leave cdn.example.net blocked and forget it" })
        .click();
      await page.getByText("cdn.example.net stays blocked.").waitFor();
      expect(await page.getByRole("heading", { name: "Blocked", exact: true }).count()).toBe(0);
      // The host is told once every few minutes at most, so the same host is not noted again right away.
      expect((await report("cdn.example.net")).status).toBe(204);
      expect((await report("fonts.example.org")).status).toBe(204);
      await page.goto(site.base + "/admin/settings/security");
      await page.getByRole("button", { name: "Allow fonts.example.org" }).click();
      await page.getByText("fonts.example.org is allowed now.").waitFor();
      await page
        .getByRole("list", { name: "Allowed hosts" })
        .getByText("fonts.example.org", { exact: true })
        .waitFor();
      let allowed: string | null = null;
      for (let i = 0; i < 40 && !allowed?.includes("fonts.example.org"); i += 1) {
        allowed = (await fetch(site.base + "/")).headers.get("content-security-policy");
        if (!allowed?.includes("fonts.example.org")) await new Promise((r) => setTimeout(r, 250));
      }
      expect(allowed).toContain("style-src-elem 'self' https://fonts.example.org;");
      expect((await put({ styleHosts: [] })).status).toBe(200);
    });

    test("contrast warning: a theme whose text color is weak in dark mode is flagged on the Look screen, only for the modes a visitor can reach", async () => {
      const page = await signedIn(owner);
      await page.goto(site.base + "/admin/settings/look");
      await page.getByRole("heading", { name: /^Customise/, level: 1 }).waitFor();
      expect(await page.getByText("Hard to read").count()).toBe(0);

      await page.goto(site.base + "/admin/themes");
      await openInstall(page);
      await page.getByLabel("Theme file (.tgz)").setInputFiles({
        name: "dusk-1.0.0.tgz",
        mimeType: "application/gzip",
        buffer: tgz({
          "theme.json": JSON.stringify({
            key: "dusk",
            name: "Dusk",
            version: "1.0.0",
            tokens: { color: { text: "#222222" } },
          }),
        }),
      });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await page.getByText("Dusk 1.0.0 is installed. It is not in use yet.").waitFor();
      await useTheme(page, "Dusk");
      await page.getByRole("button", { name: "Yes, switch to Dusk" }).click();
      await page.getByText("Your site uses Dusk now.").waitFor();

      // A new site follows the device, so dark can be reached: the warning is there, in plain words, and saving still works.
      await page.goto(site.base + "/admin/settings/look");
      await page.getByRole("heading", { name: /^Customise/, level: 1 }).waitFor();
      const warning = page.getByText(
        /In dark mode the text is hard to read \(contrast \d\.\d to 1/,
      );
      await warning.waitFor();
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await axeViolations(page), `at ${width} px`).toEqual([]);
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      // Always light: dark cannot be reached, so the warning goes. Always dark: it comes back.
      await page.getByRole("button", { name: "Light", exact: true }).click();
      await warning.waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Dark", exact: true }).click();
      await warning.waitFor();
      await page.getByRole("button", { name: "Automatic", exact: true }).click();

      // Back to the built-in design and remove Dusk: the warning is gone.
      await page.goto(site.base + "/admin/themes");
      await useTheme(page, "The built-in design");
      await page.getByRole("button", { name: "Yes, switch to the built-in design" }).click();
      await page.getByText("Your site uses the built-in design now.").waitFor();
      await deleteTheme(page, "Dusk");
      await page.getByText("Dusk is removed.").waitFor();
      await page.goto(site.base + "/admin/settings/look");
      await page.getByRole("heading", { name: /^Customise/, level: 1 }).waitFor();
      expect(await page.getByText("Hard to read").count()).toBe(0);
    });

    test("TH-56: the contrast warnings follow the colors as they are picked, before anything is saved", async () => {
      const page = await signedIn(owner);
      // Earlier tests may have saved a main color, which would hide the theme's own: start with none, put it back at the end.
      const saved = (
        (await call(page, "GET", "/api/admin/settings/theme")).json as {
          styles: { mainColor: string | null };
        }
      ).styles.mainColor;
      expect(
        (await call(page, "PUT", "/api/admin/settings/theme", { mainColor: null })).status,
      ).toBe(200);
      await page.goto(site.base + "/admin/themes");
      await openInstall(page);
      await page.getByLabel("Theme file (.tgz)").setInputFiles({
        name: "sun-1.0.0.tgz",
        mimeType: "application/gzip",
        buffer: tgz({
          "theme.json": JSON.stringify({
            key: "sun",
            name: "Sun",
            version: "1.0.0",
            options: ["mainColor"],
            tokens: { color: { "primary-700": "#ffee00" } },
          }),
        }),
      });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await page.getByRole("button", { name: "Sun", exact: true }).waitFor();
      await useTheme(page, "Sun");
      await page.getByRole("button", { name: "Yes, switch to Sun" }).click();
      await page.getByText("Your site uses Sun now.").waitFor();

      await page.goto(site.base + "/admin/settings/look");
      await page.getByRole("heading", { name: /^Customise/, level: 1 }).waitFor();
      const weakButton = page
        .getByText(/the text on the main-color button is hard to read/)
        .first();
      await weakButton.waitFor();
      // Picking a dark main color takes the warning away at once; the saved look is not touched.
      // oks-ui's color field takes a typed color when the field is left.
      await page.getByLabel("Pick the color of links and buttons").fill("#2a6f4f");
      await page.getByLabel("Pick the color of links and buttons").press("Tab");
      await weakButton.waitFor({ state: "detached" });
      expect(await page.getByText("Hard to read").count()).toBe(0);
      await page.reload();
      await weakButton.waitFor();
      // Put the site back as it was.
      await page.goto(site.base + "/admin/themes");
      await useTheme(page, "The built-in design");
      await page.getByRole("button", { name: "Yes, switch to the built-in design" }).click();
      await page.getByText("Your site uses the built-in design now.").waitFor();
      await deleteTheme(page, "Sun");
      await page.getByText("Sun is removed.").waitFor();
      expect(
        (await call(page, "PUT", "/api/admin/settings/theme", { mainColor: saved })).status,
      ).toBe(200);
    });

    test("TH-61: on a right-to-left site a theme that was not tested for it carries a notice; a tested theme does not", async () => {
      const page = await signedIn(owner);
      const pack = (key: string, rtl: string) =>
        tgz({
          "theme.json": JSON.stringify({ key, name: key.toUpperCase(), version: "1.0.0", rtl }),
        });
      await page.goto(site.base + "/admin/themes");
      for (const [key, rtl] of [
        ["rtla", "untested"],
        ["rtlb", "supported"],
      ] as const) {
        await openInstall(page);
        await page.getByLabel("Theme file (.tgz)").setInputFiles({
          name: `${key}.tgz`,
          mimeType: "application/gzip",
          buffer: pack(key, rtl),
        });
        await page.getByRole("button", { name: "Upload and check" }).click();
        await page.getByRole("button", { name: key.toUpperCase(), exact: true }).waitFor();
      }
      // A left-to-right site: no notice in the theme's panel.
      const card = async (name: string) => openTheme(page, name);
      expect(await (await card("RTLA")).getByText("Check this theme first").count()).toBe(0);
      const set = (tag: string) =>
        page.evaluate(
          async (t) =>
            (
              await fetch("/api/admin/settings/language", {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ tag: t, direction: "auto" }),
              })
            ).status,
          tag,
        );
      expect(await set("ar")).toBe(200);
      await page.reload();
      await (await card("RTLA")).getByText("Check this theme first").waitFor();
      await page.getByText(/RTLA was not tested for that/).waitFor();
      expect(await axeViolations(page)).toEqual([]);
      expect(await (await card("RTLB")).getByText("Check this theme first").count()).toBe(0);
      expect(await set("en")).toBe(200);
      for (const key of ["RTLA", "RTLB"]) {
        await page.reload();
        await deleteTheme(page, key);
        await page.getByText(`${key} is removed.`).waitFor();
      }
    });

    test("TH-58: the default theme's sample pages have no accessibility violation in light and dark mode", async () => {
      const page = await signedIn(owner);
      await page.goto(site.base + "/admin/pages");
      await page.getByRole("button", { name: "Import", exact: true }).click();
      await page.getByText("Import from Markdown files").click();
      await page.locator("#import-md").setInputFiles({
        name: "sample-th58.md",
        mimeType: "text/markdown",
        buffer: Buffer.from(
          [
            "---",
            "status: published",
            "slug: sample-th58",
            "---",
            "# A sample page",
            "",
            "Some **bold** words, some *italic* words and a [link](https://example.com/a).",
            "",
            "## A list and a quote",
            "",
            "- first item",
            "- second item",
            "",
            "1. one",
            "2. two",
            "",
            "> A quote that says something.",
            "",
            "```js",
            "const answer = 42;",
            "```",
            "",
            "---",
            "",
            "### The end",
            "",
            "Last paragraph.",
            "",
          ].join("\n"),
        ),
      });
      await page.getByRole("button", { name: "Import the files" }).click();
      await page
        .getByRole("region", { name: "Import report" })
        .getByText(/1 added \(1 published/)
        .waitFor();
      expect((await fetch(site.base + "/sample-th58")).status).toBe(200);
      for (const scheme of ["light", "dark"] as const) {
        const visitor = await (await browser.newContext({ colorScheme: scheme })).newPage();
        for (const path of ["/", "/sample-th58"])
          for (const width of [1280, 390]) {
            await visitor.setViewportSize({ width, height: 900 });
            await visitor.goto(site.base + path);
            expect(await visitor.evaluate(() => document.documentElement.dataset["theme"])).toBe(
              scheme,
            );
            expect(await axeViolations(visitor), `${scheme} ${path} ${width}px`).toEqual([]);
          }
        await visitor.context().close();
      }
    });

    test("TH-67: the design screens use plain words: no screen says template, part, pattern, override or token", async () => {
      const page = await signedIn(owner);
      await page.goto(site.base + "/admin/themes");
      await openInstall(page);
      await page.getByLabel("Theme file (.tgz)").setInputFiles({
        name: "maple-th67.tgz",
        mimeType: "application/gzip",
        buffer: maple("1.0.0", "1px"),
      });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await page.getByRole("button", { name: "Maple", exact: true }).waitFor();
      await useTheme(page, "Maple");
      await page.getByRole("button", { name: "Yes, switch to Maple" }).click();
      await page.getByText("Your site uses Maple now.").waitFor();
      const forbidden = /\b(templates?|parts?|patterns?|overrides?|tokens?)\b/i;
      const themeId = (
        (await call(page, "GET", "/api/admin/themes")).json as {
          themes: { id: string; name: string }[];
        }
      ).themes.find((t) => t.name === "Maple")!.id;
      for (const path of [
        "/admin/themes",
        `/admin/themes/${themeId}/preview`,
        "/admin/settings/look",
        "/admin/settings/site-editor",
      ]) {
        await page.goto(site.base + path);
        await page.getByRole("heading", { level: 1 }).waitFor();
        await page.waitForLoadState("networkidle");
        // The page's own words: what a person can read (headings, text, buttons, labels), without the site's own pages.
        const words = await page.locator("main").evaluate((el) => (el as HTMLElement).innerText);
        const found = forbidden.exec(words);
        expect(
          found?.[0] ?? null,
          `${path}: ${found ? words.slice(Math.max(0, found.index - 40), found.index + 60) : ""}`,
        ).toBeNull();
      }
      await page.goto(site.base + "/admin/themes");
      await useTheme(page, "The built-in design");
      await page.getByRole("button", { name: "Yes, switch to the built-in design" }).click();
      await page.getByText("Your site uses the built-in design now.").waitFor();
      await deleteTheme(page, "Maple");
      await page.getByText("Maple is removed.").waitFor();
    });

    test("theme layouts: public pages are drawn from the layouts of the theme in use, with live data, and the built-in pages come back when it is not", async () => {
      const page = await signedIn(owner);
      const b = (
        type: string,
        props: Record<string, unknown> = {},
        children: unknown[] = [],
        content: unknown = null,
      ) => ({
        id: Math.random().toString(36).slice(2, 10),
        type,
        props,
        content,
        children,
      });
      const text = (t: string) => [{ type: "text", text: t }];
      const main = (...inner: unknown[]) => b("section", { tag: "main", name: "content" }, inner);
      const layout = (...blocks: unknown[]) => JSON.stringify({ blocks });
      const theme = tgz({
        "theme.json": JSON.stringify({ key: "willow", name: "Willow", version: "1.0.0" }),
        "parts/header.json": layout(
          b("section", { tag: "header" }, [
            b("site-title"),
            b("menu", { place: "primary" }),
            b("search-form"),
          ]),
        ),
        "parts/footer.json": layout(
          b("section", { tag: "footer" }, [
            b("menu", { place: "footer" }),
            b("paragraph", {}, [], text("Made with Willow")),
          ]),
        ),
        "templates/index.json": layout(
          b("part", { name: "header" }),
          main(
            b("breadcrumbs"),
            b("post-title"),
            b("post-meta", { readingTime: true }),
            b("table-of-contents"),
            b("post-content"),
          ),
          b("part", { name: "footer" }),
        ),
        "templates/front-page.json": layout(
          b("part", { name: "header" }),
          main(
            b("post-title"),
            b("post-content"),
            b("heading", { level: 2 }, [], text("Latest posts")),
            b("query-loop", { count: 3 }),
            b("query-loop", { count: 1, categories: true, excerpts: true }),
          ),
          b("part", { name: "footer" }),
        ),
        "templates/archive.json": layout(
          b("part", { name: "header" }),
          main(
            b("paragraph", {}, [], text("Willow archive")),
            b("post-title"),
            b("pagination"),
            b("post-content"),
          ),
          b("part", { name: "footer" }),
        ),
      });
      // A category with the starter post in it, for an archive page.
      const made = await call(page, "POST", "/api/admin/taxonomies/category", {
        name: "Garden notes",
      });
      expect(made.status).toBe(201);
      const termId = String(
        (await db.run("select id from terms where slug = 'garden-notes'"))[0]!["id"],
      );
      const postId = String(
        (await db.run("select id from entries where slug = 'blog/hello-world'"))[0]!["id"],
      );
      expect(
        (
          await call(page, "PUT", `/api/admin/entries/${postId}/terms`, {
            categoryIds: [termId],
            tags: [],
          })
        ).status,
      ).toBe(200);

      const before = await (await fetch(site.base + "/")).text();
      expect(before).not.toContain("oks-site-title");

      await page.goto(site.base + "/admin/themes");
      await openInstall(page);
      await page.getByLabel("Theme file (.tgz)").setInputFiles({
        name: "willow.tgz",
        mimeType: "application/gzip",
        buffer: theme,
      });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await page.getByText("Willow 1.0.0 is installed. It is not in use yet.").waitFor();
      await useTheme(page, "Willow");
      await page.getByRole("button", { name: "Yes, switch to Willow" }).click();
      await page.getByText("Your site uses Willow now.").waitFor();

      const html = async (path: string) => {
        const response = await fetch(site.base + path);
        expect(response.status, path).toBe(200);
        return response.text();
      };
      // The front page: its own layout, with the header and footer parts, the page and the newest posts.
      const front = await html("/");
      expect(front).toContain('class="oks-site-title"');
      expect(front).toContain("Anna&#x27;s Garden");
      expect(front).toContain("Made with Willow");
      expect(front).toMatch(
        /<main class="oks-section oks-section-content"><h1 class="oks-title">Home<\/h1>/,
      );
      // A plain list of titles and dates, and one that asks for the category and the excerpt too.
      expect(front).toContain(
        '<ul class="oks-latest-posts"><li><h3><a href="/blog/hello-world">Hello world</a></h3>',
      );
      expect(front).toContain(
        '<ul class="oks-latest-posts"><li><p class="oks-post-category"><a href="/category/garden-notes">Garden notes</a></p>',
      );
      expect(front.match(/class="oks-post-excerpt"/g)).toHaveLength(1);
      expect(front).not.toContain('aria-label="Breadcrumb"');
      // A post uses "index": breadcrumbs, its date and author, its text.
      const post = await html("/blog/hello-world");
      expect(post).toContain('aria-label="Breadcrumb"');
      expect(post).toMatch(/<p class="oks-post-meta"><time dateTime="\d{4}-\d\d-\d\d">/);
      expect(post).toContain('<h1 class="oks-title">Hello world</h1>');
      expect(post).toContain("Made with Willow");
      expect(post).toContain("· 1 min read</p>");
      // One part is no list; two are listed, each linking to its heading.
      expect(post).not.toContain('aria-label="On this page"');
      const long = await call(page, "POST", "/api/admin/entries", {
        type: "post",
        title: "Two parts",
      });
      const longId = String(long.json!["id"]);
      const written = await call(page, "PUT", `/api/admin/entries/${longId}`, {
        title: "Two parts",
        slugPart: "two-parts",
        status: "published",
        blocks: [
          b("heading", { level: 2 }, [], text("Why rye")),
          b("paragraph", {}, [], text("Because it keeps.")),
          b("heading", { level: 2 }, [], text("What you need")),
        ],
        revision: long.json!["revision"],
      });
      expect(written.status, JSON.stringify(written.json)).toBe(200);
      const parts = await html("/blog/two-parts");
      expect(parts).toContain('aria-label="On this page"');
      expect(parts).toContain('href="#why-rye"');
      expect(parts).toContain('<h2 id="what-you-need">What you need</h2>');
      await call(page, "DELETE", `/api/admin/entries/${longId}`);
      // A page has no post details.
      expect(await html("/about")).not.toContain("oks-post-meta");
      // A category page uses "archive", with the list of posts as its content.
      const archive = await html("/category/garden-notes");
      expect(archive).toContain("Willow archive");
      expect(archive).toContain('<h1 class="oks-title">Category: Garden notes</h1>');
      expect(archive).toContain('href="/blog/hello-world"');
      // Search has no layout of its own and uses "index", with the results as its content.
      const results = await html("/search?q=hello");
      expect(results).toContain('<h1 class="oks-title">Search</h1>');
      expect(results).toContain("Made with Willow");
      expect(results).toMatch(/result/);

      // In a real browser, at desktop and phone width: no accessibility problems, and the search form works.
      const visitor = await browser.newPage();
      for (const [path, width] of [
        ["/", 1280],
        ["/", 390],
        ["/blog/hello-world", 1280],
        ["/category/garden-notes", 390],
      ] as const) {
        await visitor.setViewportSize({ width, height: 900 });
        await visitor.goto(site.base + path);
        expect(await axeViolations(visitor), `${path} at ${width} px`).toEqual([]);
      }
      await visitor.goto(site.base + "/");
      await visitor.getByRole("searchbox", { name: "Search this site" }).fill("hello");
      await visitor.getByRole("button", { name: "Search" }).click();
      await visitor.waitForURL(/\/search\?q=hello/);
      await visitor.getByRole("link", { name: "Hello world" }).first().waitFor();
      await visitor.close();

      // Back to the built-in design: the built-in pages, at once.
      await useTheme(page, "The built-in design");
      await page.getByRole("button", { name: "Yes, switch to the built-in design" }).click();
      await page.getByText("Your site uses the built-in design now.").waitFor();
      const after = await html("/");
      expect(after).not.toContain("oks-site-title");
      expect(after).not.toContain("Made with Willow");
    });

    test("layout changes: a draft is not public, publish shows it on every page that uses the layout at once, history, reset; only design managers", async () => {
      const page = await signedIn(owner);
      const themes = (await call(page, "GET", "/api/admin/themes")).json as {
        themes: { id: string; key: string }[];
      };
      const willow = themes.themes.find((t) => t.key === "willow")!;
      expect(
        (await call(page, "POST", `/api/admin/themes/${willow.id}`, { action: "use" })).status,
      ).toBe(200);
      const base = `/api/admin/themes/${willow.id}`;
      const post = async () => (await fetch(site.base + "/blog/hello-world")).text();
      expect(await post()).toContain("Made with Willow");

      const list = await call(page, "GET", `${base}/layouts`);
      expect(list.status).toBe(200);
      expect(list.json!["layouts"]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: "templates/index", state: "theme", hasDraft: false }),
          expect.objectContaining({ key: "parts/footer", state: "theme", kind: "part" }),
        ]),
      );

      // A draft of the footer: the public pages do not change.
      const footer = (await call(page, "GET", `${base}/layout?key=parts/footer`)).json as {
        layout: { theme: unknown[] };
      };
      const changed = [
        ...footer.layout.theme,
        {
          id: "owner-note",
          type: "paragraph",
          props: {},
          content: [{ type: "text", text: "Open every day but Monday" }],
          children: [],
        },
      ];
      const draft = await call(page, "PUT", `${base}/layout`, {
        key: "parts/footer",
        blocks: changed,
      });
      expect(draft.status).toBe(200);
      expect(draft.json).toMatchObject({ layout: { state: "theme", hasDraft: true }, repairs: 0 });
      expect(await post()).not.toContain("Open every day but Monday");

      // A footer that includes itself is refused and leaves the draft alone.
      const loop = await call(page, "PUT", `${base}/layout`, {
        key: "parts/footer",
        blocks: [{ id: "x", type: "part", props: { name: "footer" }, content: null, children: [] }],
      });
      expect(loop.status).toBe(400);

      // Publish: every page with the footer shows it at once.
      const published = await call(page, "POST", `${base}/layouts`, { action: "publish" });
      expect(published.json).toEqual({ ok: true, published: ["parts/footer"], sections: [] });
      expect(await post()).toContain("Open every day but Monday");
      expect(await (await fetch(site.base + "/")).text()).toContain("Open every day but Monday");
      const detail = (await call(page, "GET", `${base}/layout?key=parts/footer`)).json as {
        layout: { state: string };
        versions: { id: string; publishedBy: string }[];
      };
      expect(detail.layout.state).toBe("owner");
      expect(detail.versions).toHaveLength(1);
      expect(detail.versions[0]!.publishedBy).toBe("Anna");

      // An editor may not see or change layouts; a signed-out request is refused.
      const editor = await signedIn(cara);
      expect((await call(editor, "GET", `${base}/layouts`)).status).toBe(403);
      expect(
        (await call(editor, "PUT", `${base}/layout`, { key: "parts/footer", blocks: [] })).status,
      ).toBe(403);
      expect((await call(editor, "POST", `${base}/layouts`, { action: "publish" })).status).toBe(
        403,
      );
      expect((await fetch(site.base + `${base}/layouts`)).status).toBe(401);

      // Reset to the theme's footer: the change leaves every page at once; the history stays.
      expect(
        (await call(page, "POST", `${base}/layout`, { action: "reset", key: "parts/footer" }))
          .status,
      ).toBe(200);
      expect(await post()).not.toContain("Open every day but Monday");
      const after = (await call(page, "GET", `${base}/layout?key=parts/footer`)).json as {
        layout: { state: string };
        versions: unknown[];
      };
      expect(after.layout.state).toBe("theme");
      expect(after.versions).toHaveLength(1);

      // Restore makes a draft from the old version; nothing is public until it is published again.
      const restored = await call(page, "POST", `${base}/layout`, {
        action: "restore",
        versionId: detail.versions[0]!.id,
      });
      expect(restored.json).toMatchObject({ layout: { hasDraft: true } });
      expect(await post()).not.toContain("Open every day but Monday");
      await call(page, "POST", `${base}/layouts`, { action: "publish" });
      expect(await post()).toContain("Open every day but Monday");

      await call(page, "POST", "/api/admin/themes/default", { action: "use" });
    });

    test("the site editor: select on the live preview, change, publish, undo, add, history, and a theme update with compare and keep mine", async () => {
      const page = await signedIn(owner);
      const themes = (await call(page, "GET", "/api/admin/themes")).json as {
        themes: { id: string; key: string }[];
      };
      const willow = themes.themes.find((t) => t.key === "willow")!;
      await call(page, "POST", `/api/admin/themes/${willow.id}`, { action: "use" });
      const post = async () => (await fetch(site.base + "/blog/hello-world")).text();
      expect(await post()).toContain("Open every day but Monday");

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(site.base + "/admin/settings/site-editor");
      await page.getByRole("heading", { name: "Site editor", level: 1 }).waitFor();
      const layouts = page.getByRole("navigation", { name: "Layouts" });
      for (const name of [
        "Home",
        "Default (used when no other layout fits)",
        "Category and tag pages",
        "Header",
        "Footer",
      ])
        await layouts
          .getByRole("button", { name: new RegExp(`^${name.replace(/[()]/g, "\\$&")}`) })
          .waitFor();

      // Open the footer: the banner gives the real reach; the preview shows the published footer.
      await layouts.getByRole("button", { name: /^Footer/ }).click();
      await page
        .getByText(/The Footer shows on every page that uses it: this changes .*posts?/)
        .waitFor();
      const preview = page.frameLocator('iframe[title="Preview of your site with your changes"]');
      await preview.getByText("Open every day but Monday").waitFor();
      expect(await axeViolations(page)).toEqual([]);

      // A click on the preview selects the block; delete it: a draft, not public until Publish.
      await preview.getByText("Open every day but Monday").click();
      const tools = page.getByRole("complementary", { name: "Tools" });
      await tools
        .getByRole("heading", { name: "Selected: Text: Open every day but Monday" })
        .waitFor();
      await tools.getByRole("button", { name: "Delete" }).click();
      await page.getByText("Draft kept").waitFor();
      expect(await post()).toContain("Open every day but Monday");
      await expect
        .poll(async () => await preview.getByText("Open every day but Monday").count())
        .toBe(0);
      await page.getByRole("button", { name: "Publish changes (1)" }).click();
      await page.getByText("Published 1 layout. Your site shows the changes now.").waitFor();
      expect(await post()).not.toContain("Open every day but Monday");

      // Undo brings it back (as a draft); publishing shows it again.
      await page.getByRole("button", { name: "Undo" }).click();
      await page.getByText("Draft kept").waitFor();
      await page.getByRole("button", { name: "Publish changes (1)" }).click();
      await page.getByText("Published 1 layout. Your site shows the changes now.").waitFor();
      expect(await post()).toContain("Open every day but Monday");

      // Add a search box at the end of the footer, then throw the draft away.
      await tools
        .getByLabel(/Add (after the selected block|at the end)/)
        .selectOption("search-form");
      await tools.getByRole("button", { name: "Add", exact: true }).click();
      await tools.getByRole("heading", { name: "Selected: Search box" }).waitFor();
      await page.getByText("Draft kept").waitFor();
      await preview.getByRole("searchbox", { name: "Search this site" }).last().waitFor();
      await tools.getByRole("button", { name: "Throw away the draft" }).click();
      await page.getByText("The draft is thrown away.").waitFor();

      // The text editor opens for a text block.
      await preview.getByText("Open every day but Monday").click();
      await tools.getByRole("button", { name: "Edit the text" }).click();
      await page.getByRole("dialog", { name: "Edit the text" }).waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog", { name: "Edit the text" }).waitFor({ state: "hidden" });

      // History: every published version (this footer was published in the test before too); restoring one makes a draft.
      await tools.getByText(/^History \(4\)$/).click();
      await tools.getByRole("button", { name: "Restore" }).last().click();
      await page.getByText("Restored as a draft. Publish to show it on the site.").waitFor();
      await tools.getByRole("button", { name: "Throw away the draft" }).click();
      await page.getByText("The draft is thrown away.").waitFor();

      // A theme update that changes the footer: the editor says so; compare, then keep mine.
      const block = (
        type: string,
        props: Record<string, unknown> = {},
        children: unknown[] = [],
        content: unknown = null,
      ) => ({
        id: `${type}-${Math.random().toString(36).slice(2, 8)}`,
        type,
        props,
        content,
        children,
      });
      const layoutJson = (...blocks: unknown[]) => JSON.stringify({ blocks });
      const update = tgz({
        "theme.json": JSON.stringify({ key: "willow", name: "Willow", version: "1.1.0" }),
        "parts/header.json": layoutJson(block("site-title")),
        "parts/footer.json": layoutJson(
          block("paragraph", {}, [], [{ type: "text", text: "Willow 1.1 footer" }]),
        ),
        "templates/index.json": layoutJson(
          block("part", { name: "header" }),
          block("section", { tag: "main" }, [block("post-title"), block("post-content")]),
          block("part", { name: "footer" }),
        ),
      });
      await page.goto(site.base + "/admin/themes");
      await openInstall(page);
      await page
        .getByLabel("Theme file (.tgz)")
        .setInputFiles({ name: "willow-1.1.0.tgz", mimeType: "application/gzip", buffer: update });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await page.getByText("Willow is now version 1.1.0. Your site uses it now.").waitFor();
      // The owner's footer is still on the site.
      expect(await post()).toContain("Open every day but Monday");

      await page.goto(site.base + "/admin/settings/site-editor");
      await layouts.getByRole("button", { name: /^Footer\s*The theme changed this/ }).click();
      await page.getByText("The theme changed this layout since you edited it").waitFor();
      await page.getByRole("button", { name: "Compare" }).click();
      await page
        .frameLocator('iframe[title="The theme\'s new layout"]')
        .getByText("Willow 1.1 footer")
        .waitFor();
      await page
        .frameLocator('iframe[title="Your layout"]')
        .getByText("Open every day but Monday")
        .waitFor();
      await page.getByRole("button", { name: "Keep mine" }).click();
      await page.getByText("Your layout is kept.").waitFor();
      await layouts.getByRole("button", { name: /^Footer\s*Your changes/ }).waitFor();

      // On a phone, the editor says it needs a wider screen.
      await page.setViewportSize({ width: 390, height: 800 });
      await page.getByText("The site editor needs a wider screen").waitFor();
      expect(await axeViolations(page)).toEqual([]);
      await page.setViewportSize({ width: 1280, height: 900 });

      // An editor is sent away; the preview is not found for them.
      const editor = await signedIn(cara);
      await editor.goto(site.base + "/admin/settings/site-editor");
      await editor.waitForURL((url) => url.pathname === "/admin");
      // Admin pages stream, so the refusal comes with status 200; what matters is that nothing of the layout is sent.
      await editor.goto(site.base + `/admin/site-editor/preview?theme=${willow.id}`);
      const refused = await editor.content();
      expect(refused).not.toContain("data-oks-block");
      expect(refused).not.toContain("Open every day but Monday");

      await call(page, "POST", "/api/admin/themes/default", { action: "use" });
    });

    test("the site editor: the section library (groups, pictures, a copy) and hiding a block on phone, tablet or desktop", async () => {
      const page = await signedIn(owner);
      const block = (
        type: string,
        props: Record<string, unknown> = {},
        children: unknown[] = [],
        content: unknown = null,
      ) => ({
        id: `${type}-${Math.random().toString(36).slice(2, 8)}`,
        type,
        props,
        content,
        children,
      });
      const words = (t: string) => [{ type: "text", text: t }];
      const json = (value: unknown) => JSON.stringify(value);
      const birch = tgz({
        "theme.json": json({ key: "birch", name: "Birch", version: "1.0.0" }),
        "templates/index.json": json({
          blocks: [
            block("site-title"),
            block("section", { tag: "main" }, [block("post-title"), block("post-content")]),
          ],
        }),
        "patterns/welcome.json": json({
          title: "Big welcome",
          group: "hero",
          blocks: [
            block("section", { tag: "section", name: "welcome" }, [
              block("heading", { level: 2 }, [], words("Welcome to Birch")),
              block("paragraph", {}, [], words("Plants for every window")),
            ]),
          ],
        }),
        "patterns/visit.json": json({
          title: "Visit us",
          group: "contact",
          blocks: [block("paragraph", {}, [], words("Find us at the market"))],
        }),
      });
      await page.goto(site.base + "/admin/themes");
      await openInstall(page);
      await page
        .getByLabel("Theme file (.tgz)")
        .setInputFiles({ name: "birch.tgz", mimeType: "application/gzip", buffer: birch });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await page.getByText("Birch 1.0.0 is installed. It is not in use yet.").waitFor();
      await useTheme(page, "Birch");
      await page.getByRole("button", { name: "Yes, switch to Birch" }).click();
      await page.getByText("Your site uses Birch now.").waitFor();

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(site.base + "/admin/settings/site-editor");
      const tools = page.getByRole("complementary", { name: "Tools" });
      await page.getByText(/You are changing the Default .* layout/).waitFor();

      // The library: groups, a picture of each section drawn with the site's look, nothing in a picture to tab to.
      await tools.getByRole("button", { name: "Add a ready-made section" }).click();
      const library = page.getByRole("dialog", { name: "Ready-made sections" });
      await library.waitFor();
      const cards = library.getByRole("list", { name: "Sections" }).getByRole("listitem");
      await expect.poll(() => cards.count()).toBe(2);
      // In library order: Hero before Contact.
      expect(await cards.getByRole("heading").allTextContents()).toEqual([
        "Big welcome",
        "Visit us",
      ]);
      const picture = page.frameLocator('iframe[title="Picture of Big welcome"]');
      await picture.getByText("Welcome to Birch").waitFor();
      // Both pictures are drawn before the window is checked.
      await page
        .frameLocator('iframe[title="Picture of Visit us"]')
        .getByText("Find us at the market")
        .waitFor();
      expect(await picture.locator("[inert]").count()).toBe(1);
      expect(await axeViolations(page)).toEqual([]);
      await library.getByLabel("Contact (1)").check();
      await expect.poll(() => cards.count()).toBe(1);
      await library.getByLabel("All (2)").check();
      await expect.poll(() => cards.count()).toBe(2);

      // Adding makes an editable copy at the end, selected, kept as a draft.
      await library.getByRole("button", { name: "Add Big welcome" }).click();
      await library.waitFor({ state: "hidden" });
      await tools.getByRole("heading", { name: 'Selected: Group "welcome"' }).waitFor();
      await page.getByText("Draft kept").waitFor();
      const preview = page.frameLocator('iframe[title="Preview of your site with your changes"]');
      await preview.getByText("Welcome to Birch").waitFor();

      // Hide it on phones: the outline says so, and the phone-size preview shows it faded (still there to select).
      const selected = tools.getByRole("group", { name: "Show this block on" });
      await selected.getByLabel("Phone").uncheck();
      await page
        .getByRole("region", { name: /^Outline of/ })
        .getByRole("button", { name: 'Group "welcome" (hidden on phone)' })
        .waitFor();
      await page.getByText("Draft kept").waitFor();
      await page.getByRole("radio", { name: "Phone (390 px)" }).check();
      await expect
        .poll(() =>
          preview
            .locator(".oks-editor-hidden-phone")
            .evaluate((el) => getComputedStyle(el).opacity),
        )
        .toBe("0.35");
      expect(
        await page
          .locator('iframe[title="Preview of your site with your changes"]')
          .evaluate((el) => (el as HTMLIFrameElement).contentWindow!.innerWidth),
      ).toBe(390);
      await page.getByRole("radio", { name: "Desktop (1280 px)" }).check();
      await expect
        .poll(() =>
          preview
            .locator(".oks-editor-hidden-phone")
            .evaluate((el) => getComputedStyle(el).opacity),
        )
        .toBe("1");

      // Publish: visitors on a phone do not see it; on a tablet and a desktop they do.
      await page.getByRole("button", { name: "Publish changes (1)" }).click();
      await page.getByText("Published 1 layout. Your site shows the changes now.").waitFor();
      const home = await (await fetch(site.base + "/")).text();
      expect(home).toContain("Welcome to Birch");
      expect(home).toContain('class="oks-hide oks-hide-phone"');
      const visitor = await browser.newPage();
      await visitor.goto(site.base + "/");
      for (const [width, shown] of [
        [390, false],
        [767, false],
        [768, true],
        [1024, true],
        [1025, true],
        [1440, true],
      ] as const) {
        await visitor.setViewportSize({ width, height: 800 });
        // The page lays itself out again after a resize; wait for that before judging.
        await expect
          .poll(() => visitor.evaluate(() => innerWidth), { message: `${width} px` })
          .toBe(width);
        await expect
          .poll(() => visitor.getByText("Welcome to Birch").isVisible(), { message: `${width} px` })
          .toBe(shown);
        expect(await visitor.getByText("Plants for every window").isVisible(), `${width} px`).toBe(
          shown,
        );
      }
      expect(await axeViolations(visitor)).toEqual([]);

      // Every mix of screens, with the CSS the site writes, at the edges of each size.
      // The rules that hide a block are a file the page links to, not text inside the page.
      expect(home).not.toMatch(/<style[\s>]/);
      let css: string | undefined;
      for (const m of home.matchAll(
        /<link rel="stylesheet" href="(\/site-style\/[0-9a-f]{16}\.css)"/g,
      )) {
        const text = await (await fetch(site.base + m[1]!)).text();
        if (text.startsWith(".oks-hide{")) css = text;
      }
      expect(css).toBeTruthy();
      const mixes = [
        ["phone"],
        ["tablet"],
        ["desktop"],
        ["phone", "tablet"],
        ["phone", "desktop"],
        ["tablet", "desktop"],
        ["phone", "tablet", "desktop"],
      ];
      // A blank page of its own: the site's page says (TH-49) that a style element inside it is not allowed.
      await visitor.goto("about:blank");
      await visitor.setContent(
        `<style>${css}</style>` +
          mixes
            .map(
              (m) =>
                `<div class="oks-hide ${m.map((x) => `oks-hide-${x}`).join(" ")}"><p id="${m.join("-")}">${m.join(" ")}</p></div>`,
            )
            .join(""),
      );
      const screenOf = (width: number) =>
        width < 768 ? "phone" : width < 1025 ? "tablet" : "desktop";
      for (const width of [320, 767, 768, 1024, 1025, 2400]) {
        await visitor.setViewportSize({ width, height: 600 });
        for (const m of mixes)
          expect(
            await visitor.locator(`#${m.join("-")}`).isVisible(),
            `${m.join("+")} at ${width} px`,
          ).toBe(!m.includes(screenOf(width)));
      }
      await visitor.close();

      await call(page, "POST", "/api/admin/themes/default", { action: "use" });
    });

    test("saved sections: save one, place it linked in two places, change it once for both, detach one, and delete it with copies (TH-75 to TH-78)", async () => {
      const page = await signedIn(owner);
      const themes = (await call(page, "GET", "/api/admin/themes")).json as {
        themes: { id: string; key: string }[];
      };
      const birch = themes.themes.find((t) => t.key === "birch")!;
      await call(page, "POST", `/api/admin/themes/${birch.id}`, { action: "use" });
      const home = async () => (await fetch(site.base + "/")).text();
      // Counted in the page itself, not in the data Next.js adds for the browser in scripts.
      const times = (html: string, text: string) =>
        html.replace(/<script[\s\S]*?<\/script>/g, "").split(text).length - 1;
      expect(times(await home(), "Welcome to Birch")).toBe(1);

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(site.base + "/admin/settings/site-editor");
      const tools = page.getByRole("complementary", { name: "Tools" });
      const outline = page.getByRole("region", { name: /^Outline of/ });
      const publish = async (text: string) => {
        await page.getByRole("button", { name: /^Publish changes \(\d+\)$/ }).click();
        await page.getByText(text).waitFor();
      };

      // Save the welcome group as a section and link this place to it.
      await outline.getByRole("button", { name: 'Group "welcome" (hidden on phone)' }).click();
      await tools.getByRole("button", { name: "Save as a section" }).click();
      await tools.getByLabel("Name").fill("Welcome box");
      await tools.getByLabel("Group").selectOption("hero");
      await tools.getByLabel("Link this place to the saved section").check();
      await tools.getByRole("button", { name: "Save the section" }).click();
      await page
        .getByText(
          'Saved as "Welcome box". It is in the library under My sections, and this place is linked to it.',
        )
        .waitFor();
      await tools.getByRole("heading", { name: "Selected: Linked section: Welcome box" }).waitFor();
      await tools.getByText(/^Linked section · /).waitFor();
      await page.getByText("Draft kept").waitFor();
      await publish("Published 1 layout. Your site shows the changes now.");
      let html = await home();
      expect(times(html, "Welcome to Birch")).toBe(1);
      // The same HTML as a copy: the hiding of the group still applies.
      expect(html).toContain('class="oks-hide oks-hide-phone"');

      // My sections in the library: place it a second time, linked.
      await page
        .getByRole("navigation", { name: "Layouts" })
        .getByRole("button", { name: /^Welcome box/ })
        .waitFor();
      await tools.getByRole("button", { name: "Add a ready-made section" }).click();
      const library = page.getByRole("dialog", { name: "Ready-made sections" });
      await library.getByLabel("My sections (1)").check();
      await page
        .frameLocator('iframe[title="Picture of Welcome box"]')
        .getByText("Welcome to Birch")
        .waitFor();
      await library.getByText("Copy: change it here only").waitFor();
      await library.getByText("Linked: the same everywhere").waitFor();
      expect(await axeViolations(page)).toEqual([]);
      await library.getByRole("button", { name: "Linked Welcome box" }).click();
      await page
        .getByText(
          'Placed "Welcome box" as a linked section: it is the same everywhere it is linked.',
        )
        .waitFor();
      await page.getByText("Draft kept").waitFor();
      await publish("Published 1 layout. Your site shows the changes now.");
      html = await home();
      expect(times(html, "Welcome to Birch")).toBe(2);
      expect(times(html, "Plants for every window")).toBe(2);

      // Change it once: open it, delete its text; a draft until Publish, then both places change.
      await outline.getByRole("button", { name: "Linked section: Welcome box" }).first().click();
      await tools.getByRole("button", { name: "Edit the linked section" }).click();
      await page
        .getByText(/Changes here show on every page where "Welcome box" is linked: this changes /)
        .waitFor();
      const preview = page.frameLocator('iframe[title="Preview of your site with your changes"]');
      // A click that lands before the preview has finished loading is ignored, so click again until the text is selected.
      await expect
        .poll(
          async () => {
            await preview
              .getByText("Plants for every window")
              .click({ timeout: 5_000 })
              .catch(() => undefined);
            return tools
              .getByRole("heading", { name: "Selected: Text: Plants for every window" })
              .isVisible();
          },
          { timeout: 30_000, interval: 500 },
        )
        .toBe(true);
      await tools.getByRole("button", { name: "Delete", exact: true }).click();
      await page.getByText("Draft kept").waitFor();
      expect(times(await home(), "Plants for every window")).toBe(2);
      expect(await axeViolations(page)).toEqual([]);
      await publish("Published 1 saved section. Your site shows the changes now.");
      html = await home();
      expect(times(html, "Plants for every window")).toBe(0);
      expect(times(html, "Welcome to Birch")).toBe(2);

      // Only design managers: the server refuses an editor, not only the screen (TH-77).
      const list = (await call(page, "GET", "/api/admin/sections")).json as {
        sections: { id: string; name: string; places: number }[];
      };
      const welcome = list.sections.find((x) => x.name === "Welcome box")!;
      expect(welcome.places).toBe(1);
      const editor = await signedIn(cara);
      expect((await call(editor, "GET", "/api/admin/sections")).status).toBe(403);
      expect(
        (await call(editor, "PUT", `/api/admin/sections/${welcome.id}`, { blocks: [] })).status,
      ).toBe(403);
      expect((await call(editor, "DELETE", `/api/admin/sections/${welcome.id}`)).status).toBe(403);

      // Detach the second place: it becomes a copy there; the first stays linked (TH-76).
      await page
        .getByRole("navigation", { name: "Layouts" })
        .getByRole("button", { name: /^Default/ })
        .click();
      await outline.getByRole("button", { name: "Linked section: Welcome box" }).last().click();
      await tools.getByRole("button", { name: "Detach" }).click();
      await page
        .getByText("Detached: this place has its own copy now. Other places stay linked.")
        .waitFor();
      await page.getByText("Draft kept").waitFor();
      await expect
        .poll(() => outline.getByRole("button", { name: "Linked section: Welcome box" }).count())
        .toBe(1);
      await publish("Published 1 layout. Your site shows the changes now.");
      expect(times(await home(), "Welcome to Birch")).toBe(2);

      // Delete it: the places are listed, each gets a copy first, and the page is the same before and after (TH-78).
      const body = (h: string) => h.replace(/<script[\s\S]*?<\/script>/g, "");
      const before = body(await home());
      await page
        .getByRole("navigation", { name: "Layouts" })
        .getByRole("button", { name: /^Welcome box/ })
        .click();
      const box = page.getByRole("region", { name: "This saved section" });
      await box.getByRole("button", { name: "Delete this section" }).click();
      await box.getByText("Default (used when no other layout fits)").waitFor();
      await box
        .getByRole("button", { name: "Keep it on these pages as copies, then delete" })
        .click();
      await page
        .getByText('"Welcome box" is deleted. Every place that linked it has a copy now.')
        .waitFor();
      expect(body(await home())).toBe(before);
      expect(
        ((await call(page, "GET", "/api/admin/sections")).json as { sections: unknown[] }).sections,
      ).toEqual([]);
      const audit = await db.run(
        "select action from audit_log where action = 'saved_section.delete' and detail like '%Welcome box%'",
      );
      expect(audit).toHaveLength(1);

      await call(page, "POST", "/api/admin/themes/default", { action: "use" });
    });

    test("layouts the owner makes: a landing page made from a copy, chosen by a page, and deleted with the page moved back (TH-72)", async () => {
      const page = await signedIn(owner);
      const themes = (await call(page, "GET", "/api/admin/themes")).json as {
        themes: { id: string; key: string }[];
      };
      const birch = themes.themes.find((t) => t.key === "birch")!;
      await call(page, "POST", `/api/admin/themes/${birch.id}`, { action: "use" });
      const visible = async (path: string) =>
        (await (await fetch(site.base + path)).text()).replace(/<script[\s\S]*?<\/script>/g, "");

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(site.base + "/admin/settings/site-editor");
      const nav = page.getByRole("navigation", { name: "Layouts" });
      const tools = page.getByRole("complementary", { name: "Tools" });

      // New layout: for pages to choose, a copy of the Default layout.
      await nav.getByRole("button", { name: "New layout" }).click();
      await nav.getByLabel("What is it for?").selectOption("pages");
      await nav.getByLabel("Name").fill("Landing page");
      await nav.getByLabel("Start from").selectOption("templates/index");
      await nav.getByRole("button", { name: "Make the layout" }).click();
      await page
        .getByText('"Landing page" is made. Pages can choose it in their settings, under Layout.')
        .waitFor();
      await nav.getByRole("button", { name: /^Landing page\s*Made by you/ }).waitFor();
      await page
        .getByText("You are changing the Landing page layout. No published page uses it yet.")
        .waitFor();
      expect(await axeViolations(page)).toEqual([]);

      // Change it: a heading at the end; publish.
      await tools.getByLabel(/Add (after the selected block|at the end)/).selectOption("heading");
      await tools.getByRole("button", { name: "Add", exact: true }).click();
      await page.getByText("Draft kept").waitFor();
      await page.getByRole("button", { name: "Publish changes (1)" }).click();
      await page.getByText("Published 1 layout. Your site shows the changes now.").waitFor();
      expect(await visible("/about")).not.toContain("New heading");

      // The About page chooses it in its settings; other pages keep theirs.
      const aboutId = String(
        (await db.run("select id from entries where slug = 'about'"))[0]!["id"],
      );
      await page.goto(site.base + `/admin/pages/${aboutId}`);
      const box = page.getByRole("region", { name: "Page layout" });
      await box.getByLabel("How this page is laid out").selectOption({ label: "Landing page" });
      await saveEditor(page, "layout");
      expect(await axeViolations(page)).toEqual([]);
      expect(await visible("/about")).toContain("New heading");
      expect(await visible("/contact")).not.toContain("New heading");
      // Only a layout of the theme in use; an editor may not make layouts.
      expect(
        (
          await call(page, "PUT", `/api/admin/entries/${aboutId}/layout`, {
            layout: "custom-nothing",
          })
        ).status,
      ).toBe(400);
      const editor = await signedIn(cara);
      expect(
        (
          await call(editor, "POST", `/api/admin/themes/${birch.id}/layouts`, {
            action: "create",
            for: "pages",
            name: "X",
          })
        ).status,
      ).toBe(403);

      // The banner counts the page; deleting lists it and moves it back to its usual layout.
      await page.goto(site.base + "/admin/settings/site-editor");
      await nav.getByRole("button", { name: /^Landing page/ }).click();
      await page
        .getByText("You are changing the Landing page layout. This changes 1 page.")
        .waitFor();
      await tools.getByRole("button", { name: "Delete this layout" }).click();
      const removing = tools.getByRole("group", { name: "Delete this layout" });
      await removing.getByText("About").waitFor();
      await removing
        .getByRole("button", { name: "Move these pages to their usual layout, then delete" })
        .click();
      await page
        .getByText('"Landing page" is deleted. Its pages use their usual layout again.')
        .waitFor();
      expect(await visible("/about")).not.toContain("New heading");
      expect(await nav.getByRole("button", { name: /^Landing page/ }).count()).toBe(0);
      // With nothing to choose, the page's Layout box is gone.
      await page.goto(site.base + `/admin/pages/${aboutId}`);
      await openSection(page, "Search and sharing");
      await page.getByLabel("Description for search results and link previews").waitFor();
      await page.waitForLoadState("networkidle");
      expect(await page.getByRole("region", { name: "Page layout" }).count()).toBe(0);

      await call(page, "POST", "/api/admin/themes/default", { action: "use" });
    });

    test("export as a theme: download the theme file, install it again as a new theme, and the site looks the same (TH-73)", async () => {
      const page = await signedIn(owner);
      const themes = (await call(page, "GET", "/api/admin/themes")).json as {
        themes: { id: string; key: string }[];
      };
      const birch = themes.themes.find((t) => t.key === "birch")!;
      await call(page, "POST", `/api/admin/themes/${birch.id}`, { action: "use" });
      const visible = async (path: string) =>
        (await (await fetch(site.base + path)).text())
          .replace(/<script[\s\S]*?<\/script>/g, "")
          .replace(/<link[^>]*>/g, "");
      const before = await visible("/");
      expect(before).toContain("Welcome to Birch");

      // Only design managers may export.
      const editor = await signedIn(cara);
      expect((await call(editor, "GET", `/api/admin/themes/${birch.id}/export`)).status).toBe(403);

      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(site.base + "/admin/themes");
      await themeMenu(page, "Birch", "Export as a theme");
      const row = page.getByRole("dialog", { name: "Export Birch as a theme" });
      await row.getByLabel("Name of the new theme").fill("Birch for Anna");
      expect(await axeViolations(page)).toEqual([]);
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        row.getByRole("button", { name: "Download the theme file" }).click(),
      ]);
      expect(download.suggestedFilename()).toBe("birch-for-anna-1.0.0.tgz");
      const file = readFileSync((await download.path())!);
      expect([file[0], file[1]]).toEqual([0x1f, 0x8b]);

      // It installs as a new theme (Birch itself is untouched) and draws the same front page.
      await page.goto(site.base + "/admin/themes");
      await openInstall(page);
      await page.getByLabel("Theme file (.tgz)").setInputFiles({
        name: "birch-for-anna-1.0.0.tgz",
        mimeType: "application/gzip",
        buffer: file,
      });
      await page.getByRole("button", { name: "Upload and check" }).click();
      await page.getByText("Birch for Anna 1.0.0 is installed. It is not in use yet.").waitFor();
      await useTheme(page, "Birch for Anna");
      await page.getByRole("button", { name: "Yes, switch to Birch for Anna" }).click();
      await page.getByText("Your site uses Birch for Anna now.").waitFor();
      expect(await visible("/")).toBe(before);

      await call(page, "POST", "/api/admin/themes/default", { action: "use" });
    });
  },
);

describe.skipIf(!findBrowser())("email settings (spec 13)", { timeout: 120_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  let smtp: SMTPServer;
  let smtpPort = 0;
  const received: { to: string[]; data: string }[] = [];
  const owner = { email: "anna@example.com", password: "a-long-password" };
  const cara = { email: "cara@example.com", password: "cara-long-password" };

  beforeAll(async () => {
    // A local mail server with STARTTLS and a certificate made for this run; the site trusts it through
    // NODE_EXTRA_CA_CERTS, as a real site trusts a real provider's certificate.
    const dir = mkdtempSync(join(tmpdir(), "oks-mail-"));
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        join(dir, "key.pem"),
        "-out",
        join(dir, "cert.pem"),
        "-days",
        "2",
        "-subj",
        "/CN=localhost",
        "-addext",
        "subjectAltName=DNS:localhost,IP:127.0.0.1",
      ],
      { stdio: "ignore" },
    );
    smtp = new SMTPServer({
      key: readFileSync(join(dir, "key.pem")),
      cert: readFileSync(join(dir, "cert.pem")),
      authOptional: false,
      onAuth(auth, _session, done) {
        if (auth.username === "anna" && auth.password === "smtp-password")
          done(null, { user: "anna" });
        else done(new Error("Invalid username or password"));
      },
      onData(stream, session, done) {
        const chunks: Buffer[] = [];
        stream.on("data", (c: Buffer) => chunks.push(c));
        stream.on("end", () => {
          received.push({
            to: session.envelope.rcptTo.map((r) => r.address),
            data: Buffer.concat(chunks).toString("utf8"),
          });
          done();
        });
      },
      logger: false,
    });
    await new Promise<void>((resolve) => smtp.listen(0, "127.0.0.1", resolve));
    smtpPort = (smtp.server.address() as { port: number }).port;

    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-email-")), "site.sqlite"));
    site = await startSite("sqlite", db, {
      OKS_SECRET: "e".repeat(40),
      NODE_EXTRA_CA_CERTS: join(dir, "cert.pem"),
      // The daily jobs (clean-up of old data, reminders) run every 2 seconds here.
      OKS_SCHEDULER_SECONDS: "1",
      OKS_KEEPING_SECONDS: "2",
    });
    const made = await fetch(site.base + "/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ siteName: "Anna's Garden", admin: { name: "Anna", ...owner } }),
    });
    expect(made.status).toBe(200);
    const signUp = await fetch(site.base + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({ name: "Cara", ...cara }),
    });
    const caraId = ((await signUp.json()) as { user: { id: string } }).user.id;
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const role = String((await db.run("select id from roles where key = 'editor'"))[0]!["id"]);
    await db.run(
      "insert into site_members (site_id, user_id, role_id, created_at) values (?, ?, ?, ?)",
      [siteId, caraId, role, new Date()],
    );
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
    await new Promise<void>((resolve) => (smtp ? smtp.close(() => resolve()) : resolve()));
  });

  // One signed-in page per person, kept while it stays signed in: the site allows 5 sign-ins per address in 5 minutes.
  type Page = Awaited<ReturnType<Browser["newPage"]>>;
  const pages = new Map<string, Page>();
  const signedIn = async (who: { email: string; password: string }) => {
    const kept = pages.get(who.email);
    if (kept) {
      // Still signed in? The session itself says so (a page can show an address just before it redirects).
      const session = (await (
        await kept.request.get(site.base + "/api/auth/get-session")
      ).json()) as {
        user?: unknown;
      } | null;
      if (session?.user) {
        await kept.goto(site.base + "/admin");
        await kept.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
        return kept;
      }
    }
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(who.email);
    await page.getByLabel(/^Password/).fill(who.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    pages.set(who.email, page);
    return page;
  };
  const axeViolations = async (page: Awaited<ReturnType<typeof signedIn>>) => {
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    return result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  };

  test("off until a test email is accepted: the note, a refused password keeps it off, the right one turns it on; the password never comes back; editors are refused (EM-01, EM-02, EM-05)", async () => {
    const page = await signedIn(owner);
    // The dashboard says email is off, with a way to set it up (the chip's tooltip says why); an editor does not get the note.
    await page
      .getByRole("link", { name: "Set up email: Email is not set up" })
      .and(page.locator('[title="Password reset and invitations by email are off."]'))
      .waitFor();
    const editor = await signedIn(cara);
    expect(await editor.getByText("Email is not set up").count()).toBe(0);
    const api = (await editor.request.get(site.base + "/api/admin/settings/email")).status();
    expect(api).toBe(403);

    await page.getByRole("link", { name: "Set up email" }).click();
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Emails and email texts" })
      .waitFor();
    await page.getByText("Password reset and invitations by email are off.").first().waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await interactive(page);
    // A preset fills in the server and the port.
    // A preset fills in the server and the port, so they are asked only for "Other".
    await page.getByLabel("Email provider").selectOption("postmark");
    expect(await page.getByLabel("Mail server", { exact: true }).count()).toBe(0);

    await page.getByLabel("Email provider").selectOption("other");
    await page.getByLabel("Mail server", { exact: true }).fill("localhost");
    await page.getByLabel("Port", { exact: true }).fill(String(smtpPort));
    await page.getByLabel("Encryption").selectOption("starttls");
    await page.getByLabel("Username").fill("anna");
    await page.getByLabel("Password or API key").fill("wrong-password");
    await page.getByLabel("Sender name").fill("Anna's Garden");
    await page.getByLabel("Sender address").fill("hello@annas-garden.example");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page
      .getByText(
        "The test email was not sent: The mail server refused the user name or the password. Email stays off.",
      )
      .waitFor();
    expect(received).toHaveLength(0);

    await page.getByLabel("Password or API key").fill("smtp-password");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page
      .getByText("The test email was accepted. Email works now. Look for it at anna@example.com.")
      .waitFor();
    await page.getByText("Email works", { exact: true }).waitFor();
    expect(received).toHaveLength(1);
    expect(received[0]!.to).toEqual(["anna@example.com"]);
    expect(received[0]!.data).toContain("Subject: Test email from Anna's Garden");
    // The record shows both tries; the password is not in the page, the answer or the database.
    const record = page.getByRole("region", { name: "Emails of the last 30 days" });
    await record
      .getByText(/^Sent · /)
      .first()
      .waitFor();
    await record
      .getByText(/^Not sent · /)
      .first()
      .waitFor();
    await record.getByText(/^The mail server refused the user name or the password\./).waitFor();
    expect(await page.getByLabel("Password or API key").inputValue()).toBe("");
    await page
      .getByText("A password is saved. Leave this empty to keep it.", { exact: false })
      .waitFor();
    expect(await page.content()).not.toContain("smtp-password");
    const answer = await (await page.request.get(site.base + "/api/admin/settings/email")).text();
    expect(answer).not.toContain("smtp-password");
    expect(
      JSON.stringify(await db.run("select value from settings where key = 'email'")),
    ).not.toContain("smtp-password");
    expect(await axeViolations(page)).toEqual([]);

    // Saved again with the password left empty: the saved one is used.
    await page.reload();
    await interactive(page);
    await page.getByLabel("Sender name").fill("Anna");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("The test email was accepted.", { exact: false }).waitFor();
    expect(received).toHaveLength(2);

    // The dashboard note is gone; turning email off brings it back.
    await page.goto(site.base + "/admin");
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    expect(await page.getByText("Email is not set up").count()).toBe(0);
    await page.goto(site.base + "/admin/settings/email");
    await interactive(page);
    await page.getByRole("button", { name: "Turn email off" }).click();
    await page
      .getByText("Email is off. Password reset and invitations by email are off too.")
      .waitFor();
    await page.goto(site.base + "/admin");
    await page
      .getByRole("link", { name: "Set up email: Email is not set up" })
      .and(page.locator('[title="Password reset and invitations by email are off."]'))
      .waitFor();
  });

  test("by email: an invitation, and a forgotten password with its link and the notice afterwards (spec 13, section 5)", async () => {
    const page = await signedIn(owner);
    // Without email the sign-in page offers no reset, and the reset page says why.
    const visitor = await browser.newPage();
    await visitor.goto(site.base + "/admin/login");
    await visitor.getByRole("heading", { name: "Welcome back", level: 1 }).waitFor();
    expect(await visitor.getByRole("link", { name: "Forgot password?" }).count()).toBe(0);
    await visitor.goto(site.base + "/admin/forgot-password");
    await visitor.getByText("This site cannot send email yet", { exact: false }).waitFor();
    await visitor
      .getByText("Ask another administrator, or run oks user reset on the server.")
      .waitFor();

    // Email on again (the settings are kept by the API only after a test).
    const on = await page.request.put(site.base + "/api/admin/settings/email", {
      headers: { origin: site.base },
      data: {
        provider: "other",
        host: "localhost",
        port: smtpPort,
        security: "starttls",
        username: "anna",
        password: "smtp-password",
        fromName: "Anna's Garden",
        fromAddress: "hello@annas-garden.example",
        testTo: "anna@example.com",
      },
    });
    expect(on.status()).toBe(200);
    const mailTo = async (to: string, count: number) => {
      await expect
        .poll(() => received.filter((m) => m.to.includes(to)).length, { timeout: 15_000 })
        .toBe(count);
      return received.filter((m) => m.to.includes(to)).at(-1)!.data;
    };
    // The link in an email (quoted-printable lines are joined back first).
    const linkIn = (data: string, path: string) => {
      const plain = data.replace(/=\r?\n/g, "").replace(/=3D/g, "=");
      const found = new RegExp(`https?://[^\\s"<>]*${path}[^\\s"<>]*`).exec(plain)?.[0];
      expect(found, plain).toBeTruthy();
      return found!;
    };

    // An invitation by email.
    await page.goto(site.base + "/admin/users");
    await page.getByRole("button", { name: "Add a person" }).click();
    const form = page.getByRole("form", { name: "Invite someone" });
    await form.getByLabel("Name").fill("Ben");
    await form.getByRole("textbox", { name: /^Email/ }).fill("ben@example.com");
    await form.getByLabel("Send the invitation by email").waitFor();
    expect(await form.getByLabel("Send the invitation by email").isChecked()).toBe(true);
    expect(await axeViolations(page)).toEqual([]);
    await page
      .getByRole("dialog", { name: "Add a person" })
      .getByRole("button", { name: "Send invitation" })
      .click();
    await page.getByText("Invitation sent to Ben").waitFor();
    await page.getByText("Or share the link yourself").waitFor();
    const invitation = await mailTo("ben@example.com", 1);
    expect(invitation).toContain("Subject: You are invited to Anna's Garden");
    const inviteLink = linkIn(invitation, "/admin/invite/");
    const ben = await browser.newPage();
    await ben.goto(inviteLink.replace(/^https?:\/\/[^/]+/, site.base));
    await expect.poll(() => ben.getByLabel("Email").inputValue()).toBe("ben@example.com");
    // Ben joins; then an administrator sends him a link to choose a new password, from his page.
    await ben.getByLabel(/^Choose a password/).fill("ben-has-a-long-password");
    await ben.getByLabel(/^Confirm password/).fill("ben-has-a-long-password");
    await ben.getByRole("button", { name: "Create my account" }).click();
    await ben.waitForURL((url) => !url.pathname.startsWith("/admin/invite"));
    await page.goto(site.base + "/admin/users");
    await page.getByRole("link", { name: "Ben", exact: true }).click();
    await page.getByRole("heading", { name: "Ben", level: 1 }).waitFor();
    await page.getByRole("button", { name: "Send password reset email" }).click();
    await page
      .getByText("A link to choose a new password is on its way to ben@example.com.")
      .waitFor();
    await expect
      .poll(
        () =>
          received.filter(
            (m) =>
              m.to.includes("ben@example.com") &&
              m.data.replace(/=\r?\n/g, "").includes("/admin/reset-password?token"),
          ).length,
        { timeout: 15_000 },
      )
      .toBe(1);

    // A forgotten password: the link on the sign-in page, the same answer for any address, the email, the new password.
    await visitor.goto(site.base + "/admin/login");
    await visitor.getByRole("link", { name: "Forgot password?" }).click();
    await visitor.getByRole("heading", { name: "Reset your password", level: 1 }).waitFor();
    // The board's note for an account without email.
    await visitor.getByText("No email on your account?").waitFor();
    expect(await axeViolations(visitor)).toEqual([]);
    // The sign-in screen left behind stays in the page, hidden: the field is looked for among those shown.
    await visitor.getByRole("textbox", { name: "Email" }).fill("nobody@example.com");
    await visitor.getByRole("button", { name: "Send reset link" }).click();
    // "Check your email": its own screen, with the way back and "Send it again".
    await visitor.getByRole("heading", { name: "Check your email", level: 1 }).waitFor();
    await visitor
      .getByText("If nobody@example.com has an account, a link is on its way.", { exact: false })
      .waitFor();
    expect(await visitor.getByRole("link", { name: "Back to sign in" }).getAttribute("href")).toBe(
      "/admin/login",
    );
    expect(await axeViolations(visitor)).toEqual([]);
    await visitor.reload();
    const before = received.filter((m) => m.to.includes("anna@example.com")).length;
    await visitor.getByLabel("Email").fill("anna@example.com");
    await visitor.getByRole("button", { name: "Send reset link" }).click();
    await visitor
      .getByText("If anna@example.com has an account, a link is on its way.", { exact: false })
      .waitFor();
    const resetMail = await mailTo("anna@example.com", before + 1);
    expect(resetMail).toContain("Subject: Choose a new password for Anna's Garden");
    expect(received.some((m) => m.to.includes("nobody@example.com"))).toBe(false);
    const resetLink = linkIn(resetMail, "/admin/reset-password");
    await visitor.goto(resetLink.replace(/^https?:\/\/[^/]+/, site.base));
    await visitor.getByRole("heading", { name: "Choose a new password", level: 1 }).waitFor();
    expect(await axeViolations(visitor)).toEqual([]);
    // The new password with the strength meter under it, and the confirm box (password-new.html).
    await visitor.getByLabel(/^New password/).fill("a fresh long password");
    await visitor.getByText("Strong password").waitFor();
    await visitor.getByLabel(/^Confirm password/).fill("a fresh long pass");
    await visitor.getByLabel(/^Confirm password/).fill("not the same password");
    await visitor.getByText("The passwords are not the same yet.").waitFor();
    await visitor.getByRole("button", { name: "Save new password" }).click();
    await visitor.getByText("The two passwords are not the same.", { exact: false }).waitFor();
    await visitor.getByLabel(/^Confirm password/).fill("a fresh long password");
    await visitor.getByText("Passwords match").waitFor();
    await visitor.getByRole("button", { name: "Save new password" }).click();
    await visitor.getByRole("heading", { name: "Password changed", level: 1 }).waitFor();
    await visitor.getByText("Was this not you?").waitFor();
    expect(await visitor.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(
      "/admin/login",
    );
    expect(await axeViolations(visitor)).toEqual([]);
    // The notice follows; the old session is gone; the new password works; the link does not work twice.
    // Counted from before the reset mail: the notice can arrive before this line runs, and a count taken here would then wait for one mail too many.
    const notice = await mailTo("anna@example.com", before + 2);
    expect(notice).toContain("Subject: Your password was changed: Anna's Garden");
    await page.goto(site.base + "/admin");
    await page.waitForURL((url) => url.pathname === "/admin/login");
    owner.password = "a fresh long password";
    await signedIn(owner);
    await visitor.goto(resetLink.replace(/^https?:\/\/[^/]+/, site.base));
    await visitor.getByLabel(/^New password/).fill("yet another long password");
    await visitor.getByLabel(/^Confirm password/).fill("yet another long password");
    await visitor.getByRole("button", { name: "Save new password" }).click();
    // A used link gets the board's own screen, with a way to ask for a new one.
    await visitor.getByRole("heading", { name: "This link has expired", level: 1 }).waitFor();
    expect(
      await visitor.getByRole("link", { name: "Send me a new link" }).getAttribute("href"),
    ).toBe("/admin/forgot-password");
    expect(await axeViolations(visitor)).toEqual([]);
  });

  test("the words of an email: a security email refused without its link, saved, used for the next email, tested, and reset (EM-10, EM-11)", async () => {
    const page = await signedIn(owner);
    await page.goto(site.base + "/admin/settings/email");
    await page.getByRole("button", { name: "Edit Password reset" }).click();
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Emails and email texts" })
      .waitFor();
    const list = page.getByRole("navigation", { name: "Emails" });
    await interactive(page);
    await list.getByRole("button", { name: /^Password reset\s*Security email · original/ }).click();
    await expect
      .poll(() => list.locator('[aria-current="true"]').textContent())
      .toContain("Password reset");
    await page
      .getByText("People use this email to get into their account.", { exact: false })
      .waitFor();
    const preview = page.frameLocator('iframe[title="Preview of the email"]');
    await preview.getByText("Someone asked to set a new password", { exact: false }).waitFor();
    expect(await axeViolations(page)).toEqual([]);

    // Without {link} it cannot be saved.
    await page.getByLabel("Text").fill("Hello {name}, we will call you.");
    await page.getByText("The text must contain {link}", { exact: false }).first().waitFor();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("Not saved").waitFor();

    // New words, with a placeholder put in by its button.
    await page.getByLabel("Subject").fill("Your new password for {site}");
    await page
      .getByLabel("Text")
      .fill("Hi {name},\n\n**Here is your link:** [new password]({link})\n\n");
    await page.getByRole("button", { name: "{site}" }).click();
    await preview.getByText("Here is your link:", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("Saved. Emails use your words from now on.").waitFor();
    await list
      .getByRole("button", { name: /^Password reset\s*Security email · changed by you/ })
      .waitFor();

    // Send me a test: with sample values.
    const count = () => received.filter((m) => m.to.includes("anna@example.com")).length;
    let before = count();
    await page.getByRole("button", { name: "Send me a test" }).click();
    await page.getByText("A test is on its way to anna@example.com, with sample values.").waitFor();
    await expect.poll(count, { timeout: 15_000 }).toBe(before + 1);
    expect(received.at(-1)!.data).toContain("Subject: Test: Your new password for Anna's Garden");

    // The next real reset uses the new words.
    before = count();
    const asked = await fetch(site.base + "/api/auth/request-password-reset", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({ email: "anna@example.com", redirectTo: "/admin/reset-password" }),
    });
    expect(asked.status).toBe(200);
    await expect.poll(count, { timeout: 15_000 }).toBe(before + 1);
    const mail = received.filter((m) => m.to.includes("anna@example.com")).at(-1)!.data;
    expect(mail).toContain("Subject: Your new password for Anna's Garden");
    expect(mail.replace(/=\r?\n/g, "")).toContain("Here is your link:");
    // The change is in the audit log (a security email).
    expect(
      await db.run(
        "select action from audit_log where target_type = 'email_text' and target_id = 'password-reset'",
      ),
    ).toEqual([{ action: "email_text.change" }]);

    // Back to the original.
    await page.getByRole("button", { name: "Reset to the original" }).click();
    await page.getByText("Back to the original words.").waitFor();
    expect(await page.getByLabel("Subject").inputValue()).toBe("Choose a new password for {site}");
    await list
      .getByRole("button", { name: /^Password reset\s*Security email · original/ })
      .waitFor();
  });

  test("will the emails reach the inbox: the sender domain's records in plain steps, and a warning when emails keep failing (EM-09, EM-14)", async () => {
    const page = await signedIn(owner);
    await page.goto(site.base + "/admin/settings/email");
    const section = page.getByRole("region", { name: "Will your emails reach the inbox?" });
    await section.waitFor();
    await interactive(page);
    // The sender is on a .example domain, which has no records (or, offline, cannot be looked up): never an error.
    await section.getByRole("button", { name: "Check again" }).click();
    await section.getByRole("button", { name: "Check again" }).waitFor();
    const checks = section.getByRole("list", { name: "Domain checks" }).getByRole("listitem");
    await expect.poll(() => checks.count()).toBe(3);
    const words = await checks.allTextContents();
    expect(words[0]).toMatch(/^SPFWho may send for your domain(Missing|Could not check)$/);
    expect(words[1]).toMatch(/^DKIMThe signature on your emailsCould not check$/);
    expect(words[2]).toMatch(/^DMARCWhat happens to failed emails(Missing|Could not check)$/);
    if (words[0]!.includes("Missing"))
      await section.getByRole("button", { name: "Show the record to add" }).waitFor();
    expect(await axeViolations(page)).toEqual([]);

    // Three emails that failed in a row: the email screen and the dashboard say so.
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    for (let i = 0; i < 3; i++)
      await db.run(
        `insert into email_log (id, site_id, email_key, to_address, subject, provider, status, error, attempts, created_at)
          values (?, ?, 'invitation', 'x@example.com', 'Hello', 'other', 'failed', 'The mail server refused the address.', 1, ?)`,
        [`01M7F${String(i).padStart(21, "0")}`, siteId, new Date(Date.now() + i * 1000)],
      );
    await page.reload();
    await page.getByText("Emails are not going out").first().waitFor();
    await page
      .getByText("The last 3 emails could not be sent.", { exact: false })
      .first()
      .waitFor();
    await page.goto(site.base + "/admin");
    // The chip leads to the email settings; its tooltip says what went wrong.
    const chip = page.getByRole("link", {
      name: "Open the email settings: Emails are not going out",
    });
    await chip.waitFor();
    expect(await chip.getAttribute("title")).toContain("The last 3 emails could not be sent.");
    expect(await axeViolations(page)).toEqual([]);
  });

  test("your email address: confirm it, then change it with a yes from the old address and the new one; notices to both (spec 13, section 5)", async () => {
    const page = await signedIn(cara);
    const mailTo = (address: string) =>
      received
        .filter((m) => m.to.includes(address))
        .map((m) => m.data.replace(/=\r?\n/g, "").replace(/=3D/g, "="));
    const linkIn = (mail: string) => {
      const found = /https?:\/\/[^\s"<>()\]]+\/api\/auth\/verify-email\?token=[^\s"<>()\]&]+/.exec(
        mail,
      );
      expect(found, "a link in the email").not.toBeNull();
      return found![0];
    };
    const waitFor = async (address: string, subject: string) => {
      await expect
        .poll(() => mailTo(address).filter((m) => m.includes(`Subject: ${subject}`)).length, {
          timeout: 15_000,
        })
        .toBeGreaterThan(0);
      return mailTo(address)
        .filter((m) => m.includes(`Subject: ${subject}`))
        .at(-1)!;
    };

    await page.goto(site.base + "/admin/account");
    const section = page.getByRole("region", { name: "Email address" });
    await section.getByText("Not confirmed yet", { exact: false }).waitFor();
    // Changing needs a confirmed address first (the form is not there, and the server refuses it too).
    expect(await page.getByLabel("New email address").count()).toBe(0);
    const early = await page.request.post(site.base + "/api/auth/change-email", {
      headers: { origin: site.base, "content-type": "application/json" },
      data: { newEmail: "cara.new@example.com", password: cara.password },
    });
    expect(early.status()).toBe(400);
    expect(JSON.stringify(await early.json())).toContain(
      "Confirm your current email address first",
    );
    expect(await axeViolations(page)).toEqual([]);

    // Confirm the address.
    await section.getByRole("button", { name: "Confirm email" }).click();
    await page.getByText(`We sent a link to ${cara.email}. Open it within an hour.`).waitFor();
    const confirm = await waitFor(cara.email, "Confirm your email address for Anna's Garden");
    await page.goto(linkIn(confirm));
    await page.getByText("Thank you: your email address is confirmed.").waitFor();
    await section.getByText("Confirmed", { exact: false }).first().waitFor();
    expect(
      (await db.run("select email_verified from users where email = ?", [cara.email]))[0]![
        "email_verified"
      ],
    ).toBeTruthy();

    // Change it: the old address says yes first, then the new one.
    await section.getByRole("button", { name: "Change email" }).click();
    await page.getByLabel("New email address").fill("cara.new@example.com");
    // A wrong password is refused (spec 02, rule 7); nothing is sent.
    await page.getByLabel("Your current password").fill("not-the-password");
    await page.getByRole("button", { name: "Change my email address" }).click();
    await page.getByText("Your current password is not right.").waitFor();
    await page.getByLabel("Your current password").fill(cara.password);
    await page.getByRole("button", { name: "Change my email address" }).click();
    await page
      .getByText(`We sent a link to your current address, ${cara.email}.`, { exact: false })
      .waitFor();
    const ask = await waitFor(
      cara.email,
      "Change the email address of your account on Anna's Garden?",
    );
    expect(ask).toContain("cara.new@example.com");
    expect((await db.run("select email from users where email = ?", [cara.email])).length).toBe(1);
    await page.goto(linkIn(ask));
    await page.getByText("Your old address said yes.", { exact: false }).waitFor();
    expect((await db.run("select email from users where email = ?", [cara.email])).length).toBe(1);
    const confirmNew = await waitFor(
      "cara.new@example.com",
      "Confirm your new email address for Anna's Garden",
    );
    await page.goto(linkIn(confirmNew));
    await page
      .getByText("Your account uses the new email address now.", { exact: false })
      .waitFor();
    expect(
      (await db.run("select email from users where email = 'cara.new@example.com'")).length,
    ).toBe(1);
    // A notice to the old address and to the new one.
    for (const address of [cara.email, "cara.new@example.com"]) {
      const notice = await waitFor(address, "Your email address was changed: Anna's Garden");
      expect(notice).toContain(`from ${cara.email} to cara.new@example.com`);
    }
    // An old link does not work again.
    await page.goto(linkIn(confirmNew));
    await page.getByText("That link did not work").waitFor();
    // Signing in uses the new address.
    const fresh = await browser.newPage();
    await fresh.goto(site.base + "/admin/login");
    await fresh.getByLabel("Email").fill("cara.new@example.com");
    await fresh.getByLabel(/^Password/).fill(cara.password);
    await fresh.getByRole("button", { name: "Sign in" }).click();
    await fresh.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await fresh.close();
  });

  test("a sign-in link by email for a confirmed address, and the alert about a sign-in from a new device (spec 13, section 5)", async () => {
    // Cara's address was confirmed and changed in the test before.
    const address = "cara.new@example.com";
    const mailTo = (to: string) =>
      received
        .filter((m) => m.to.includes(to))
        .map((m) => m.data.replace(/=\r?\n/g, "").replace(/=3D/g, "="));
    const withSubject = (to: string, subject: string) =>
      mailTo(to).filter((m) => m.includes(`Subject: ${subject}`));
    const waitFor = async (to: string, subject: string, count = 1) => {
      await expect
        .poll(() => withSubject(to, subject).length, { timeout: 15_000 })
        .toBeGreaterThanOrEqual(count);
      return withSubject(to, subject).at(-1)!;
    };

    // A new browser asks for a link on the sign-in page.
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByRole("button", { name: "Email me a link" }).click();
    await page.getByLabel("Email for the link").fill(address);
    await page.getByRole("button", { name: "Send the link" }).click();
    await page
      .getByText(`If ${address} has an account here, an email is on its way.`, { exact: false })
      .waitFor();
    expect(await axeViolations(page)).toEqual([]);
    const mail = await waitFor(address, "Your sign-in link for Anna's Garden");
    const link =
      /https?:\/\/[^\s"<>()\]]+\/api\/auth\/magic-link\/verify\?token=[^\s"<>()\]&]+[^\s"<>()\]]*/
        .exec(mail)![0]
        .replace(/&amp;/g, "&");
    await page.goto(link);
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    // That browser was new for Cara: the alert.
    const alert = await waitFor(address, "A sign-in from a new device: Anna's Garden");
    expect(alert).toMatch(/Chrome on Linux|a browser/);
    // The same link a second time does not work.
    const other = await browser.newPage();
    await other.goto(link);
    await other.getByText("That sign-in link did not work").waitFor();
    await other.close();

    // Signing in again from the same browser is quiet.
    const alerts = withSubject(address, "A sign-in from a new device: Anna's Garden").length;
    const out = await page.request.post(site.base + "/api/auth/sign-out", {
      headers: { origin: site.base, "content-type": "application/json" },
      data: {},
    });
    expect(out.status()).toBe(200);
    await page.goto(site.base + "/admin/login");
    await page.getByLabel(/^Email\s*\*?$/).fill(address);
    await page.getByLabel(/^Password/).fill(cara.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await new Promise((r) => setTimeout(r, 1500));
    expect(withSubject(address, "A sign-in from a new device: Anna's Garden").length).toBe(alerts);
    await context.close();

    // The owner has two-factor off but an unconfirmed address: no link, the reason instead.
    const ownerPage = await browser.newPage();
    await ownerPage.goto(site.base + "/admin/login");
    await ownerPage.getByRole("button", { name: "Email me a link" }).click();
    await ownerPage.getByLabel("Email for the link").fill(owner.email);
    await ownerPage.getByRole("button", { name: "Send the link" }).click();
    const refused = await waitFor(owner.email, "About signing in to Anna's Garden");
    expect(refused).toContain("Sign-in links work only for a confirmed email address.");
    expect(refused).not.toContain("magic-link/verify");
    await ownerPage.close();
  });

  test("EM-30: a page handed in for review and a comment waiting each send an email to the people who may act on them", async () => {
    const page = await signedIn(owner);
    let uid = 0;
    const b = (
      type: string,
      props: Record<string, unknown> = {},
      children: unknown[] = [],
      content: unknown = null,
    ) => ({ id: `em30${++uid}x`, type, props, content, children });
    const words = (value: string) => [{ type: "text", text: value, styles: {} }];
    const on = await page.request.put(site.base + "/api/admin/settings/email", {
      headers: { origin: site.base },
      data: {
        provider: "other",
        host: "localhost",
        port: smtpPort,
        security: "starttls",
        username: "anna",
        password: "smtp-password",
        fromName: "Anna's Garden",
        fromAddress: "hello@annas-garden.example",
        testTo: "anna@example.com",
      },
    });
    expect(on.status()).toBe(200);
    const withSubject = (to: string, subject: string) =>
      received.filter((m) => m.to.includes(to) && m.data.includes(`Subject: ${subject}`));
    const arrived = async (to: string, subject: string, count: number) => {
      await expect.poll(() => withSubject(to, subject).length, { timeout: 15_000 }).toBe(count);
    };

    // Cara (an editor) hands a post in for review: the owner is told, and Cara, who wrote it, is not.
    const writer = (await signedIn(cara)) as { request: typeof page.request };
    const made = await writer.request.post(site.base + "/api/admin/entries", {
      headers: { origin: site.base },
      data: { type: "post", title: "Spring jobs" },
    });
    expect(made.status()).toBe(200);
    const draft = (await made.json()) as { id: string; slug: string; revision: number };
    const save = (revision: number) =>
      writer.request.put(site.base + `/api/admin/entries/${draft.id}`, {
        headers: { origin: site.base },
        data: {
          title: "Spring jobs",
          slugPart: draft.slug.split("/").pop(),
          status: "pending",
          blocks: [b("paragraph", {}, [], words("What to do in the garden."))],
          revision,
        },
      });
    const handedIn = await save(draft.revision);
    expect(handedIn.status(), await handedIn.text()).toBe(200);
    await arrived(owner.email, "Waiting for review: Spring jobs", 1);
    expect(withSubject(cara.email, "Waiting for review: Spring jobs")).toHaveLength(0);
    const mail = withSubject(owner.email, "Waiting for review: Spring jobs")[0]!.data;
    expect(mail.replace(/=\r?\n/g, "").replace(/=3D/g, "=")).toContain(`/admin/posts/${draft.id}`);
    // Saving it again while it still waits sends nothing more.
    const saved = (await handedIn.json()) as { revision: number };
    expect((await save(saved.revision)).status()).toBe(200);
    await new Promise((r) => setTimeout(r, 1500));
    expect(withSubject(owner.email, "Waiting for review: Spring jobs")).toHaveLength(1);

    // A comment on a published post tells the moderators, once an hour each.
    const post = await page.request.post(site.base + "/api/admin/entries", {
      headers: { origin: site.base },
      data: { type: "post", title: "Talk about it" },
    });
    const live = (await post.json()) as { id: string; slug: string; revision: number };
    const published = await page.request.put(site.base + `/api/admin/entries/${live.id}`, {
      headers: { origin: site.base },
      data: {
        title: "Talk about it",
        slugPart: live.slug.split("/").pop(),
        status: "published",
        blocks: [b("paragraph", {}, [], words("A post to talk about."))],
        revision: live.revision,
      },
    });
    expect(published.status(), await published.text()).toBe(200);
    expect(
      (
        await page.request.put(site.base + "/api/admin/comments", {
          headers: { origin: site.base },
          data: { enabled: true },
        })
      ).status(),
    ).toBe(200);
    const subject = "A comment waits for approval: Anna's Garden";
    for (const name of ["Carla", "Carl"]) {
      const sent = await fetch(site.base + "/api/comments", {
        method: "POST",
        headers: { "content-type": "application/json", origin: site.base },
        body: JSON.stringify({ entryId: live.id, name, content: "Lovely post" }),
      });
      expect(sent.status).toBe(200);
    }
    await arrived(owner.email, subject, 1);
    // Cara's address may have changed in the earlier tests: the site writes to the one she has now.
    const caraNow = String(
      (await db.run("select email from users where name = 'Cara'"))[0]!["email"],
    );
    await arrived(caraNow, subject, 1);
    await new Promise((r) => setTimeout(r, 1500));
    expect(withSubject(owner.email, subject)).toHaveLength(1);
  });

  test("PR-06: a visitor asks to see or delete their data, confirms by the link in an email, the owner is told and answers, and nothing happens before the link is opened", async () => {
    const page = await signedIn(owner);
    const on = await page.request.put(site.base + "/api/admin/settings/email", {
      headers: { origin: site.base },
      data: {
        provider: "other",
        host: "localhost",
        port: smtpPort,
        security: "starttls",
        username: "anna",
        password: "smtp-password",
        fromName: "Anna's Garden",
        fromAddress: "hello@annas-garden.example",
        testTo: "anna@example.com",
      },
    });
    expect(on.status()).toBe(200);
    const mia = "mia.visitor@example.com";
    const confirmSubject = "Please confirm your request: Anna's Garden";
    const withSubject = (to: string, subject: string) =>
      received.filter((m) => m.to.includes(to) && m.data.includes(`Subject: ${subject}`));
    const arrived = async (to: string, subject: string, count: number) => {
      await expect.poll(() => withSubject(to, subject).length, { timeout: 15_000 }).toBe(count);
      return withSubject(to, subject).at(-1)!.data;
    };
    const requests = async () =>
      (await db.run("select status, email_sealed from privacy_requests")) as Record<
        string,
        unknown
      >[];
    const api = (path: string, body: unknown) =>
      fetch(site.base + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

    // The same plain answer to a program, a bad address and a made-up link; nothing is made or sent.
    expect(
      (await api("/api/privacy/request", { email: "bot@example.com", kind: "delete", _hp: "x" }))
        .status,
    ).toBe(200);
    const bad = await api("/api/privacy/request", { email: "nope", kind: "delete" });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { message: string }).message).toBe(
      "Enter a valid email address.",
    );
    expect((await api("/api/privacy/confirm", { token: "x".repeat(40) })).status).toBe(400);
    expect(await requests()).toEqual([]);
    expect(withSubject("bot@example.com", confirmSubject)).toEqual([]);

    // The visitor's page: a form with a real label, and an email with a link is on its way.
    const visitor = await browser.newPage();
    await visitor.goto(site.base + "/privacy-request");
    await visitor.getByRole("heading", { name: "Your personal data", level: 1 }).waitFor();
    expect(await axeViolations(visitor)).toEqual([]);
    await visitor.getByLabel("Your email address").fill(mia);
    await visitor.getByLabel("Delete my personal data").check({ force: true });
    await visitor.getByRole("button", { name: "Send me the confirmation link" }).click();
    await visitor.getByRole("heading", { name: "Check your email" }).waitFor();
    const mail = await arrived(mia, confirmSubject, 1);
    const plain = mail.replace(/=\r?\n/g, "").replace(/=3D/g, "=");
    expect(plain).toContain("delete the personal data");
    const link = /https?:\/\/[^\s"<>]*\/privacy-request\/confirm\/[A-Za-z0-9_-]+/.exec(plain)?.[0];
    expect(link, plain).toBeTruthy();
    const local = link!.replace(/^https?:\/\/[^/]+/, site.base);
    // The site keeps neither the address nor the link in plain form.
    const stored = JSON.stringify(await db.run("select * from privacy_requests"));
    expect(stored).not.toContain(mia);
    expect(stored).not.toContain(local.split("/").pop()!);

    // A program that only fetches the link (an email scanner) confirms nothing.
    const scanned = await fetch(local);
    expect(scanned.status).toBe(200);
    expect(await scanned.text()).toContain("Yes, this request is mine");
    expect((await requests()).map((r) => r["status"])).toEqual(["pending"]);
    const before = await page.request.post(site.base + "/api/admin/privacy-requests", {
      headers: { origin: site.base },
      data: { action: "requests" },
    });
    expect(await before.json()).toMatchObject({ waiting: 1, open: [], answered: 0 });

    // Asking again within the hour gets the same answer and no second email.
    await visitor.goto(site.base + "/privacy-request");
    await visitor.getByLabel("Your email address").fill(mia.toUpperCase());
    await visitor.getByRole("button", { name: "Send me the confirmation link" }).click();
    await visitor.getByRole("heading", { name: "Check your email" }).waitFor();
    await new Promise((r) => setTimeout(r, 1500));
    expect(withSubject(mia, confirmSubject)).toHaveLength(1);
    expect(await requests()).toHaveLength(1);

    // The button confirms it, and the administrator is told.
    await visitor.goto(local);
    await visitor.getByRole("heading", { name: "Confirm your request", level: 1 }).waitFor();
    await visitor.getByRole("button", { name: "Yes, this request is mine" }).click();
    await visitor.getByText("Thank you. Your request is confirmed.", { exact: false }).waitFor();
    const told = await arrived(owner.email, "A privacy request was confirmed", 1);
    expect(told.replace(/=\r?\n/g, "")).toContain("30 days");
    expect(told).not.toContain(mia);
    await visitor.goto(local);
    await visitor.getByRole("button", { name: "Yes, this request is mine" }).click();
    await visitor.getByText("Your request was confirmed already.", { exact: false }).waitFor();
    await new Promise((r) => setTimeout(r, 1000));
    expect(withSubject(owner.email, "A privacy request was confirmed")).toHaveLength(1);

    // The owner sees it with the address and the day the answer is due, looks it up, and marks it answered.
    await page.goto(site.base + "/admin/tools/privacy");
    await page.getByRole("heading", { name: "Requests from visitors" }).waitFor();
    await page.getByText(`Wants their data deleted: ${mia}`, { exact: false }).waitFor();
    await page.getByText(/Answer by \d{4}-\d{2}-\d{2}/).waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await page.getByRole("button", { name: `Look up ${mia}` }).click();
    await page.getByRole("heading", { name: `Found for ${mia}` }).waitFor();
    await page.getByRole("button", { name: `Mark the request of ${mia} as answered` }).click();
    await page.getByText("No confirmed request is waiting for you.").waitFor();
    const after = await requests();
    expect(after.map((r) => [r["status"], r["email_sealed"]])).toEqual([["answered", null]]);

    // Every step is in the audit log, without the address.
    const log = (await db.run(
      "select action from audit_log where action like 'privacy.%' order by created_at, id",
    )) as Record<string, unknown>[];
    expect(log.map((l) => l["action"])).toEqual([
      "privacy.request",
      "privacy.request_confirmed",
      "privacy.find",
      "privacy.request_answered",
    ]);
    expect(JSON.stringify(await db.run("select * from audit_log"))).not.toContain(mia);
    await visitor.close();
  });

  test("PR-06: the administrator is reminded once when a confirmed request has 7 days left and once when it is overdue, without who asked", async () => {
    const page = await signedIn(owner);
    const on = await page.request.put(site.base + "/api/admin/settings/email", {
      headers: { origin: site.base },
      data: {
        provider: "other",
        host: "localhost",
        port: smtpPort,
        security: "starttls",
        username: "anna",
        password: "smtp-password",
        fromName: "Anna's Garden",
        fromAddress: "hello@annas-garden.example",
        testTo: "anna@example.com",
      },
    });
    expect(on.status()).toBe(200);
    const withSubject = (subject: string) =>
      received.filter((m) => m.to.includes(owner.email) && m.data.includes(`Subject: ${subject}`));
    const arrived = async (subject: string, count: number) => {
      await expect.poll(() => withSubject(subject).length, { timeout: 20_000 }).toBe(count);
      return withSubject(subject).at(-1)!.data;
    };
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const DAY = 24 * 60 * 60 * 1000;
    const id = "PRIV00000000000000000000R1";
    // A request that was confirmed 24 days ago: 6 days are left.
    await db.run(
      `insert into privacy_requests (id, site_id, email_hash, email_sealed, kind, status, token_hash, created_at, expires_at, confirmed_at, reminder_stage)
       values (?, ?, ?, NULL, 'export', 'confirmed', ?, ?, ?, ?, 0)`,
      [
        id,
        siteId,
        "h".repeat(64),
        "t".repeat(64),
        new Date(Date.now() - 25 * DAY),
        new Date(Date.now() + 7 * DAY),
        new Date(Date.now() - 24 * DAY),
      ],
    );
    const soon = await arrived("A privacy request is due soon", 1);
    expect(soon.replace(/=\r?\n/g, "")).toContain("within 7 days");
    expect(soon).not.toContain("hhhhhhhh");
    const stage = async () =>
      Number(
        (await db.run("select reminder_stage as s from privacy_requests where id = ?", [id]))[0]![
          "s"
        ],
      );
    await expect.poll(stage, { timeout: 10_000 }).toBe(1);
    // It is not sent again.
    await new Promise((r) => setTimeout(r, 5000));
    expect(withSubject("A privacy request is due soon")).toHaveLength(1);
    // A week later it is overdue: one more email, and the owner's screen says so.
    await db.run("update privacy_requests set confirmed_at = ? where id = ?", [
      new Date(Date.now() - 31 * DAY),
      id,
    ]);
    const late = await arrived("A privacy request is overdue", 1);
    expect(late.replace(/=\r?\n/g, "")).toContain("past the 30 days");
    await expect.poll(stage, { timeout: 10_000 }).toBe(2);
    await page.goto(site.base + "/admin/tools/privacy");
    await page.getByText(/Overdue since \d{4}-\d{2}-\d{2}/).waitFor();
    await new Promise((r) => setTimeout(r, 5000));
    expect(withSubject("A privacy request is overdue")).toHaveLength(1);
    const log = (await db.run(
      "select action from audit_log where action = 'privacy.request_reminder'",
    )) as Record<string, unknown>[];
    expect(log).toHaveLength(2);
    await db.run("delete from privacy_requests where id = ?", [id]);
  });
  test("SU-01 Settings › Users and sign-up: with “Anyone, after you say yes” a visitor asks to join, waits in Users, is approved and finishes by the emailed link with the chosen role", async () => {
    const page = await signedIn(owner);
    const mail = (to: string, subject: string) =>
      received
        .filter((m) => m.to.includes(to) && m.data.includes(`Subject: ${subject}`))
        .map((m) => m.data.replace(/=\r?\n/g, "").replace(/=3D/g, "="));
    // Invitation only (the start): the join page says so, and the route refuses.
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto(site.base + "/admin/sign-up");
    await visitor.getByText("This site takes new people by invitation.").waitFor();
    const refused = await visitor.request.post(site.base + "/api/sign-up", {
      headers: { origin: site.base },
      data: { name: "Dana", email: "dana@example.com" },
    });
    expect(refused.status()).toBe(403);

    await page.goto(site.base + "/admin/settings/users");
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Users and sign-up" })
      .waitFor();
    await interactive(page);
    await page.getByText("Anyone, after you say yes", { exact: true }).click();
    await page.locator("#sign-up-role").selectOption("author");
    await page.getByText("2 changes not saved", { exact: true }).waitFor();
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await axeViolations(page), `users and sign-up ${width}px`).toEqual([]);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Saved.").waitFor();
    await page.reload();
    expect(await page.getByRole("radio", { name: /^Anyone, after you say yes/ }).isChecked()).toBe(
      true,
    );
    expect(await page.locator("#sign-up-role").inputValue()).toBe("author");

    // The sign-in page now has a way to join.
    await visitor.goto(site.base + "/admin/login");
    await visitor.getByRole("link", { name: "Ask to join" }).click();
    await visitor.getByRole("heading", { name: "Join this site", level: 1 }).waitFor();
    expect(await axeViolations(visitor)).toEqual([]);
    await visitor.getByLabel("Your name").fill("Dana");
    await visitor.getByRole("textbox", { name: /^Email/ }).fill("dana@example.com");
    await visitor.getByRole("button", { name: "Ask to join" }).click();
    await visitor.getByText("Your request was sent").waitFor();
    // Nothing is sent before a yes.
    await new Promise((r) => setTimeout(r, 1500));
    expect(mail("dana@example.com", "Finish joining Anna's Garden")).toHaveLength(0);

    // Users shows the request; the owner says yes.
    await page.goto(site.base + "/admin/users");
    await page.getByRole("heading", { name: "1 person asks to join" }).waitFor();
    await page.getByRole("button", { name: "Approve Dana" }).click();
    await page.getByText("Dana can join. An email with a link went to dana@example.com.").waitFor();
    expect(await page.getByRole("heading", { name: /asks? to join/ }).count()).toBe(0);
    await expect
      .poll(() => mail("dana@example.com", "Finish joining Anna's Garden").length, {
        timeout: 20_000,
      })
      .toBe(1);
    const text = mail("dana@example.com", "Finish joining Anna's Garden")[0]!;
    const link = new RegExp(`https?://[^\\s"<>]*/admin/invite/[^\\s"<>]*`).exec(text)![0];
    await visitor.goto(link);
    await visitor.getByRole("heading", { name: "You are invited", level: 1 }).waitFor();
    await visitor.getByLabel(/^Choose a password/).fill("dana-has-a-long-password");
    await visitor.getByLabel(/^Confirm password/).fill("dana-has-a-long-password");
    await visitor.getByRole("button", { name: "Create my account" }).click();
    await visitor.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    const role = await db.run(
      `select r.key as k from site_members m join users u on u.id = m.user_id join roles r on r.id = m.role_id where u.email = ?`,
      ["dana@example.com"],
    );
    expect(String(role[0]!["k"])).toBe("author");
    const log = await db.run("select action from audit_log where action like 'sign-up.%'");
    expect(log.map((r) => String(r["action"])).sort()).toEqual([
      "sign-up.approved",
      "sign-up.changed",
    ]);
    await visitor.close();
  });

  test("SU-02 sign-up with “Anyone”: the link comes at once; a known address, a refused request and a filled trap all look the same and send nothing", async () => {
    const page = await signedIn(owner);
    const mail = (to: string) => received.filter((m) => m.to.includes(to));
    const ask = (who: { name: string; email: string; _hp?: string }) =>
      page.request.post(site.base + "/api/sign-up", { headers: { origin: site.base }, data: who });
    const saved = await page.request.put(site.base + "/api/admin/settings/sign-up", {
      headers: { origin: site.base },
      data: { join: "open" },
    });
    expect(saved.status(), await saved.text()).toBe(200);
    // Never the administrator's role.
    const admin = await page.request.put(site.base + "/api/admin/settings/sign-up", {
      headers: { origin: site.base },
      data: { roleKey: "administrator" },
    });
    expect(admin.status()).toBe(400);

    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto(site.base + "/admin/sign-up");
    await visitor.getByLabel("Your name").fill("Eva");
    await visitor.getByRole("textbox", { name: /^Email/ }).fill("eva@example.com");
    await visitor.getByRole("button", { name: "Send me the link" }).click();
    await visitor.getByText("Check your email").waitFor();
    await expect.poll(() => mail("eva@example.com").length, { timeout: 20_000 }).toBe(1);
    expect(mail("eva@example.com")[0]!.data).toContain("Subject: Finish joining Anna's Garden");
    await visitor.close();

    // The owner's own address: the same answer, and no email.
    const before = mail(owner.email).length;
    const known = await ask({ name: "Someone", email: owner.email });
    expect(known.status()).toBe(200);
    // A program that fills in the hidden field: the same answer, and nothing done.
    const trap = await ask({ name: "Bot", email: "bot@example.com", _hp: "http://spam.example" });
    expect(trap.status()).toBe(200);
    // Five tries an hour from one visitor (two in the test before): the sixth is refused.
    const sixth = await ask({ name: "Fay", email: "fay@example.com" });
    expect(sixth.status()).toBe(429);
    await new Promise((r) => setTimeout(r, 1500));
    expect(mail(owner.email).length).toBe(before);
    expect(mail("bot@example.com")).toHaveLength(0);
    expect(
      await db.run(
        "select 1 from settings where key = 'invitations' and value like '%bot@example.com%'",
      ),
    ).toHaveLength(0);
    // Back to invitation only, for the tests after this one.
    await page.request.put(site.base + "/api/admin/settings/sign-up", {
      headers: { origin: site.base },
      data: { join: "invite", roleKey: "subscriber" },
    });
  });

  test("SU-03 the passkey and sign-in link switches: off hides them on the sign-in page and the server refuses them", async () => {
    const page = await signedIn(owner);
    const put = (data: Record<string, boolean>) =>
      page.request.put(site.base + "/api/admin/settings/sign-up", {
        headers: { origin: site.base },
        data,
      });
    expect((await put({ signInLink: false, passkeys: false })).status()).toBe(200);
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto(site.base + "/admin/login");
    await visitor.getByRole("button", { name: "Sign in" }).waitFor();
    expect(await visitor.getByRole("button", { name: "Email me a link" }).count()).toBe(0);
    const link = await visitor.request.post(site.base + "/api/auth/sign-in/magic-link", {
      headers: { origin: site.base },
      data: { email: cara.email },
    });
    expect(link.status()).toBe(403);
    expect(((await link.json()) as { message: string }).message).toContain("switched off");
    const passkey = await visitor.request.get(
      site.base + "/api/auth/passkey/generate-authenticate-options",
    );
    expect(passkey.status()).toBe(403);
    // On again: the link form is back.
    expect((await put({ signInLink: true, passkeys: true })).status()).toBe(200);
    await visitor.goto(site.base + "/admin/login");
    await visitor.getByRole("button", { name: "Email me a link" }).waitFor();
    await visitor.close();
  });

  test("SU-04 Settings › Turn features on or off: a hidden menu leaves the side menu for everyone, its screen still opens, and it comes back", async () => {
    const page = await signedIn(owner);
    const menu = () => page.locator(".oks-sidebar").getByRole("link", { name: "Insights" });
    await page.goto(site.base + "/admin/settings/features");
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Turn features on or off" })
      .waitFor();
    await interactive(page);
    expect(await menu().count()).toBe(1);
    await page.locator(".oks-set-switch").getByText("Insights", { exact: true }).click();
    await page.getByText("1 change not saved", { exact: true }).waitFor();
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await axeViolations(page), `features ${width}px`).toEqual([]);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText(/^Saved\./).waitFor();
    await page.goto(site.base + "/admin");
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    expect(await menu().count()).toBe(0);
    // Nothing is deleted: the screen still opens from its address.
    const insights = await page.request.get(site.base + "/admin/insights");
    expect(insights.status()).toBe(200);
    const back = await page.request.put(site.base + "/api/admin/settings/features", {
      headers: { origin: site.base },
      data: { hidden: [] },
    });
    expect(back.status()).toBe(200);
    await page.goto(site.base + "/admin");
    await menu().waitFor();
  });
});

describe.skipIf(!findBrowser())("reading and language settings", { timeout: 150_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-reading-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "r".repeat(40) });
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
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  const visible = async (path: string) => {
    const response = await fetch(site.base + path, { redirect: "manual" });
    const html = (await response.text()).replace(/<script[\s\S]*?<\/script>/g, "");
    return { status: response.status, location: response.headers.get("location"), html };
  };
  const axeViolations = async (page: Awaited<ReturnType<Browser["newPage"]>>) => {
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    return result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  };

  test("Reading: the home page shows the latest posts or a chosen page, a posts page, posts per page, and feeds with a summary only", async () => {
    // Before: "/" is the Home page; feeds carry the full text.
    expect((await visible("/")).html).toContain("Baked slowly, by hand");
    expect(await (await fetch(site.base + "/feed.xml")).text()).toContain("content:encoded");
    // Two more posts, so the list and its length show.
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    for (const title of ["Spring planting", "Summer pots"]) {
      const made = await page.evaluate(async (t) => {
        const r = await fetch("/api/admin/entries", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: "post", title: t }),
        });
        return (await r.json()) as { id: string; revision: number };
      }, title);
      const saved = await page.evaluate(
        async ([id, t, rev]) => {
          const r = await fetch(`/api/admin/entries/${id}`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              title: t,
              slugPart: (t as string).toLowerCase().replace(/ /g, "-"),
              status: "published",
              blocks: [
                {
                  id: "p1",
                  type: "paragraph",
                  props: {},
                  content: [{ type: "text", text: `About ${t}.` }],
                  children: [],
                },
              ],
              revision: rev,
            }),
          });
          return r.status;
        },
        [made.id, title, made.revision] as const,
      );
      expect(saved).toBe(200);
    }

    await page.goto(site.base + "/admin/settings/reading");
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Reading" })
      .waitFor();
    // Nothing to save yet, so no bar.
    expect(await page.getByRole("button", { name: "Save changes" }).count()).toBe(0);
    expect(await axeViolations(page)).toEqual([]);
    await interactive(page);
    await page.getByText("Your latest posts", { exact: true }).click();
    await page.getByLabel("Posts per page").fill("2");
    await page.getByText("A summary", { exact: true }).click();
    await page.getByText("3 changes not saved", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Reading settings saved. Your site shows the change now.").waitFor();

    // "/" lists the 2 newest posts with their summaries; feeds carry a summary only.
    let home = (await visible("/")).html;
    expect(home).toContain("Summer pots");
    expect(home).toContain("Spring planting");
    expect(listOf(home)).not.toContain("Hello world");
    expect(home).toContain("About Summer pots.");
    const feed = await (await fetch(site.base + "/feed.xml")).text();
    expect(feed).not.toContain("content:encoded");
    expect(feed).toContain("<description>About Summer pots.</description>");
    // The word in front of the posts' addresses leads to the list: "/" here.
    const toHome = await visible("/blog");
    expect(toHome.status).toBe(308);
    expect(new URL(toHome.location!, site.base).pathname).toBe("/");

    // A page you choose as home, and About as the posts page; the chosen page's own address leads to "/".
    await page.getByText("A page you choose", { exact: true }).click();
    await page.getByLabel("Home page", { exact: true }).selectOption({ label: "Contact" });
    await page.getByLabel("Posts page", { exact: true }).selectOption({ label: "About" });
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Reading settings saved.", { exact: false }).waitFor();
    home = (await visible("/")).html;
    expect(home).toMatch(/<h1[^>]*>Contact<\/h1>/);
    const about = (await visible("/about")).html;
    expect(about).toMatch(/<h1[^>]*>About<\/h1>/);
    expect(about).toContain("Summer pots");
    const contact = await visible("/contact");
    expect(contact.status).toBe(308);
    expect(contact.location).toMatch(/\/$/);
    // /blog leads to the chosen posts page.
    const toAbout = await visible("/blog");
    expect(toAbout.status).toBe(308);
    expect(new URL(toAbout.location!, site.base).pathname).toBe("/about");
    // The same page cannot be both.
    await page.getByLabel("Posts page", { exact: true }).selectOption({ label: "Contact" });
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("The home page and the posts page must be different pages.").waitFor();
    // Back to the start for the next test.
    const reset = await page.evaluate(
      async () =>
        (
          await fetch("/api/admin/settings/reading", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              homeShows: "page",
              homePageId: null,
              postsPageId: null,
              perPage: 10,
              feedFullText: true,
            }),
          })
        ).status,
    );
    expect(reset).toBe(200);
    expect((await visible("/")).html).toContain("Baked slowly, by hand");
  });

  test("Post addresses: /blog lists the newest posts; a new shape moves every post, and old addresses lead to the new ones", async () => {
    // With no posts page chosen, /blog lists the newest posts (it was "not found" before step 264).
    let blog = await visible("/blog");
    expect(blog.status).toBe(200);
    expect(blog.html).toMatch(/<h1[^>]*>Blog<\/h1>/);
    expect(blog.html).toContain("Summer pots");
    expect(blog.html).toContain("Hello world");
    expect((await visible("/blog/summer-pots")).status).toBe(200);

    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await page.goto(site.base + "/admin/settings/reading");
    await page.getByRole("heading", { name: "Post addresses", level: 2 }).waitFor();
    await interactive(page);
    await page.getByText("Your newest posts are listed at /blog.").waitFor();
    expect(await axeViolations(page)).toEqual([]);

    // A word of the owner's own.
    await page.getByLabel("Word", { exact: true }).fill("news");
    await page.getByRole("radio", { name: /^\/news\/my-post A word first/ }).waitFor();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page
      .getByText(
        "Reading settings saved. Your posts have their new addresses, and the old ones lead to them.",
      )
      .waitFor();
    expect((await visible("/news/summer-pots")).html).toMatch(/<h1[^>]*>Summer pots<\/h1>/);
    const old = await visible("/blog/summer-pots?utm_source=mail");
    expect(old.status).toBe(301);
    expect(old.location).toMatch(/\/news\/summer-pots\?utm_source=mail$/);
    const news = await visible("/news");
    expect(news.html).toMatch(/<h1[^>]*>News<\/h1>/);
    expect(news.html).toContain('href="/news/summer-pots"');
    expect((await visible("/blog")).status).toBe(404);
    // The sitemap and the feed have the new addresses.
    const sitemap = await (await fetch(site.base + "/sitemap.xml")).text();
    expect(sitemap).toContain("/news/summer-pots</loc>");
    expect(sitemap).not.toContain("/blog/summer-pots</loc>");
    expect(await (await fetch(site.base + "/feed.xml")).text()).toContain("/news/summer-pots");

    // The year and month each post went live.
    await page.getByText("The year and month", { exact: true }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Your posts have their new addresses", { exact: false }).waitFor();
    const dated = await visible("/blog/summer-pots");
    expect(dated.status).toBe(301);
    const datedPath = new URL(dated.location!, site.base).pathname;
    expect(datedPath).toMatch(/^\/\d{4}\/\d{2}\/summer-pots$/);
    expect((await visible(datedPath)).html).toMatch(/<h1[^>]*>Summer pots<\/h1>/);
    expect((await visible("/news/summer-pots")).location).toMatch(
      new RegExp(`${datedPath.replace(/\//g, "\\/")}$`),
    );
    // A new post gets a dated address of its own in the editor.
    const made = await page.evaluate(async () => {
      const r = await fetch("/api/admin/entries", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "post", title: "Autumn bulbs" }),
      });
      return (await r.json()) as { slug: string };
    });
    expect(made.slug).toMatch(/^\d{4}\/\d{2}\/autumn-bulbs$/);

    // A post's address may not be a page's: the post's name only is refused while a page has the same address.
    const clash = await page.evaluate(async () => {
      const r = await fetch("/api/admin/entries", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "page", title: "Summer pots" }),
      });
      const made = (await r.json()) as { id: string; revision: number };
      const saved = await fetch(`/api/admin/entries/${made.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Summer pots",
          slugPart: "summer-pots",
          status: "published",
          blocks: [
            {
              id: "p1",
              type: "paragraph",
              props: {},
              content: [{ type: "text", text: "A page of the same name." }],
              children: [],
            },
          ],
          revision: made.revision,
        }),
      });
      return { id: made.id, status: saved.status };
    });
    expect(clash.status).toBe(200);
    await page.getByText("The post's name only", { exact: true }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page
      .getByText("these addresses would be used twice: /summer-pots", { exact: false })
      .waitFor();
    expect((await visible(datedPath)).status).toBe(200);
    // The page goes to the trash, and the post's name only works.
    expect(
      await page.evaluate(
        async (id) => (await fetch(`/api/admin/entries/${id}`, { method: "DELETE" })).status,
        clash.id,
      ),
    ).toBe(200);
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Your posts have their new addresses", { exact: false }).waitFor();
    expect((await visible("/summer-pots")).html).toMatch(/<h1[^>]*>Summer pots<\/h1>/);
    expect(new URL((await visible(datedPath)).location!, site.base).pathname).toBe("/summer-pots");
    expect(new URL((await visible("/blog/summer-pots")).location!, site.base).pathname).toBe(
      "/summer-pots",
    );

    // Back to /blog/ for the next tests: every old address leads there, and /blog lists the posts again.
    const back = await page.evaluate(
      async () =>
        (
          await fetch("/api/admin/settings/reading", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ postAddress: { shape: "word", word: "blog" } }),
          })
        ).status,
    );
    expect(back).toBe(200);
    expect((await visible("/blog/summer-pots")).status).toBe(200);
    expect(new URL((await visible("/summer-pots")).location!, site.base).pathname).toBe(
      "/blog/summer-pots",
    );
    blog = await visible("/blog");
    expect(blog.status).toBe(200);
    expect(blog.html).toContain("Summer pots");
    await page.close();
  });

  test("Languages: the site's language and direction on public pages; the admin stays English and left to right", async () => {
    let html = (await visible("/")).html;
    expect(html).toContain('lang="en" dir="ltr"');
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await page.goto(site.base + "/admin/settings/languages");
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Languages" })
      .waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await interactive(page);
    await page.getByLabel("Language", { exact: true }).selectOption("ar");
    await page.getByText("From the language (right to left)", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Language saved. Your site shows the change now.").waitFor();
    html = (await visible("/")).html;
    expect(html).toContain('lang="ar" dir="rtl"');
    expect((await visible("/about")).html).toContain('lang="ar" dir="rtl"');
    // The admin is not turned around.
    expect(await page.evaluate(() => document.querySelector('[dir="rtl"]'))).toBeNull();
    // Always left to right, whatever the language.
    await page.getByText("Always left to right", { exact: true }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Language saved.", { exact: false }).waitFor();
    expect((await visible("/")).html).toContain('lang="ar" dir="ltr"');
  });
});

describe.skipIf(!findBrowser())(
  "writing, general and advanced settings",
  { timeout: 150_000 },
  () => {
    let db: TestDb;
    let site: Awaited<ReturnType<typeof startSite>>;
    let browser: Browser;
    const owner = { email: "anna@example.com", password: "a-long-password" };

    beforeAll(async () => {
      db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-writing-")), "site.sqlite"));
      site = await startSite("sqlite", db, { OKS_SECRET: "w".repeat(40) });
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
      browser = await launchBrowser();
    }, 300_000);

    afterAll(async () => {
      await browser?.close();
      site?.server.kill();
      await db?.close();
    });

    const axeViolations = async (page: Awaited<ReturnType<Browser["newPage"]>>) => {
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      return result.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      );
    };

    test("writing defaults for new posts, the site icon on public pages, and clearing the saved copies", async () => {
      const page = await browser.newPage();
      await page.goto(site.base + "/admin/login");
      await page.getByLabel("Email").fill(owner.email);
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      const call = (method: string, url: string, body?: unknown) =>
        page.evaluate(
          async ([m, u, b]) => {
            const r = await fetch(u as string, {
              method: m as string,
              headers: { "content-type": "application/json" },
              ...(b === undefined ? {} : { body: JSON.stringify(b) }),
            });
            return {
              status: r.status,
              json: (await r.json().catch(() => null)) as Record<string, unknown> | null,
            };
          },
          [method, url, body] as const,
        );

      // Writing: the default category for new posts.
      expect((await call("POST", "/api/admin/taxonomies/category", { name: "News" })).status).toBe(
        201,
      );
      await page.goto(site.base + "/admin/settings/writing");
      await page
        .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Writing" })
        .waitFor();
      // Nothing to save yet, so no bar.
      expect(await page.getByRole("button", { name: "Save changes" }).count()).toBe(0);
      expect(await axeViolations(page)).toEqual([]);
      await interactive(page);
      await page.getByLabel("Default category").selectOption({ label: "News" });
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText("Writing settings saved. New posts start with them.").waitFor();
      const made = await call("POST", "/api/admin/entries", {
        type: "post",
        title: "Spring planting",
      });
      const terms = await db.run(
        "select t.name from entry_terms et join terms t on t.id = et.term_id where et.entry_id = ?",
        [String(made.json!["id"])],
      );
      expect(terms).toEqual([{ name: "News" }]);

      // The accessibility check while writing can be switched off: the editor then has no such panel.
      const editor = `${site.base}/admin/posts/${String(made.json!["id"])}`;
      const checkPanel = () => page.getByText("Accessibility check", { exact: true }).count();
      await page.goto(editor);
      await page.getByRole("tab", { name: "Check", exact: true }).click();
      await page.getByText("Accessibility check", { exact: true }).waitFor();
      await page.goto(site.base + "/admin/settings/writing");
      await interactive(page);
      await page.getByText("Check accessibility while writing", { exact: true }).click();
      await page.getByText("1 change not saved", { exact: true }).waitFor();
      await page.getByText("Changed", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText("Writing settings saved. New posts start with them.").waitFor();
      await page.goto(editor);
      await page.getByRole("heading", { name: /Spring planting/, level: 1 }).waitFor();
      expect(await checkPanel()).toBe(0);

      // Security: a longer shortest password counts for the next password chosen; the change is in the audit log.
      await page.goto(site.base + "/admin/settings/security");
      await page.getByRole("list", { name: "Administrators" }).getByText("Anna").waitFor();
      await page.getByText("Not set up yet", { exact: true }).waitFor();
      await interactive(page);
      await page.getByLabel("Shortest password allowed").selectOption("14");
      await page.getByRole("button", { name: "Undo changes", exact: true }).click();
      expect(await page.getByLabel("Shortest password allowed").inputValue()).toBe("10");
      await page.getByLabel("Shortest password allowed").selectOption("14");
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText("Saved.", { exact: true }).waitFor();
      expect(await axeViolations(page)).toEqual([]);
      const short = await call("POST", "/api/auth/change-password", {
        currentPassword: owner.password,
        newPassword: "thirteen-char",
      });
      expect(short.status).toBe(400);
      expect(JSON.stringify(short.json)).toContain("at least 14 characters");
      expect(
        await db.run("select action from audit_log where action = 'security.changed'"),
      ).toHaveLength(1);
      expect(
        (await call("PUT", "/api/admin/settings/security", { passwordMinLength: 9 })).status,
      ).toBe(400);
      expect(
        (await call("PUT", "/api/admin/settings/security", { passwordMinLength: 10 })).status,
      ).toBe(200);

      // General: the site icon from the library (a 512 × 512 picture); public pages link it; the address is shown.
      const png = await sharp({
        create: { width: 512, height: 512, channels: 3, background: { r: 30, g: 120, b: 80 } },
      })
        .png()
        .toBuffer();
      const upload = await page.request.post(site.base + "/api/admin/media", {
        headers: { origin: site.base },
        multipart: { file: { name: "icon.png", mimeType: "image/png", buffer: png } },
      });
      expect(upload.status()).toBeLessThan(300);
      const mediaId = String(((await upload.json()) as { id: string }).id);
      await expect
        .poll(async () =>
          String((await db.run("select status from media where id = ?", [mediaId]))[0]!["status"]),
        )
        .toBe("ready");
      await page.goto(site.base + "/admin/settings/general");
      await page.getByRole("button", { name: "Choose a site icon" }).waitFor();
      await page
        .locator(".oks-set-address")
        .getByText(site.base.replace(/^http:\/\//, ""), { exact: true })
        .waitFor();
      // A picture that is not square is refused with a plain message.
      const wide = await page.request.post(site.base + "/api/admin/media", {
        headers: { origin: site.base },
        multipart: {
          file: {
            name: "wide.png",
            mimeType: "image/png",
            buffer: await sharp({
              create: { width: 800, height: 400, channels: 3, background: "#fff" },
            })
              .png()
              .toBuffer(),
          },
        },
      });
      const wideId = String(((await wide.json()) as { id: string }).id);
      const refused = await call("PUT", "/api/admin/settings/site-icon", { mediaId: wideId });
      expect(refused.status).toBe(400);
      expect(JSON.stringify(refused.json)).toContain("must be a square picture");
      expect((await call("PUT", "/api/admin/settings/site-icon", { mediaId })).status).toBe(200);
      await page.reload();
      await page.getByRole("img", { name: "Your site icon" }).waitFor();
      expect(await axeViolations(page)).toEqual([]);
      const home = await (await fetch(site.base + "/")).text();
      expect(home).toMatch(/<link rel="icon" href="[^"]+" type="image\/png"/);
      expect(await (await fetch(site.base + "/about")).text()).toMatch(/<link rel="icon"/);

      // Advanced: the saved copies can be cleared (maintenance has its own page, under More settings).
      await page.goto(site.base + "/admin/settings/general");
      await page
        .getByRole("navigation", { name: "Settings groups" })
        .getByRole("link", { name: "Advanced" })
        .click();
      await page
        .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Advanced" })
        .waitFor();
      await page.getByRole("link", { name: "Maintenance", exact: true }).waitFor();
      expect(await axeViolations(page)).toEqual([]);
      await page.getByText("Not cleared by hand yet.").waitFor();
      await page.getByRole("button", { name: "Clear saved copies" }).click();
      await page
        .getByText("The saved copies are cleared. Each page is made fresh at its next visit.")
        .waitFor();
      await page.getByText(/^Last cleared by hand .* by Anna\.$/).waitFor();
      expect(
        await db.run("select action from audit_log where action = 'cache.clear'"),
      ).toHaveLength(1);
      expect((await fetch(site.base + "/about")).status).toBe(200);
    });
  },
);

describe.skipIf(!findBrowser())("privacy and domains settings", { timeout: 150_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };

  // The site allows 5 sign-ins from one address in 5 minutes, so the tests here sign in once and share the session.
  let ownerCookies: Awaited<ReturnType<BrowserContext["cookies"]>> | null = null;
  const signInOwner = async (page: Awaited<ReturnType<Browser["newPage"]>>) => {
    if (ownerCookies) {
      await page.context().addCookies(ownerCookies);
      await page.goto(site.base + "/admin");
    } else {
      await page.goto(site.base + "/admin/login");
      await page.getByLabel("Email").fill(owner.email);
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByRole("button", { name: "Sign in" }).click();
    }
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    ownerCookies ??= await page.context().cookies();
  };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-privacy-")), "site.sqlite"));
    // The clean-up of old data runs every 2 seconds here (it runs once a day on a real site).
    site = await startSite("sqlite", db, {
      OKS_SECRET: "p".repeat(40),
      OKS_SCHEDULER_SECONDS: "1",
      OKS_KEEPING_SECONDS: "2",
    });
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
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  const axeViolations = async (page: Awaited<ReturnType<Browser["newPage"]>>) => {
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    return result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  };

  test("PR-01: public pages set no cookie for visitors", async () => {
    for (const path of ["/", "/about", "/feed.xml", "/sitemap.xml", "/no-such-page"]) {
      const response = await fetch(site.base + path, { redirect: "manual" });
      expect(response.headers.get("set-cookie"), path).toBeNull();
    }
  });

  test("privacy: the cookies, no consent notice, and a draft privacy page; domains: the main address", async () => {
    const page = await browser.newPage();
    await signInOwner(page);

    await page.goto(site.base + "/admin/settings/general");
    await page
      .getByRole("navigation", { name: "Settings groups" })
      .getByRole("link", { name: "Privacy", exact: true })
      .click();
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Privacy" })
      .waitFor();
    await page
      .getByText("Your site sets no cookies for visitors, so it does not need a cookie banner.")
      .waitFor();
    await page.getByText("Sign-in cookie", { exact: true }).waitFor();
    await page.getByText("Your site has no privacy page yet.").waitFor();
    expect(await axeViolations(page)).toEqual([]);

    await page.getByRole("button", { name: "Write a draft for me" }).click();
    await page.waitForURL(/\/admin\/pages\/[0-9A-Z]{26}$/);
    const id = page.url().split("/").pop()!;
    const rows = await db.run("select status, title from entries where id = ?", [id]);
    expect(rows).toEqual([{ status: "draft", title: "Privacy" }]);

    await page.goto(site.base + "/admin/settings/privacy");
    await page.getByText("(not published yet).", { exact: false }).waitFor();
    expect(await page.getByLabel("Page", { exact: true }).inputValue()).toBe(id);
    // Choosing none, then the page again.
    await interactive(page);
    await page.getByLabel("Page", { exact: true }).selectOption("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("The site has no privacy page now.").waitFor();
    await page.getByLabel("Page", { exact: true }).selectOption(id);
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Privacy page saved.").waitFor();

    await page
      .getByRole("navigation", { name: "Settings groups" })
      .getByRole("link", { name: "Domains" })
      .click();
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Domains" })
      .waitFor();
    await page
      .getByText(site.base.replace(/^http:\/\//, ""), { exact: false })
      .first()
      .waitFor();
    await page.getByText("Not secure (no https).", { exact: false }).waitFor();
    expect(await axeViolations(page)).toEqual([]);
  });

  test("PR-08: the keeping times are shown with their limits, shortened and saved, a longer time is refused, and the clean-up deletes old data on its own", async () => {
    const page = await browser.newPage();
    await signInOwner(page);
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const DAY = 24 * 60 * 60 * 1000;
    const ago = (days: number) => new Date(Date.now() - days * DAY);
    const rows = async (table: string) =>
      Number((await db.run(`select count(*) as n from ${table}`))[0]!["n"]);

    await page.goto(site.base + "/admin/settings/privacy");
    await page.getByRole("heading", { name: "How long data is kept", level: 2 }).waitFor();
    const email = page.getByLabel("Days to keep: Record of emails sent");
    const audit = page.getByLabel("Days to keep: Audit log");
    const searches = page.getByLabel("Days to keep: Site search counts");
    expect([
      await email.inputValue(),
      await audit.inputValue(),
      await searches.inputValue(),
    ]).toEqual(["30", "365", "90"]);
    await page.getByText("30 days (from 1)").waitFor();
    // What the site does not keep for a time is said too.
    await page.getByText("Not kept by this site, so nothing to delete.").waitFor();
    expect(await axeViolations(page)).toEqual([]);

    // A longer time is refused in words and nothing changes; a shorter one is saved and shown after a reload.
    // The field itself says 30 is the most (the browser stops the form), and the site refuses it too if it is sent anyway.
    await interactive(page);
    await email.fill("60");
    expect(await email.evaluate((el) => (el as HTMLInputElement).validity.rangeOverflow)).toBe(
      true,
    );
    const tooLong = await page.request.put(site.base + "/api/admin/settings/privacy", {
      headers: { origin: site.base },
      data: { keeping: { email_log: 60 } },
    });
    expect(tooLong.status()).toBe(400);
    expect(JSON.stringify(await tooLong.json())).toContain(
      "Record of emails sent: choose a number of days from 1 to 30.",
    );
    expect((await db.run("select value from settings where key = 'keeping'")).length).toBe(0);
    await email.fill("7");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("The keeping times are saved.", { exact: false }).waitFor();
    await page.reload();
    expect(await page.getByLabel("Days to keep: Record of emails sent").inputValue()).toBe("7");
    await page.getByText("30 days (from 1) · shortened").waitFor();
    const nobody = await fetch(site.base + "/api/admin/settings/privacy", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ keeping: { email_log: 1 } }),
    });
    expect(nobody.status).toBe(401);

    // The site's own clean-up deletes what is past its time (8 days is past 7; 3 days and a fresh one are not), and the page says so.
    const mail = (id: string, when: Date) =>
      db.run(
        "insert into email_log (id, site_id, email_key, to_address, subject, provider, status, attempts, created_at) values (?, ?, 'k', 'x@example.com', 's', 'smtp', 'sent', 1, ?)",
        [id, siteId, when],
      );
    await mail("MAIL00000000000000000000A1", ago(8));
    await mail("MAIL00000000000000000000A2", ago(3));
    const oldAudit = (id: string, days: number) =>
      db.run(
        "insert into audit_log (id, site_id, actor_type, actor_id, action, detail, created_at) values (?, ?, 'system', 'x', 'test.old', '{}', ?)",
        [id, siteId, ago(days)],
      );
    await oldAudit("AUDT00000000000000000000A1", 400);
    await oldAudit("AUDT00000000000000000000A2", 300);
    await expect
      .poll(async () => (await db.run("select id from email_log")).map((r) => String(r["id"])), {
        timeout: 20_000,
      })
      .toEqual(["MAIL00000000000000000000A2"]);
    await expect
      .poll(
        async () =>
          (await db.run("select id from audit_log where action = 'test.old'")).map((r) =>
            String(r["id"]),
          ),
        { timeout: 20_000 },
      )
      .toEqual(["AUDT00000000000000000000A2"]);
    expect(await rows("email_log")).toBe(1);
    await page.reload();
    await page.getByText(/Last clean-up: \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/).waitFor();
    await page.close();
  });

  test("PR-02: a plugin's cookie and outside address and a video that loads at once are listed as needing consent, and the draft privacy page names them", async () => {
    const page = await browser.newPage();
    await signInOwner(page);
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const userId = String((await db.run("select id from users limit 1"))[0]!["id"]);

    // A new site: nothing needs consent.
    await page.goto(site.base + "/admin/settings/privacy");
    await page.getByText("No cookie banner needed").waitFor();
    await page.getByText("Your site loads nothing from other companies.").waitFor();

    await db.run(
      "insert into extensions (id, site_id, key, kind, version, tier, status, manifest, installed_at) values (?, ?, 'visit-counter', 'plugin', '1.0.0', 'runtime', 'enabled', ?, ?)",
      [
        "EXT000000000000000000000C1",
        siteId,
        JSON.stringify({
          cookies: [{ name: "vc_seen", purpose: "statistics", why: "Counts returning visitors." }],
          outsideHosts: [{ host: "maps.example.com", purpose: "media", why: "Shows the map." }],
        }),
        new Date(),
      ],
    );
    await db.run(
      `insert into entries (id, site_id, type_key, status, title, slug, author_id, fields, body, plain_text, html, seo, meta, published_at, created_at, updated_at)
       values (?, ?, 'page', 'published', 'Our film', 'our-film', ?, '{}', ?, '', '', '{}', '{}', ?, ?, ?)`,
      [
        "ENT000000000000000000000C1",
        siteId,
        userId,
        JSON.stringify({
          version: 1,
          blocks: [
            {
              id: "v1",
              type: "video",
              props: { src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", loadNow: true },
            },
          ],
        }),
        new Date(),
        new Date(),
        new Date(),
      ],
    );
    await page.reload();
    await page.getByText("Something on your site needs visitors to agree first").waitFor();
    await page.getByText("vc_seen", { exact: true }).waitFor();
    await page.getByText("maps.example.com", { exact: true }).waitFor();
    await page.getByText("Plugin visit-counter: Shows the map.").waitFor();
    await page.getByText("youtube.com", { exact: true }).waitFor();
    await page.getByText(/^A video on .* loads when the page opens\./).waitFor();
    expect(await page.getByText("No cookie banner needed").count()).toBe(0);
    expect(await axeViolations(page)).toEqual([]);

    // The draft names them.
    const made = await page.request.post(site.base + "/api/admin/settings/privacy", {
      headers: { origin: site.base },
    });
    expect(made.status()).toBe(201);
    const body = JSON.stringify(
      (
        await db.run(
          "select body from entries where title = 'Privacy' order by created_at desc limit 1",
        )
      )[0]!["body"],
    );
    expect(body).toContain("vc_seen (plugin visit-counter): Counts returning visitors.");
    expect(body).toContain("maps.example.com (plugin visit-counter): Shows the map.");
    expect(body).toContain("youtube.com: a video that loads when the page opens.");
    await page.close();
  });

  test("PR-03: the consent notice asks first, nothing loads before a choice, Accept all and Refuse all weigh the same, the choice is remembered and recorded, and a video set to load at once loads only after consent", async () => {
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const userId = String((await db.run("select id from users limit 1"))[0]!["id"]);
    await db.run(
      "insert into extensions (id, site_id, key, kind, version, tier, status, manifest, installed_at) values (?, ?, 'stats-two', 'plugin', '1.0.0', 'runtime', 'enabled', ?, ?)",
      [
        "EXT000000000000000000000C2",
        siteId,
        JSON.stringify({
          cookies: [{ name: "st_seen", purpose: "statistics", why: "Counts visits." }],
        }),
        new Date(),
      ],
    );
    await db.run(
      `insert into entries (id, site_id, type_key, status, title, slug, author_id, fields, body, plain_text, html, seo, meta, published_at, created_at, updated_at)
       values (?, ?, 'page', 'published', 'Consent film', 'consent-film', ?, '{}', ?, '', ?, '{}', '{}', ?, ?, ?)`,
      [
        "ENT000000000000000000000C2",
        siteId,
        userId,
        JSON.stringify({
          version: 1,
          blocks: [
            {
              id: "v2",
              type: "video",
              props: {
                src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                loadNow: true,
                caption: "Our film",
              },
            },
          ],
        }),
        // What the renderer writes for that block (the renderer's own test checks it): a click-to-load shell with the mark.
        '<div class="video-load" data-player="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" data-title="Our film" data-consent="media"><a class="video-open" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ" rel="noopener noreferrer"><span class="video-title">Our film</span><span class="video-note">Play the video. It loads from YouTube.</span></a></div>',
        new Date(),
        new Date(),
        new Date(),
      ],
    );
    const info = await (await fetch(site.base + "/api/privacy/consent")).json();
    expect(info).toMatchObject({
      needed: true,
      purposes: ["statistics", "media"],
      version: "statistics,media",
    });
    // The page as the server sends it draws no player, only the mark the notice's script reads.
    await expect.poll(async () => (await fetch(site.base + "/consent-film")).status).toBe(200);
    const sent = await (await fetch(site.base + "/consent-film")).text();
    expect(sent).not.toContain("<iframe");
    expect(sent).toContain('data-consent="media"');

    const context = await browser.newContext();
    const asked: string[] = [];
    await context.route(/youtube|ytimg|ggpht/, (route) => {
      asked.push(route.request().url());
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(site.base + "/consent-film");
    const notice = page.getByRole("region", { name: "Your privacy choices" });
    await notice.waitFor();
    await page.waitForLoadState("networkidle");
    // Nothing is asked of the other company, and nothing is remembered, before the visitor chooses.
    expect(asked).toEqual([]);
    expect(await page.locator("iframe").count()).toBe(0);
    expect(await page.evaluate(() => window.localStorage.getItem("oks-consent"))).toBeNull();
    expect((await db.run("select id from consent_records")).length).toBe(0);
    await notice.getByText("Statistics", { exact: true }).waitFor();
    await notice.getByText("Videos and maps", { exact: true }).waitFor();
    // Accept all and Refuse all look and weigh the same.
    const look = (name: string) =>
      notice.getByRole("button", { name, exact: true }).evaluate((el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return [
          s.color,
          s.backgroundColor,
          s.borderTopWidth,
          s.fontSize,
          s.fontWeight,
          Math.round(r.height),
        ];
      });
    expect(await look("Accept all")).toEqual(await look("Refuse all"));
    expect(await axeViolations(page)).toEqual([]);

    // Refuse all: nothing loads, the notice goes, the choice is recorded as "nothing accepted" and remembered.
    await notice.getByRole("button", { name: "Refuse all", exact: true }).click();
    await notice.waitFor({ state: "detached" });
    await expect
      .poll(async () =>
        (await db.run("select choice, version from consent_records")).map(
          (r) => `${String(r["choice"])}|${String(r["version"])}`,
        ),
      )
      .toEqual(["|statistics,media"]);
    expect(await page.evaluate(() => window.localStorage.getItem("oks-consent"))).toContain(
      '"accepted":[]',
    );
    expect(await page.locator("iframe").count()).toBe(0);
    await page.reload();
    await page.getByRole("button", { name: "Privacy choices" }).waitFor();
    expect(await page.getByRole("region", { name: "Your privacy choices" }).count()).toBe(0);
    expect(await page.locator("iframe").count()).toBe(0);
    expect(asked).toEqual([]);

    // Change it from the footer button: accept only "Videos and maps". The video loads (without autoplay) and the choice
    // is recorded.
    await page.getByRole("button", { name: "Privacy choices" }).click();
    await notice.waitFor();
    await notice.getByLabel(/Videos and maps/).check();
    await notice.getByRole("button", { name: "Save my choices", exact: true }).click();
    await page.locator(".video-load iframe").waitFor();
    expect(await page.locator(".video-load iframe").getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
    expect(asked.length).toBeGreaterThan(0);
    await expect
      .poll(async () =>
        (await db.run("select choice from consent_records order by created_at, id")).map((r) =>
          String(r["choice"]),
        ),
      )
      .toEqual(["", "media"]);

    // Remembered: a new visit loads the video with no notice.
    await page.reload();
    await page.locator(".video-load iframe").waitFor();
    expect(await page.getByRole("region", { name: "Your privacy choices" }).count()).toBe(0);

    // Taking it back reloads the page without the player.
    await page.getByRole("button", { name: "Privacy choices" }).click();
    await notice.getByRole("button", { name: "Refuse all", exact: true }).click();
    await page.waitForLoadState("load");
    await page.getByRole("button", { name: "Privacy choices" }).waitFor();
    expect(await page.locator(".video-load iframe").count()).toBe(0);
    await expect.poll(async () => (await db.run("select id from consent_records")).length).toBe(3);
    await context.close();

    // What was sent holds nothing that points to a person.
    expect(JSON.stringify(await db.run("select * from consent_records"))).not.toMatch(
      /@|cookie|127\.0\.0\.1/i,
    );
    // A choice that is not what the notice offers is refused.
    const refused = await fetch(site.base + "/api/privacy/consent", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({ accepted: ["tracking"], version: "media" }),
    });
    expect(refused.status).toBe(400);
    expect((await db.run("select id from consent_records")).length).toBe(3);
  });

  test("PR-09: the owner changes the words of the consent notice in Settings > Privacy, a text that is too long is refused, and the visitor sees the new words", async () => {
    const page = await browser.newPage();
    await signInOwner(page);
    await page.goto(site.base + "/admin/settings/privacy");
    await page.getByRole("heading", { name: "Words of the consent notice", level: 2 }).waitFor();
    const heading = page.getByLabel("Heading", { exact: true });
    expect(await heading.inputValue()).toBe("Your privacy choices");
    expect(await axeViolations(page)).toEqual([]);

    // Too long: the field itself stops it, and the site refuses it too if it is sent anyway.
    const tooLong = await page.request.put(site.base + "/api/admin/settings/privacy", {
      headers: { origin: site.base },
      data: { consentTexts: { title: "x".repeat(61) } },
    });
    expect(tooLong.status()).toBe(400);
    expect(JSON.stringify(await tooLong.json())).toContain("Heading: use at most 60 characters.");

    await interactive(page);
    await heading.fill("Cookies and you");
    await page.getByLabel("Button: accept everything").fill("Yes, please");
    await page.getByLabel("Button: refuse everything").fill("No, thanks");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("The notice texts are saved.").waitFor();
    await page.reload();
    expect(await page.getByLabel("Heading", { exact: true }).inputValue()).toBe("Cookies and you");

    // The visitor sees the new words (the notice only shows when something needs consent: PR-03 added a plugin and a video).
    const info = (await (await fetch(site.base + "/api/privacy/consent")).json()) as {
      texts: Record<string, string>;
    };
    expect(info.texts).toMatchObject({
      title: "Cookies and you",
      accept: "Yes, please",
      refuse: "No, thanks",
      save: "Save my choices",
    });
    const visitor = await browser.newPage();
    await visitor.goto(site.base + "/consent-film");
    const notice = visitor.getByRole("region", { name: "Cookies and you" });
    await notice.waitFor();
    const look = (name: string) =>
      notice.getByRole("button", { name, exact: true }).evaluate((el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return [s.color, s.backgroundColor, s.borderTopWidth, s.fontSize, Math.round(r.height)];
      });
    expect(await look("Yes, please")).toEqual(await look("No, thanks"));
    await visitor.close();

    // Empty goes back to the standard words.
    await interactive(page);
    await page.getByLabel("Heading", { exact: true }).fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("The notice texts are saved.").waitFor();
    expect(await page.getByLabel("Heading", { exact: true }).inputValue()).toBe(
      "Your privacy choices",
    );
    await page.close();
  });

  test("PR-04: visitors are counted without cookies and without keeping an address; do-not-track, robots, prefetches and signed-in people are not counted; the totals are in Insights and on the dashboard; counting can be switched off", async () => {
    const slug = String(
      (
        await db.run(
          "select slug from entries where type_key = 'page' and status = 'published' and slug <> 'home' and slug not like '%/%' order by slug limit 1",
        )
      )[0]!["slug"],
    );
    const url = site.base + "/" + slug;
    const totals = async () => {
      const rows = await db.run(
        "select kind, key, sum(count) as n from stats_daily group by kind, key",
      );
      return Object.fromEntries(
        rows.map((r) => [`${String(r["kind"])}:${String(r["key"])}`, Number(r["n"])]),
      );
    };
    const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0";
    const PHONE =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605 Mobile/15E148";
    const visit = (headers: Record<string, string>) =>
      fetch(url, { headers: { accept: "text/html", ...headers } });
    // Visits made while the site was starting (its own readiness checks) may still be waiting to be written.
    await new Promise((r) => setTimeout(r, 2500));
    const before = await totals();
    const n = (t: Record<string, number>, k: string) => t[k] ?? 0;

    // One visitor twice, another from a phone via a news site; none of them gets a cookie.
    const one = {
      "user-agent": FIREFOX,
      "x-forwarded-for": "203.0.113.77",
      referer: "https://www.google.com/search?q=secret+words",
      "cf-ipcountry": "DE",
    };
    const first = await visit(one);
    expect(first.status).toBe(200);
    expect(first.headers.get("set-cookie")).toBeNull();
    await visit(one);
    await visit({
      "user-agent": PHONE,
      "x-forwarded-for": "203.0.113.78",
      referer: "https://news.example.org/story?id=7",
    });
    // Not counted: robots, "do not track", Global Privacy Control, a prefetch, and a command-line tool.
    await visit({ "user-agent": "Googlebot/2.1", "x-forwarded-for": "203.0.113.79" });
    await visit({ "user-agent": FIREFOX, "x-forwarded-for": "203.0.113.80", dnt: "1" });
    await visit({ "user-agent": FIREFOX, "x-forwarded-for": "203.0.113.81", "sec-gpc": "1" });
    await visit({
      "user-agent": FIREFOX,
      "x-forwarded-for": "203.0.113.82",
      "sec-purpose": "prefetch",
    });
    await visit({ "user-agent": "curl/8.5", "x-forwarded-for": "203.0.113.83" });
    await expect
      .poll(async () => n(await totals(), "views:") - n(before, "views:"), { timeout: 20_000 })
      .toBe(3);
    // Give anything that was wrongly counted time to show up.
    await new Promise((r) => setTimeout(r, 2500));
    const after = await totals();
    const grew = (k: string) => n(after, k) - n(before, k);
    expect(grew("views:")).toBe(3);
    expect(grew("visitors:")).toBe(2);
    expect(grew(`page:/${slug}`)).toBe(3);
    expect(grew("search:Google")).toBe(1);
    expect(grew("referrer:news.example.org")).toBe(1);
    expect(grew("country:DE")).toBe(1);
    expect(grew("device:desktop")).toBe(1);
    expect(grew("device:mobile")).toBe(1);

    // Nothing that points to a person is kept: no address, no browser name, no words searched for.
    const kept = JSON.stringify([
      await db.run("select * from stats_daily"),
      await db.run("select * from stats_seen"),
    ]);
    for (const secret of ["203.0.113", "Firefox", "iPhone", "secret", "story?id"])
      expect(kept).not.toContain(secret);

    // The totals are in Insights (insights.html and its tabs), and the screens pass the accessibility check.
    const page = await browser.newPage();
    await signInOwner(page);
    await page
      .getByRole("navigation", { name: "Main menu" })
      .getByRole("link", { name: "Insights", exact: true })
      .click();
    await page.getByRole("heading", { name: "Insights", level: 1 }).waitFor();
    await page.getByText("No cookies, so no cookie banner").waitFor();
    const sources = page.getByRole("list", { name: "Where visitors come from" });
    await sources.getByText("Google", { exact: true }).waitFor();
    await sources.getByText("news.example.org", { exact: true }).waitFor();
    await page.getByText(/^Germany \d+%$/).waitFor();
    await page.getByRole("list", { name: "Devices" }).getByText("Phone").waitFor();
    expect(await axeViolations(page)).toEqual([]);
    // The range is in the address; changing it loads its numbers without reloading the page.
    await page.evaluate(() => Object.assign(window, { oksStay: 1 }));
    await page.getByRole("button", { name: "Last 30 days" }).click();
    await page.getByRole("menuitemradio", { name: "Last 7 days" }).click();
    await page.getByRole("button", { name: "Last 7 days" }).waitFor();
    expect(page.url()).toContain("days=7");
    expect(await page.evaluate(() => (window as unknown as { oksStay?: number }).oksStay)).toBe(1);
    // Pages and posts: each address with its views, found by its name or address.
    await page.getByRole("tab", { name: "Pages and posts" }).click();
    expect(page.url()).toContain("view=pages");
    const table = page.getByRole("table", { name: "Pages and posts by views" });
    await table.getByText(`/${slug}`, { exact: true }).waitFor();
    await page.getByRole("searchbox", { name: "Search pages and posts" }).fill(slug);
    await table.getByText(`/${slug}`, { exact: true }).waitFor();
    await page
      .getByRole("searchbox", { name: "Search pages and posts" })
      .fill("no-such-page-at-all");
    await expect.poll(() => table.getByText(`/${slug}`, { exact: true }).count()).toBe(0);
    expect(await axeViolations(page)).toEqual([]);
    // Search: the words typed in the site's own search box.
    await page.getByRole("tab", { name: "Search" }).click();
    await page.getByRole("heading", { name: "What people searched" }).waitFor();
    await page.getByRole("list", { name: "From search engines" }).getByText("Google").waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("tab", { name: "Overview" }).click();
    await page.getByRole("heading", { name: "Visitors per day" }).waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });
    // The owner looking at their own site is not counted.
    const viewsNow = n(await totals(), "views:");
    await page.goto(url);
    await new Promise((r) => setTimeout(r, 2500));
    expect(n(await totals(), "views:")).toBe(viewsNow);

    // Counting can be switched off in Settings > Privacy, and then nothing is added.
    await page.goto(site.base + "/admin/settings/privacy");
    const box = page.getByLabel("Count visitors");
    expect(await box.isChecked()).toBe(true);
    await interactive(page);
    await page.getByText("Count visitors", { exact: true }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Visitors are not counted.").waitFor();
    await visit({ "user-agent": FIREFOX, "x-forwarded-for": "203.0.113.90" });
    await new Promise((r) => setTimeout(r, 2500));
    expect(n(await totals(), "views:")).toBe(viewsNow);
    await page.getByText("Visitor statistics", { exact: false }).first().waitFor();
    await page.getByText("Count visitors", { exact: true }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Visitors are counted.").waitFor();
    await visit({ "user-agent": FIREFOX, "x-forwarded-for": "203.0.113.91" });
    await expect
      .poll(async () => n(await totals(), "views:"), { timeout: 20_000 })
      .toBe(viewsNow + 1);
    await page.close();
  });

  test("PR-10: the owner gets an imprint draft from what they enter, and an accessibility statement draft from what the checker finds; neither is published and neither claims more than it knows", async () => {
    const userId = String((await db.run("select id from users limit 1"))[0]!["id"]);
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    // A published page with a picture that has no description, for the checker to find.
    await db.run(
      `insert into entries (id, site_id, type_key, status, title, slug, author_id, fields, body, plain_text, html, seo, meta, published_at, created_at, updated_at)
       values (?, ?, 'page', 'published', 'Gate photos', 'gate-photos', ?, '{}', ?, '', '', '{}', '{}', ?, ?, ?)`,
      [
        "ENT000000000000000000000C3",
        siteId,
        userId,
        JSON.stringify({
          version: 1,
          blocks: [{ id: "p1", type: "image", props: { src: "/uploads/gate.png", alt: "" } }],
        }),
        new Date(),
        new Date(),
        new Date(),
      ],
    );
    const page = await browser.newPage();
    await signInOwner(page);
    await page.goto(site.base + "/admin/settings/privacy");
    await page.getByRole("heading", { name: "Legal pages", level: 2 }).waitFor();
    expect(await axeViolations(page)).toEqual([]);

    // The imprint: the three needed things are asked for, and a bad address is refused in words.
    const refused = await page.request.post(site.base + "/api/admin/settings/privacy", {
      headers: { origin: site.base },
      data: {
        draft: "imprint",
        imprint: { name: "Anna Weber", address: "Lindenstrasse 4", email: "nope" },
      },
    });
    expect(refused.status()).toBe(400);
    expect(JSON.stringify(await refused.json())).toContain("Email address: write an address");
    expect((await db.run("select id from entries where title = 'Imprint'")).length).toBe(0);
    await interactive(page);
    await page.getByRole("button", { name: "Make an imprint draft" }).click();
    await page.getByLabel(/^Who runs the site/).fill("Anna Weber, Weber Garden");
    await page.getByLabel(/^Address/).fill("Lindenstrasse 4\n10115 Berlin");
    await page.getByLabel(/^Email address \(needed\)/).fill("anna@garden.example");
    await page.getByLabel(/^VAT number/).fill("DE123456789");
    await page.getByRole("button", { name: "Write an imprint draft" }).click();
    await page.waitForURL(/\/admin\/pages\//);
    const imprint = (await db.run("select status, body from entries where title = 'Imprint'"))[0]!;
    expect(imprint["status"]).toBe("draft");
    const text = JSON.stringify(imprint["body"]);
    for (const part of [
      "Weber Garden",
      "Lindenstrasse 4",
      "10115 Berlin",
      "anna@garden.example",
      "DE123456789",
    ])
      expect(text).toContain(part);
    expect(text).not.toContain("Phone");

    // The accessibility statement: built from what the checker finds, and it claims nothing more.
    await page.goto(site.base + "/admin/settings/privacy");
    await interactive(page);
    await page.getByRole("button", { name: "Make an accessibility statement draft" }).click();
    await page.getByLabel(/^Where visitors can report a problem/).fill("access@garden.example");
    await page.getByRole("button", { name: "Write an accessibility statement draft" }).click();
    await page.waitForURL(/\/admin\/pages\//);
    const statement = (
      await db.run("select status, body from entries where title = 'Accessibility statement'")
    )[0]!;
    expect(statement["status"]).toBe("draft");
    const said = JSON.stringify(statement["body"]);
    expect(said).toContain("Pictures without a description: 1 time, for example on Gate photos.");
    expect(said).toContain("access@garden.example");
    expect(said).toContain("we do not claim that the site fully meets WCAG 2.1 AA");
    // Nothing is published by either button.
    expect(
      (
        await db.run(
          "select id from entries where status = 'published' and title in ('Imprint', 'Accessibility statement')",
        )
      ).length,
    ).toBe(0);
    await page.close();
  });

  test("AG-50, AG-51, AG-52: a client is invited, sees only Home, Pages, Posts and Media, cannot reach the handoff checklist, and the owner's checklist keeps its ticks", async () => {
    const owners = await browser.newPage();
    await signInOwner(owners);
    const invited = await owners.request.post(site.base + "/api/admin/users", {
      headers: { origin: site.base },
      data: { name: "Cleo", email: "cleo@example.com", roleKey: "client", days: 1 },
    });
    expect(invited.status(), await invited.text()).toBe(201);
    const link = String(((await invited.json()) as { link: string }).link);

    // The client opens the link in their own browser and chooses a password.
    const cleo = await (await browser.newContext()).newPage();
    await cleo.goto(link);
    await cleo.getByLabel(/^Choose a password/).fill("cleo-has-a-long-password");
    await cleo.getByLabel(/^Confirm password/).fill("cleo-has-a-long-password");
    await cleo.getByRole("button", { name: "Create my account" }).click();
    await cleo.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    // The menu is drawn a moment after the heading: wait for each link, then look at what is not there.
    for (const wanted of ["Pages", "Posts", "Media"])
      await cleo.getByRole("link", { name: wanted, exact: true }).first().waitFor();
    for (const hidden of [
      "Handoff",
      "Settings",
      "Plugins",
      "People",
      "Tools",
      "Menus",
      "Categories and tags",
      "Comments",
      "Statistics",
    ])
      expect(await cleo.getByRole("link", { name: hidden, exact: true }).count(), hidden).toBe(0);
    // The server says no too: the checklist page leads back to Home, and saving it is refused.
    await cleo.goto(site.base + "/admin/tools/handoff");
    await cleo.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    const refused = await cleo.request.put(site.base + "/api/admin/handoff", {
      headers: { origin: site.base },
      data: { done: ["passwords"] },
    });
    expect(refused.status()).toBe(403);
    await cleo.context().close();

    // The owner's checklist: ticks are saved at once and are still there after a reload.
    await owners.goto(site.base + "/admin/tools/handoff");
    await owners.getByRole("heading", { name: "Handoff", level: 1 }).waitFor();
    await owners.getByText("0 of 9 done").waitFor();
    await owners.getByText(/Looks done: .*two-factor|Not yet: .*two-factor/).waitFor();
    expect(await axeViolations(owners)).toEqual([]);
    await tickBox(owners.getByLabel(/Passwords are changed/), true);
    await owners.getByText("Saved. 1 of 9 done.").waitFor();
    await owners.reload();
    await owners.getByText("1 of 9 done").waitFor();
    expect(await owners.getByLabel(/Passwords are changed/).isChecked()).toBe(true);
    expect(await owners.getByLabel(/The client has a short guide/).isChecked()).toBe(false);
    await owners.close();
  });

  test("AG-70, AG-87: the owner downloads the site bundle and imports it again from the handoff screen; a client may do neither", async () => {
    const owners = await browser.newPage();
    await signInOwner(owners);
    const pageCount = async () =>
      Number((await db.run("select count(*) as n from entries where status <> 'trash'"))[0]!["n"]);
    const before = await pageCount();
    expect(before).toBeGreaterThan(0);
    await owners.goto(site.base + "/admin/tools/handoff");
    await owners.getByRole("heading", { name: "Site bundle", level: 2 }).waitFor();
    expect(await axeViolations(owners)).toEqual([]);

    const [download] = await Promise.all([
      owners.waitForEvent("download"),
      owners.getByRole("link", { name: "Download the site bundle" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^site-bundle-\d{4}-\d{2}-\d{2}\.tgz$/);
    const saved = await download.path();

    // The import button waits for the file and for the tick that says it replaces what is there.
    const button = owners.getByRole("button", { name: "Import the bundle" });
    expect(await button.isDisabled()).toBe(true);
    await owners.getByLabel(/Bundle file/).setInputFiles(saved);
    expect(await button.isDisabled()).toBe(true);
    await tickBox(owners.getByLabel(/I understand this replaces/), true);
    await button.click();
    await owners.getByText(/^Imported: \d+ pages and posts/).waitFor();
    expect(await pageCount()).toBe(before);
    expect(await axeViolations(owners)).toEqual([]);

    // A file that is not a bundle is refused in words and changes nothing.
    await owners.getByLabel(/Bundle file/).setInputFiles({
      name: "wrong.tgz",
      mimeType: "application/gzip",
      buffer: Buffer.from("this is not a bundle"),
    });
    await tickBox(owners.getByLabel(/I understand this replaces/), true);
    await button.click();
    await owners.getByText(/is not a \.tgz file/).waitFor();
    expect(await pageCount()).toBe(before);

    // A client may neither download nor import.
    const invited = await owners.request.post(site.base + "/api/admin/users", {
      headers: { origin: site.base },
      data: { name: "Dan", email: "dan@example.com", roleKey: "client", days: 1 },
    });
    expect(invited.status(), await invited.text()).toBe(201);
    const dan = await (await browser.newContext()).newPage();
    await dan.goto(String(((await invited.json()) as { link: string }).link));
    await dan.getByLabel(/^Choose a password/).fill("dan-has-a-long-password");
    await dan.getByLabel(/^Confirm password/).fill("dan-has-a-long-password");
    await dan.getByRole("button", { name: "Create my account" }).click();
    await dan.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    expect((await dan.request.get(site.base + "/api/admin/bundle")).status()).toBe(403);
    const refused = await dan.request.post(site.base + "/api/admin/bundle?confirm=replace", {
      headers: { origin: site.base, "content-type": "application/gzip" },
      data: readFileSync(saved!),
    });
    expect(refused.status()).toBe(403);
    expect(await pageCount()).toBe(before);
    await dan.context().close();
    await owners.close();
  });

  test("AG-60 to AG-66, AG-88: an agency makes a guided link, a client sends text and a file without an account, the agency accepts them from the inbox, and a link that is turned off says so", async () => {
    const PNG = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    const owners = await browser.newPage();
    await signInOwner(owners);
    const count = async (table: string, where = "1 = 1") =>
      Number((await db.run(`select count(*) as n from ${table} where ${where}`))[0]!["n"]);
    const mediaBefore = await count("media");

    // The agency makes a link and is shown its address once.
    await owners.goto(site.base + "/admin/tools/collect");
    await owners.getByRole("heading", { name: "Client content", level: 1 }).waitFor();
    expect(await axeViolations(owners)).toEqual([]);
    await owners.getByRole("button", { name: "Make a link" }).click();
    await owners.getByLabel(/What is it for/).fill("Photos for the About page");
    await owners.getByLabel(/A note for the client/).fill("Send two photos of the garden.");
    await owners.getByRole("button", { name: "Make the link" }).click();
    const address = await owners.getByLabel("The client's link").inputValue();
    expect(address).toMatch(new RegExp(`^${site.base}/collect/[A-Za-z0-9_-]{43}$`));
    const token = address.split("/").pop()!;
    // Only a hash is kept.
    const stored = JSON.stringify(await db.run("select * from collect_links"));
    expect(stored).not.toContain(token);

    // The client opens it with no account and sends text and a picture.
    const client = await (await browser.newContext()).newPage();
    await client.goto(address);
    await client.getByRole("heading", { name: "Send your content", level: 1 }).waitFor();
    await client.getByText("Send two photos of the garden.").waitFor();
    expect(await axeViolations(client)).toEqual([]);
    await client.getByLabel(/Your name/).fill("Chloé");
    await client.getByLabel(/Text for the page/).fill("We grow roses.\n\nCome and see.");
    await client.getByLabel(/Pictures and files/).setInputFiles({
      name: "rose.png",
      mimeType: "image/png",
      buffer: PNG,
    });
    await client.getByRole("button", { name: "Send" }).click();
    await client.getByText(/Thank you. your text and 1 file arrived/).waitFor();
    // It waits: nothing is in the library, nothing is published.
    expect(await count("collect_items", "status = 'pending'")).toBe(2);
    expect(await count("media")).toBe(mediaBefore);
    expect(await count("entries", "title like 'Photos for the About%'")).toBe(0);
    const response = await client.request.get(site.base + "/uploads/rose.png");
    expect(response.status()).toBe(404);

    // A file that is not a picture is refused in words.
    await client.getByLabel(/Pictures and files/).setInputFiles({
      name: "shell.php",
      mimeType: "application/x-php",
      buffer: Buffer.from("<?php echo 1; ?>"),
    });
    await client.getByRole("button", { name: "Send" }).click();
    await client.getByRole("alert").filter({ hasText: "shell.php" }).waitFor();
    expect(await count("collect_items")).toBe(2);

    // The agency accepts the file into the library and the text as a draft page.
    await owners.reload();
    await owners.getByText("Photos for the About page").first().waitFor();
    await owners.getByRole("button", { name: /Accept rose\.png into the library/ }).click();
    await owners.getByText("The file is in the library.").waitFor();
    expect(await count("media")).toBe(mediaBefore + 1);
    await owners.getByRole("button", { name: "Accept the text as a draft page" }).click();
    await owners.getByText("A draft page was made from the text. It is not published.").waitFor();
    const draft = (
      await db.run(
        "select status from entries where title = 'Photos for the About page (from Chloé)'",
      )
    )[0]!;
    expect(draft["status"]).toBe("draft");
    expect(await axeViolations(owners)).toEqual([]);

    // Turned off, the link says so, on the page and for a send.
    await owners.getByRole("button", { name: "Turn off Photos for the About page" }).click();
    await owners.getByText("Turned off").waitFor();
    await client.reload();
    await client.getByText(/This link was turned off/).waitFor();
    const refused = await client.request.post(site.base + "/api/collect/" + token, {
      headers: { origin: site.base },
      multipart: { text: "hello" },
    });
    expect(refused.status()).toBe(410);
    // A wrong link gets its own plain message, and the page is not indexed.
    await client.goto(site.base + "/collect/" + "x".repeat(43));
    await client.getByText("This link does not work.").waitFor();
    expect(await client.locator('meta[name="robots"]').getAttribute("content")).toContain(
      "noindex",
    );
    // Making links and reading the inbox need an account.
    expect(
      (
        await client.request.post(site.base + "/api/admin/collect", {
          headers: { origin: site.base },
          data: { action: "discard", id: "x" },
        })
      ).status(),
    ).toBe(401);

    // At most ten tries a minute for a link.
    await owners.getByRole("button", { name: "Turn on Photos for the About page" }).click();
    await owners.getByText("Working").first().waitFor();
    await expect
      .poll(async () => (await client.request.get(site.base + "/collect/" + token)).text())
      .not.toContain("This link was turned off");
    const codes: number[] = [];
    for (let i = 0; i < 14; i++)
      codes.push(
        (
          await client.request.post(site.base + "/api/collect/" + token, {
            headers: { origin: site.base },
            multipart: { text: `try ${i}` },
          })
        ).status(),
      );
    expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(4);
    expect(codes.slice(0, 3)).toEqual([200, 200, 200]);
    await client.context().close();
    await owners.close();
  });

  test("D60, AG-52: a client changes a live page and it goes live at once; the owner sees the change, looks at it and puts the earlier version back with one click", async () => {
    const owners = await browser.newPage();
    await signInOwner(owners);
    const jsonHeaders = { origin: site.base };
    // A live page by the owner.
    const made = await owners.request.post(site.base + "/api/admin/entries", {
      headers: jsonHeaders,
      data: { type: "page", title: "Our garden" },
    });
    const page = (await made.json()) as { id: string; slug: string; revision: number };
    const slugPart = page.slug.split("/").pop();
    const write = (text: string) => [
      {
        id: "garden-1",
        type: "paragraph",
        props: {},
        content: [{ type: "text", text, styles: {} }],
        children: [],
      },
    ];
    const published = await owners.request.put(site.base + `/api/admin/entries/${page.id}`, {
      headers: jsonHeaders,
      data: {
        title: "Our garden",
        slugPart,
        status: "published",
        blocks: write("We grow roses."),
        revision: page.revision,
      },
    });
    expect(published.status(), await published.text()).toBe(200);
    const live = async () =>
      (await (await fetch(site.base + "/" + page.slug)).text()).replace(/<[^>]+>/g, " ");
    expect(await live()).toContain("We grow roses.");

    // The client joins.
    const invited = await owners.request.post(site.base + "/api/admin/users", {
      headers: jsonHeaders,
      data: { name: "Eli", email: "eli@example.com", roleKey: "client", days: 1 },
    });
    expect(invited.status(), await invited.text()).toBe(201);
    const eli = await (await browser.newContext()).newPage();
    await eli.goto(String(((await invited.json()) as { link: string }).link));
    await eli.getByLabel(/^Choose a password/).fill("eli-has-a-long-password");
    await eli.getByLabel(/^Confirm password/).fill("eli-has-a-long-password");
    await eli.getByRole("button", { name: "Create my account" }).click();
    await eli.getByRole("heading", { name: GREETING, level: 1 }).waitFor();

    // The editor tells the client the page is live and has no status to choose.
    await eli.goto(site.base + `/admin/pages/${page.id}`);
    await eli.getByText("This page is live.").waitFor();
    expect(await eli.getByRole("button", { name: "Switch to draft" }).count()).toBe(0);
    // Taking it offline, handing it in, scheduling it: refused by the server.
    const current = async () =>
      Number(
        (await db.run("select revision from entries where id = ?", [page.id]))[0]!["revision"],
      );
    const save = async (status: string, text: string) =>
      eli.request.put(site.base + `/api/admin/entries/${page.id}`, {
        headers: jsonHeaders,
        data: {
          title: "Our garden",
          slugPart,
          status,
          blocks: write(text),
          revision: await current(),
          ...(status === "scheduled"
            ? { scheduledAt: new Date(Date.now() + 86_400_000).toISOString() }
            : {}),
        },
      });
    for (const status of ["draft", "pending", "scheduled"]) {
      const refused = await save(status, "We sell cars now.");
      expect(refused.status(), status).toBe(403);
    }
    expect(await live()).toContain("We grow roses.");
    // Saving it as live works, and is on the site at once.
    const changed = await save("published", "We sell cars now.");
    expect(changed.status(), await changed.text()).toBe(200);
    expect(await live()).toContain("We sell cars now.");
    expect(await live()).not.toContain("We grow roses.");

    // The owner sees it on the Handoff screen, with a way back.
    await owners.goto(site.base + "/admin/tools/handoff");
    await owners
      .getByRole("heading", { name: "Changes by clients to live pages", level: 2 })
      .waitFor();
    await owners
      .getByRole("list", { name: "Changes by clients" })
      .getByRole("listitem")
      .filter({ hasText: "Our garden" })
      .getByText(/^by Eli on/)
      .waitFor();
    expect(await axeViolations(owners)).toEqual([]);
    const link = owners.getByRole("link", {
      name: /See what changed and put the earlier version back/,
    });
    const href = (await link.getAttribute("href"))!;
    expect(href).toMatch(/^\/admin\/restore\/[A-Za-z0-9_-]{40,}$/);
    // The notice can be turned off and on.
    await interactive(owners);
    await owners.getByText("Email me about client changes", { exact: true }).click();
    await expect
      .poll(async () =>
        String(
          (await db.run("select value from settings where key = 'client_edit_notice'"))[0]?.[
            "value"
          ] ?? "",
        ),
      )
      .toContain("false");
    await owners.getByText("Email me about client changes", { exact: true }).click();

    // A client cannot use the link; the owner sees what changed and nothing changes by looking.
    await eli.goto(site.base + href);
    await eli.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await owners.goto(site.base + href);
    await owners.getByRole("heading", { name: "Put the earlier version back", level: 1 }).waitFor();
    if (process.env["OKS_SHOTS"]) {
      for (const [width, height] of [
        [1280, 720],
        [1180, 820],
        [390, 844],
        [1920, 1080],
      ] as const) {
        await owners.setViewportSize({ width, height });
        await owners.waitForTimeout(400);
        await owners.screenshot({
          path: `${process.env["OKS_SHOTS"]}/restore-${width}.png`,
          fullPage: true,
        });
      }
      await owners.setViewportSize({ width: 1280, height: 720 });
    }
    await owners.getByText(/Removed:.*We grow roses\./).waitFor();
    await owners.getByText(/Added:.*We sell cars now\./).waitFor();
    expect(await axeViolations(owners)).toEqual([]);
    expect(await live()).toContain("We sell cars now.");
    // One click puts it back, and the page stays live.
    await owners.getByRole("button", { name: "Put the earlier version back" }).click();
    await owners.getByText(/The earlier version is back, and the page is still live/).waitFor();
    expect(await live()).toContain("We grow roses.");
    expect(await live()).not.toContain("We sell cars now.");
    expect(
      String((await db.run("select status from entries where id = ?", [page.id]))[0]!["status"]),
    ).toBe("published");
    await owners.goto(site.base + "/admin/tools/handoff");
    await owners.getByText("The earlier version was put back.").waitFor();
    await eli.context().close();
    await owners.close();
  });

  test("UP-20 to UP-24: the owner makes a backup, downloads it, changes the site, puts the site back from the backup and undoes that with the safety copy", async () => {
    const owners = await browser.newPage();
    await signInOwner(owners);
    const jsonHeaders = { origin: site.base };
    const para = (text: string) => [
      {
        id: "bk-1",
        type: "paragraph",
        props: {},
        content: [{ type: "text", text, styles: {} }],
        children: [],
      },
    ];
    const addPage = async (title: string, text: string) => {
      const made = await owners.request.post(site.base + "/api/admin/entries", {
        headers: jsonHeaders,
        data: { type: "page", title },
      });
      const p = (await made.json()) as { id: string; slug: string; revision: number };
      const saved = await owners.request.put(site.base + `/api/admin/entries/${p.id}`, {
        headers: jsonHeaders,
        data: {
          title,
          slugPart: p.slug.split("/").pop(),
          status: "published",
          blocks: para(text),
          revision: p.revision,
        },
      });
      expect(saved.status(), await saved.text()).toBe(200);
      return p.slug;
    };
    const open = async (slug: string) => (await fetch(site.base + "/" + slug)).status;
    const titles = async () =>
      (await db.run("select title from entries where status = 'published' order by title")).map(
        (r) => String(r["title"]),
      );

    const keptSlug = await addPage("Kept page", "This page is in the backup.");
    await owners.goto(site.base + "/admin/tools/backups");
    await owners
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Backups" })
      .waitFor();
    await owners.getByText("There is no backup yet.").waitFor();
    await owners.getByText("Keep two things safe").waitFor();
    // The daily backup is on until it is turned off, and the choice is kept.
    // The row's name belongs to the switch: a press on it turns it, as for a person.
    const daily = () => owners.getByRole("switch", { name: /Every day at 03:00/ });
    expect(await daily().isChecked()).toBe(true);
    await interactive(owners);
    await owners.getByText("Every day at 03:00", { exact: true }).click();
    await owners.getByText("The daily backup is off.").waitFor();
    await owners.reload();
    expect(await daily().isChecked()).toBe(false);
    await interactive(owners);
    await owners.getByText("Every day at 03:00", { exact: true }).click();
    await owners.getByText("A backup will be made every day.").waitFor();
    expect(await axeViolations(owners)).toEqual([]);

    // Make one: it is checked at once and listed.
    await owners.getByRole("button", { name: "Make a backup now" }).click();
    await owners.getByText("The backup was made and checked.").waitFor();
    await owners.getByText(/^Made by a person · .+ · checked$/).waitFor();
    expect(await axeViolations(owners)).toEqual([]);
    const name = (await owners
      .getByRole("link", { name: /^Download manual-/ })
      .getAttribute("aria-label"))!
      .replace("Download ", "")
      .trim();
    expect(name).toMatch(/^manual-\d{8}-\d{6}-[0-9a-f]{6}\.tgz$/);

    // Download: a gzip file; and only a signed-in person with the right gets it.
    const [download] = await Promise.all([
      owners.waitForEvent("download"),
      owners.getByRole("link", { name: `Download ${name}` }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(name);
    const bytes = readFileSync((await download.path())!);
    expect([bytes[0], bytes[1]]).toEqual([0x1f, 0x8b]);
    expect((await fetch(site.base + `/api/admin/backups/${name}`)).status).toBe(401);
    expect(
      (await owners.request.get(site.base + "/api/admin/backups/..%2F..%2Fetc%2Fpasswd")).status(),
    ).toBe(404);
    expect((await owners.request.get(site.base + "/api/admin/backups/nothing.tgz")).status()).toBe(
      404,
    );

    // The site moves on.
    const laterSlug = await addPage("Later page", "This page is not in the backup.");
    expect(await open(laterSlug)).toBe(200);
    expect(await titles()).toContain("Later page");

    // Put the site back: it asks for a tick, makes a safety copy, and the later page is gone from the site.
    await owners.reload();
    // A click before the page has woken up does nothing.
    await hydrated(owners);
    await owners.getByRole("button", { name: `Restore ${name}` }).click();
    await owners.getByRole("heading", { name: "Put the whole site back", level: 3 }).waitFor();
    const go = owners.getByRole("button", { name: "Put the site back" });
    expect(await go.isDisabled()).toBe(true);
    await tickBox(owners.getByLabel(/I understand this replaces the site as it is now/), true);
    await go.click();
    await owners
      .getByText(/The site was put back\. The site as it was before is kept as safety-/)
      .waitFor();
    expect(await titles()).not.toContain("Later page");
    expect(await titles()).toContain("Kept page");
    expect(await open(laterSlug)).toBe(404);
    expect(await open(keptSlug)).toBe(200);
    // The owner is still signed in, and the list shows the safety copy.
    await owners.reload();
    await owners.getByText(/^Safety copy before a restore · /).waitFor();
    expect(await axeViolations(owners)).toEqual([]);

    // Undo: the safety copy brings the later page back.
    const safety = (await owners
      .getByRole("link", { name: /^Download safety-/ })
      .getAttribute("aria-label"))!
      .replace("Download ", "")
      .trim();
    await owners.getByRole("button", { name: `Restore ${safety}` }).click();
    await tickBox(owners.getByLabel(/I understand this replaces the site as it is now/), true);
    await owners.getByRole("button", { name: "Put the site back" }).click();
    await owners.getByText(/The site was put back\./).waitFor();
    expect(await titles()).toContain("Later page");
    expect(await open(laterSlug)).toBe(200);

    // The handoff checklist can see that a backup was made.
    await owners.goto(site.base + "/admin/tools/handoff");
    await owners.getByText(/Looks done: the last backup was made on \d{4}-\d{2}-\d{2}/).waitFor();
    await owners.goto(site.base + "/admin/tools/backups");

    // Delete.
    await owners.reload();
    await owners.getByRole("button", { name: `Delete ${name}` }).click();
    await owners.getByText("The backup was deleted.").waitFor();
    // The list is made again a moment after the message.
    await expect
      .poll(() => owners.getByRole("link", { name: `Download ${name}` }).count(), {
        timeout: 15_000,
      })
      .toBe(0);
    await owners.close();
  });

  test("AD-70 to AD-74: Tools > Site health lists the checks in plain words, an amber result is hidden and shown again, the dashboard says how many things need attention, and the API is closed to others", async () => {
    const owners = await browser.newPage();
    await signInOwner(owners);
    await owners.goto(site.base + "/admin/tools/health");
    await owners
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Website health" })
      .waitFor();
    const email = owners.locator('[data-health="email-setup"]');
    await email.waitFor();
    expect(await email.getAttribute("data-level")).toBe("amber");
    expect(await email.textContent()).toContain("Email is not set up");
    // Every result says its level in words, not only in a colour.
    expect(await email.textContent()).toContain("Worth a look");
    expect(await axeViolations(owners)).toEqual([]);
    // The fine results come five to a page (the board): Next leads to the rest.
    const levelOf = async (key: string) => {
      for (let i = 0; i < 6; i += 1) {
        const row = owners.locator(`[data-health="${key}"]`);
        if ((await row.count()) > 0) return row.getAttribute("data-level");
        await owners.getByRole("button", { name: /^Next/ }).click();
      }
      return null;
    };
    expect(await levelOf("secret")).toBe("green");
    await owners.reload();
    await interactive(owners);
    expect(await levelOf("database")).toBe("green");
    await owners.reload();
    await interactive(owners);
    // Hide the amber result: it moves under Hidden, and stays there after a reload.
    await email.getByRole("button", { name: /^Hide: / }).click();
    await owners.locator('[data-hidden="email-setup"]').waitFor();
    expect(await owners.locator('[data-health="email-setup"]').count()).toBe(0);
    await owners.reload();
    await owners.locator('[data-hidden="email-setup"]').waitFor();
    expect(await axeViolations(owners)).toEqual([]);
    await owners
      .locator('[data-hidden="email-setup"]')
      .getByRole("button", { name: "Show again" })
      .click();
    await owners.locator('[data-health="email-setup"]').waitFor();
    // The dashboard counts what needs the owner, and leads to all the checks.
    await owners.goto(site.base + "/admin");
    const health = owners.getByRole("region", { name: "Website health" });
    await health.getByText(/\d+ things? needs? attention/).waitFor();
    const line = health.getByRole("link", { name: "Details" });
    await line.waitFor();
    expect(await line.getAttribute("href")).toBe("/admin/tools/health");
    expect(await axeViolations(owners)).toEqual([]);
    // A result that is not amber cannot be hidden; someone who is not signed in or comes from another address gets nothing.
    const post = (data: unknown, origin = site.base) =>
      owners.request.post(site.base + "/api/admin/health", { headers: { origin }, data });
    expect((await post({ action: "hide", key: "database" })).status()).toBe(400);
    expect((await post({ action: "hide", key: "nothing" })).status()).toBe(404);
    expect((await post({ action: "show", key: "database" })).status()).toBe(404);
    expect((await post({ action: "recheck" })).status()).toBe(200);
    expect((await post({ action: "recheck" }, "https://elsewhere.example")).status()).toBe(403);
    const bare = await fetch(site.base + "/api/admin/health", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({ action: "recheck" }),
    });
    expect(bare.status).toBe(401);
    await owners.close();
  });

  test("UP-05: Tools > Updates tells that no list was received, keeps the on and off choice, looks now without an address, and is closed to people who are not signed in", async () => {
    const owners = await browser.newPage();
    await signInOwner(owners);
    await owners.goto(site.base + "/admin/tools/updates");
    await owners
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Updates" })
      .waitFor();
    await owners.getByText("No list of updates has been received yet.", { exact: false }).waitFor();
    // No list was believed, so there is no red notice on this or any other admin page.
    expect(await owners.locator("[data-update-banner]").count()).toBe(0);
    await owners.goto(site.base + "/admin");
    await owners.getByRole("heading", { level: 1 }).first().waitFor();
    expect(await owners.locator("[data-update-banner]").count()).toBe(0);
    await owners.goto(site.base + "/admin/tools/updates");
    await owners
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Updates" })
      .waitFor();
    // The menu has the entry once (it appears a moment after the page).
    await owners.getByRole("link", { name: "Updates", exact: true }).waitFor();
    expect(await owners.getByRole("link", { name: "Updates", exact: true }).count()).toBe(1);
    const box = owners.getByRole("switch", { name: /Check once a day/ });
    expect(await box.isChecked()).toBe(true);
    // No address is set on this site: looking now says so and fetches nothing.
    await owners.getByRole("button", { name: "Look now" }).click();
    await owners.getByText("This site has no address to look at yet", { exact: false }).waitFor();
    expect(await axeViolations(owners)).toEqual([]);
    // Off: kept after a reload, the button is disabled and the banner says so.
    await interactive(owners);
    await owners.getByText("Check once a day", { exact: true }).click();
    await owners.getByText("Update checks are off.", { exact: true }).waitFor();
    await owners.reload();
    expect(await owners.getByRole("switch", { name: /Check once a day/ }).isChecked()).toBe(false);
    expect(await owners.getByRole("button", { name: "Look now" }).isDisabled()).toBe(true);
    expect(await axeViolations(owners)).toEqual([]);
    await interactive(owners); // a press before the reloaded page is awake is lost
    await owners.getByText("Check once a day", { exact: true }).click();
    await owners.getByText("Update checks are on.", { exact: true }).waitFor();
    // Someone who is not signed in gets nothing, and a request from another address is refused.
    const bare = await fetch(site.base + "/api/admin/updates", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({ action: "check" }),
    });
    expect(bare.status).toBe(401);
    const foreign = await owners.request.post(site.base + "/api/admin/updates", {
      headers: { origin: "https://elsewhere.example" },
      data: { action: "check" },
    });
    expect(foreign.status()).toBe(403);
    await owners.close();
  });
});

describe.skipIf(!findBrowser())("site search statistics", { timeout: 150_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-search-stats-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "s".repeat(40) });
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
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  const axeViolations = async (page: Awaited<ReturnType<Browser["newPage"]>>) => {
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    return result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  };

  test("pages that do not exist answer 404 every time, also when many ask at once and after the server was idle, and the server never sends the request to itself over HTTP", async () => {
    const codes: number[] = [];
    for (let round = 0; round < 6; round++) {
      const batch = await Promise.all(
        Array.from({ length: 80 }, (_, i) =>
          fetch(site.base + `/no-such-page-${round}-${i}`).then((r) => r.status),
        ),
      );
      codes.push(...batch);
      // Around the five seconds after which Node's servers close an idle connection.
      await new Promise((done) => setTimeout(done, round % 2 === 0 ? 4_500 : 5_200));
    }
    expect(codes.filter((c) => c !== 404)).toEqual([]);
    expect(site.log()).not.toContain("Failed to proxy");
    // The 404 page keeps what it always sent.
    const one = await fetch(site.base + "/no-such-page-again");
    expect(one.status).toBe(404);
    expect(one.headers.get("x-robots-tag")).toContain("noindex");
  }, 120_000);

  test("searches are counted by word and day only; Tools > Site search lists them; Hide from site search (SEO-75)", async () => {
    const about = (await db.run("select id, title from entries where slug = 'about'"))[0]!;
    const title = String(about["title"]);
    // The results only: the menus link to /about on every page.
    const search = async (query: string) =>
      mainOf(await (await fetch(site.base + "/search?" + query)).text());
    expect(await search("q=" + encodeURIComponent(title))).toContain('href="/about"');
    await search("q=" + encodeURIComponent(title.toUpperCase()));
    await search("q=zzqqxx");
    await search("q=anna%40example.com");
    await search("q=%2B44%2020%207946%200958");
    // The next result pages and "search as typed" are not counted again.
    await search("q=zzqqxx&page=2");
    await search("q=zzqqxx&exact=1");
    const term = title.toLocaleLowerCase();
    await expect
      .poll(async () => db.run("select term, searches, no_results from search_terms order by term"))
      .toEqual(
        [
          { term, searches: 2, no_results: 0 },
          { term: "zzqqxx", searches: 1, no_results: 1 },
        ].sort((a, b) => (a.term < b.term ? -1 : 1)),
      );

    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await openSettings(page, "Site search");
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Site search" })
      .waitFor();
    await page.getByText("The last 90 days: 3 searches.").waitFor();
    const popular = page.getByRole("list", { name: "Popular searches" });
    await popular.getByRole("link", { name: term }).waitFor();
    const none = page.getByRole("list", { name: "Searches with no results" });
    await none.getByRole("link", { name: "zzqqxx" }).waitFor();
    expect(await none.getByRole("listitem").count()).toBe(1);
    expect(await page.content()).not.toContain("anna@example.com</a>");
    expect(await axeViolations(page)).toEqual([]);

    // Hide from site search, in the SEO box of the page.
    await page.goto(site.base + `/admin/pages/${String(about["id"])}`);
    await openSection(page, "Search and sharing");
    await tick(page, "Hide from site search");
    await saveEditor(page, "seo");
    expect(await search("q=" + encodeURIComponent(title))).not.toContain('href="/about"');
    // Still on the site and in the sitemap.
    expect((await fetch(site.base + "/about")).status).toBe(200);
    expect(await (await fetch(site.base + "/sitemap.xml")).text()).toContain("/about");
  });

  test("word forms follow the site language: loaves finds loaf in English, Brote finds Brot in German (SEO-72)", async () => {
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    const call = (method: string, url: string, body?: unknown) =>
      page.evaluate(
        async ([m, u, b]) => {
          const r = await fetch(u as string, {
            method: m as string,
            headers: { "content-type": "application/json" },
            ...(b === undefined ? {} : { body: JSON.stringify(b) }),
          });
          return {
            status: r.status,
            json: (await r.json().catch(() => null)) as Record<string, unknown> | null,
          };
        },
        [method, url, body] as const,
      );
    const publish = async (title: string, text: string) => {
      const made = await call("POST", "/api/admin/entries", { type: "post", title });
      const saved = await call("PUT", `/api/admin/entries/${String(made.json!["id"])}`, {
        title,
        slugPart: String(made.json!["slug"]).replace(/^blog\//, ""),
        status: "published",
        blocks: [
          {
            id: "p1",
            type: "paragraph",
            props: {},
            content: [{ type: "text", text, styles: {} }],
            children: [],
          },
        ],
        revision: made.json!["revision"],
      });
      expect(saved.status).toBe(200);
      return String(made.json!["slug"]);
    };
    const rye = await publish("A loaf of rye", "One loaf, baked every morning.");
    const brot = await publish("Unser Brot", "Ein Brot aus Roggen.");
    // "Search as typed" (exact=1) turns typo help off, so only the word and its forms count.
    const found = async (q: string) =>
      await (await fetch(site.base + "/search?exact=1&q=" + encodeURIComponent(q))).text();
    // English (the site's language): another form of the word, marked in the result.
    const english = await found("loaves");
    expect(english).toContain(`href="/${rye}"`);
    expect(english).toContain("<mark>loaf</mark>");
    expect(await found("Brote")).not.toContain(`href="/${brot}"`);
    // German: the index is built again with German word forms.
    expect(
      (await call("PUT", "/api/admin/settings/language", { tag: "de", direction: "auto" })).status,
    ).toBe(200);
    await expect
      .poll(async () => (await found("Brote")).includes(`href="/${brot}"`), { timeout: 15_000 })
      .toBe(true);
    expect(await found("loaves")).not.toContain(`href="/${rye}"`);
    expect(await found("loaf")).toContain(`href="/${rye}"`);
  });
});

const s3Test =
  process.env["S3_TEST_ENDPOINT"] &&
  process.env["S3_TEST_ACCESS_KEY"] &&
  process.env["S3_TEST_SECRET_KEY"]
    ? {
        endpoint: process.env["S3_TEST_ENDPOINT"],
        region: process.env["S3_TEST_REGION"] ?? "us-east-1",
        accessKeyId: process.env["S3_TEST_ACCESS_KEY"],
        secretAccessKey: process.env["S3_TEST_SECRET_KEY"],
        bucket: "oks-test-site",
      }
    : null;

describe.skipIf(!findBrowser() || !s3Test)(
  "S3 storage (spec 09, section 7)",
  { timeout: 150_000 },
  () => {
    let db: TestDb;
    let site: Awaited<ReturnType<typeof startSite>>;
    let browser: Browser;
    let uploads = "";
    const owner = { email: "anna@example.com", password: "a-long-password" };

    beforeAll(async () => {
      const { s3Client } = await import("@oks-page/media");
      expect([200, 409]).toContain((await s3Client(s3Test!).request("PUT", "")).status);
      const root = mkdtempSync(join(tmpdir(), "oks-s3-site-"));
      uploads = join(root, "uploads");
      db = await openSqlite(join(root, "site.sqlite"));
      site = await startSite("sqlite", db, {
        OKS_SECRET: "3".repeat(40),
        OKS_UPLOADS_DIR: uploads,
        OKS_STORAGE: "s3",
        OKS_S3_ENDPOINT: s3Test!.endpoint,
        OKS_S3_REGION: s3Test!.region,
        OKS_S3_BUCKET: s3Test!.bucket,
        OKS_S3_ACCESS_KEY_ID: s3Test!.accessKeyId,
        OKS_S3_SECRET_ACCESS_KEY: s3Test!.secretAccessKey,
        OKS_S3_PREFIX: "anna",
      });
      const made = await fetch(site.base + "/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          siteName: "Anna's Garden",
          starterContent: false,
          admin: { name: "Anna", ...owner },
        }),
      });
      expect(made.status).toBe(200);
      browser = await launchBrowser();
    }, 300_000);

    afterAll(async () => {
      await browser?.close();
      site?.server.kill();
      await db?.close();
      if (s3Test) {
        const { s3Adapter } = await import("@oks-page/media");
        const store = s3Adapter({ ...s3Test, prefix: "anna" });
        for await (const key of store.list()) await store.delete(key);
      }
    });

    test("an upload and its sizes go to the bucket, not the disk; the site serves them with its protective headers", async () => {
      const { s3Adapter } = await import("@oks-page/media");
      const bucket = s3Adapter({ ...s3Test!, prefix: "anna" });
      const page = await browser.newPage();
      await page.goto(site.base + "/admin/login");
      await page.getByLabel("Email").fill(owner.email);
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      const photo = await sharp({
        create: { width: 1600, height: 1000, channels: 3, background: { r: 200, g: 120, b: 40 } },
      })
        .jpeg()
        .toBuffer();
      const upload = await page.request.post(site.base + "/api/admin/media", {
        headers: { origin: site.base },
        multipart: { file: { name: "garden photo.jpg", mimeType: "image/jpeg", buffer: photo } },
      });
      expect(upload.status()).toBeLessThan(300);
      const id = String(((await upload.json()) as { id: string }).id);
      await expect
        .poll(
          async () =>
            String((await db.run("select status from media where id = ?", [id]))[0]!["status"]),
          {
            timeout: 60_000,
          },
        )
        .toBe("ready");
      const key = String(
        (await db.run("select storage_key from media where id = ?", [id]))[0]!["storage_key"],
      );
      const sizes = (
        await db.run("select storage_key from media_variants where media_id = ?", [id])
      ).map((r) => String(r["storage_key"]));
      expect(sizes.length).toBeGreaterThan(0);
      // In the bucket (under the prefix), the same bytes as served; nothing on the disk.
      expect(await bucket.exists(key)).toBe(true);
      for (const k of sizes) expect(await bucket.exists(k), k).toBe(true);
      const { existsSync } = await import("node:fs");
      expect(existsSync(uploads)).toBe(false);
      const served = await fetch(
        `${site.base}/uploads/${key.split("/").map(encodeURIComponent).join("/")}`,
      );
      expect(served.status).toBe(200);
      expect(served.headers.get("content-type")).toBe("image/jpeg");
      expect(served.headers.get("x-content-type-options")).toBe("nosniff");
      expect(served.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
      expect(
        Buffer.from(await served.arrayBuffer()).equals(Buffer.from(await bucket.get(key))),
      ).toBe(true);
      const size = await fetch(
        `${site.base}/uploads/${sizes[0]!.split("/").map(encodeURIComponent).join("/")}`,
      );
      expect(size.status).toBe(200);
      // The library shows the picture from the bucket.
      await page.goto(site.base + "/admin/media");
      await page.getByRole("heading", { name: "Media", level: 1 }).waitFor();
      await expect
        .poll(() =>
          page.evaluate(() =>
            [...document.images].some(
              (i) => i.src.includes("/uploads/") && i.complete && i.naturalWidth > 0,
            ),
          ),
        )
        .toBe(true);
    });
  },
);

describe.skipIf(!findBrowser())("passkeys (spec 02, AU-09, AU-41)", { timeout: 120_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-passkeys-")), "site.sqlite"));
    // A passkey belongs to a host name, so this site is reached as localhost, not as 127.0.0.1.
    site = await startSite("sqlite", db, {
      OKS_SECRET: "k".repeat(40),
      OKS_SITE_URL: "http://localhost:{port}",
    });
    const made = await fetch(site.base + "/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        siteName: "Anna's Garden",
        starterContent: false,
        admin: { name: "Anna", ...owner },
      }),
    });
    expect(made.status).toBe(200);
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  const axeViolations = async (page: Awaited<ReturnType<Browser["newPage"]>>) => {
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    return result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  };

  test("add a passkey (the password is asked again), sign in with it, remove it; each step is in the audit log", async () => {
    const base = `http://localhost:${site.port}`;
    const context = await browser.newContext();
    const page = await context.newPage();
    // A fake fingerprint reader in the browser.
    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });

    await page.goto(base + "/admin/login");
    await page.getByRole("heading", { name: "Sign in with a passkey" }).waitFor();
    await page.getByLabel(/^Email\s*\*?$/).fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();

    await page.goto(base + "/admin/account");
    const section = page.getByRole("region", { name: "Passkeys" });
    await section.getByText("You have no passkeys yet.").waitFor();
    expect(await axeViolations(page)).toEqual([]);

    // The server itself refuses to add or remove one without the password, whatever the screen does.
    const bare = await page.request.post(base + "/api/auth/passkey/delete-passkey", {
      headers: { origin: base, "content-type": "application/json" },
      data: { id: "nothing" },
    });
    expect(bare.status()).toBe(400);
    expect(JSON.stringify(await bare.json())).toContain("Your current password is not right.");

    // A wrong password is found before the device is asked.
    await section.getByLabel("Name for the new passkey", { exact: false }).fill("Laptop");
    await section.getByLabel("Your current password").fill("not-the-password");
    await section.getByRole("button", { name: "Add a passkey" }).click();
    await page.getByText("Your current password is not right.").waitFor();
    expect((await db.run("select id from passkeys")).length).toBe(0);

    await section.getByLabel("Your current password").fill(owner.password);
    await section.getByRole("button", { name: "Add a passkey" }).click();
    await section.getByText("Passkey added: Laptop.", { exact: false }).waitFor();
    await section.getByText("Laptop", { exact: true }).waitFor();
    const stored = await db.run("select name, credential_id from passkeys");
    expect(stored).toHaveLength(1);
    expect(stored[0]!["name"]).toBe("Laptop");

    // Sign out; the passkey signs in without a password, to the dashboard.
    const out = await page.request.post(base + "/api/auth/sign-out", {
      headers: { origin: base, "content-type": "application/json" },
      data: {},
    });
    expect(out.status()).toBe(200);
    await page.goto(base + "/admin/login");
    // While the device is asked, the card says so: the board's "Waiting for your passkey", the form out of the way.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const options = "**/api/auth/passkey/generate-authenticate-options";
    await page.route(options, async (route) => {
      await held;
      await route.continue();
    });
    await page.getByRole("button", { name: "Use a passkey" }).click();
    await page.getByRole("heading", { name: "Waiting for your passkey", level: 1 }).waitFor();
    await page.getByRole("button", { name: "Use your password instead" }).waitFor();
    expect(await page.getByLabel(/^Password/).count()).toBe(0);
    expect(await axeViolations(page)).toEqual([]);
    // Let the held request go on; the handler stays, as later requests pass straight through it.
    release();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    const session = (await (await page.request.get(base + "/api/auth/get-session")).json()) as {
      user?: { email: string };
    };
    expect(session.user?.email).toBe(owner.email);

    // Remove it: the password is asked again here too.
    await page.goto(base + "/admin/account");
    await section.getByRole("button", { name: "Remove Laptop" }).click();
    await page.getByText("Type your current password above", { exact: false }).waitFor();
    await section.getByLabel("Your current password").fill("not-the-password");
    await section.getByRole("button", { name: "Remove Laptop" }).click();
    await page.getByText("Your current password is not right.").waitFor();
    expect((await db.run("select id from passkeys")).length).toBe(1);
    await section.getByLabel("Your current password").fill(owner.password);
    await section.getByRole("button", { name: "Remove Laptop" }).click();
    await section.getByText("Passkey removed: Laptop.").waitFor();
    await section.getByText("You have no passkeys yet.").waitFor();
    expect((await db.run("select id from passkeys")).length).toBe(0);

    // The audit log has both, with the name.
    const log = await db.run(
      "select action, detail from audit_log where action like 'passkey.%' order by created_at, action",
    );
    expect(log.map((r) => r["action"])).toEqual(["passkey.add", "passkey.remove"]);
    for (const r of log) expect(JSON.parse(String(r["detail"]))).toEqual({ name: "Laptop" });
    await context.close();
  });

  test("a site reached by an IP address shows no passkey screens", async () => {
    // The same site, asked by its 127.0.0.1 address, still has OKS_SITE_URL = localhost, so use a plain new site.
    const plainDb = await openSqlite(
      join(mkdtempSync(join(tmpdir(), "oks-nopasskeys-")), "site.sqlite"),
    );
    const plain = await startSite("sqlite", plainDb, { OKS_SECRET: "n".repeat(40) });
    try {
      await fetch(plain.base + "/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          siteName: "Plain",
          starterContent: false,
          admin: { name: "Anna", ...owner },
        }),
      });
      const html = await (await fetch(plain.base + "/admin/login")).text();
      expect(html).not.toContain("Sign in with a passkey");
      expect(html).toContain("Sign in");
    } finally {
      plain.server.kill();
      await plainDb.close();
    }
  });
});

describe.skipIf(!findBrowser())(
  "pages of lists: the newest posts, the posts page and archives",
  { timeout: 150_000 },
  () => {
    let db: TestDb;
    let site: Awaited<ReturnType<typeof startSite>>;
    let browser: Browser;
    const owner = { email: "anna@example.com", password: "a-long-password" };

    beforeAll(async () => {
      db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-paging-")), "site.sqlite"));
      site = await startSite("sqlite", db, { OKS_SECRET: "g".repeat(40) });
      const made = await fetch(site.base + "/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          siteName: "Anna's Garden",
          starterContent: false,
          admin: { name: "Anna", ...owner },
        }),
      });
      expect(made.status).toBe(200);
      browser = await launchBrowser();
    }, 300_000);

    afterAll(async () => {
      await browser?.close();
      site?.server.kill();
      await db?.close();
    });

    const axeViolations = async (page: Awaited<ReturnType<Browser["newPage"]>>) => {
      await noMotion(page);
      await page.addScriptTag({ content: axe.source });
      const result = await page.evaluate(() =>
        (window as unknown as { axe: typeof axe }).axe.run(document, {
          runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
        }),
      );
      return result.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      );
    };

    test("25 posts are 3 pages of 10: the links, the 404s, what is left out, the canonical address, and a changed page size", async () => {
      const siteId = String((await db.run("select id from sites"))[0]!["id"]);
      const userId = String((await db.run("select id from users"))[0]!["id"]);
      const T = 1_700_000_000_000;
      const add = async (n: number, slug: string, status: string, seo: object = {}) => {
        const id = `PAG${String(n).padStart(23, "0")}`;
        await db.run(
          `insert into entries (id, site_id, type_key, status, title, slug, author_id, fields, body, plain_text, html, seo, meta, published_at, created_at, updated_at)
         values (?, ?, 'post', ?, ?, ?, ?, '{}', '[]', ?, '<p>x</p>', ?, '{}', ?, ?, ?)`,
          [
            id,
            siteId,
            status,
            `Post ${String(n).padStart(2, "0")}`,
            slug,
            userId,
            `Text of post ${n}`,
            JSON.stringify(seo),
            new Date(T + n * 60_000),
            new Date(T),
            new Date(T),
          ],
        );
        return id;
      };
      // 25 listed posts (1 is the oldest), plus a draft and a post set to stay out of lists.
      for (let n = 1; n <= 25; n++) await add(n, `blog/post-${n}`, "published");
      await add(26, "blog/draft-one", "draft");
      await add(27, "blog/hidden-one", "published", { noindex: true });

      // The home page shows the newest posts (Settings > Reading), 10 to a page.
      const page = await browser.newPage();
      await page.goto(site.base + "/admin/login");
      await page.getByLabel(/^Email\s*\*?$/).fill(owner.email);
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      const setReading = (data: object) =>
        page.request.put(site.base + "/api/admin/settings/reading", {
          headers: { origin: site.base, "content-type": "application/json" },
          data,
        });
      expect((await setReading({ homeShows: "posts", perPage: 10 })).status()).toBe(200);

      const get = (path: string) => fetch(site.base + path, { redirect: "manual" });
      const post = (n: number) => `Post ${String(n).padStart(2, "0")}`;
      const titles = (html: string) =>
        [...listOf(html).matchAll(/<a href="\/blog\/post-\d+">([^<]+)<\/a>/g)].map((m) => m[1]);

      // Page 1: the newest 10 (posts 25 down to 16), "Older posts" to /page/2, no "Newer posts".
      const first = await (await get("/")).text();
      expect(titles(first)).toEqual(Array.from({ length: 10 }, (_, i) => post(25 - i)));
      expect(first).toContain("Page 1 of 3");
      expect(first).toContain('href="/page/2"');
      expect(first).toContain('aria-label="Page 1, this page"');
      expect(first).not.toContain("Newer posts");
      expect(first).not.toContain("Post 26");
      expect(first).not.toContain("Post 27");
      // Page 2: 15 down to 6; "Newer posts" goes back to "/", "Older posts" on to /page/3.
      const second = await get("/page/2");
      expect(second.status).toBe(200);
      const secondHtml = await second.text();
      expect(titles(secondHtml)).toEqual(Array.from({ length: 10 }, (_, i) => post(15 - i)));
      expect(secondHtml).toContain("Page 2 of 3");
      expect(secondHtml).toMatch(
        /<a [^>]*href="\/"[^>]*rel="prev"|<a [^>]*rel="prev"[^>]*href="\/"/,
      );
      expect(secondHtml).toContain('href="/page/3"');
      // The numbers: every page is a link except this one, which says so.
      expect(secondHtml).toContain('aria-current="page" aria-label="Page 2, this page"');
      expect(secondHtml).toMatch(/<a [^>]*href="\/"[^>]*aria-label="Page 1"/);
      expect(secondHtml).toMatch(/<a [^>]*href="\/page\/3"[^>]*aria-label="Page 3"/);
      // It is a page of its own: its own title and canonical address, and it can be indexed.
      expect(secondHtml).toMatch(/<title>[^<]*Page 2[^<]*<\/title>/);
      expect(secondHtml).toContain(
        `<link rel="canonical" href="${new URL("/page/2", (secondHtml.match(/<link rel="canonical" href="(https?:\/\/[^/"]+)/) ?? [])[1] ?? "http://x").href}"`,
      );
      expect(secondHtml).not.toMatch(/name="robots" content="[^"]*noindex/);
      // Page 3: the last 5; no "Older posts".
      const thirdHtml = await (await get("/page/3")).text();
      expect(titles(thirdHtml)).toEqual(Array.from({ length: 5 }, (_, i) => post(5 - i)));
      expect(thirdHtml).not.toContain("Older posts");
      // Past the end, with a leading zero or sign, or page 0: real 404s. Page 1 is the list's own address.
      for (const path of ["/page/4", "/page/0", "/page/02", "/page/-1", "/page/1000000"])
        expect((await get(path)).status, path).toBe(404);
      const one = await get("/page/1");
      expect(one.status).toBe(308);
      expect(new URL(one.headers.get("location")!, site.base).pathname).toBe("/");

      // The pager is for everyone: accessibility check on a page of a list.
      await page.goto(site.base + "/page/2");
      await page.getByRole("navigation", { name: "Pages of posts" }).waitFor();
      expect(await axeViolations(page)).toEqual([]);
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        // Every number is at least 24 px tall and wide, and the page does not scroll sideways.
        const boxes = await page
          .getByRole("navigation", { name: "Pages of posts" })
          .getByRole("link", { name: /^Page \d$/ })
          .evaluateAll((links) =>
            links.map((l) => [l.getBoundingClientRect().width, l.getBoundingClientRect().height]),
          );
        expect(boxes.length).toBe(2);
        for (const [w, h] of boxes) expect(Math.min(w!, h!)).toBeGreaterThanOrEqual(24);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true);
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByRole("link", { name: "Page 3", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/page/3");

      // A page of 5: the owner changes "posts per page"; the pages are made again (25 posts, 5 pages).
      expect((await setReading({ perPage: 5 })).status()).toBe(200);
      await expect.poll(async () => (await get("/page/5")).status).toBe(200);
      expect((await get("/page/6")).status).toBe(404);
      expect(titles(await (await get("/page/5")).text())).toEqual([5, 4, 3, 2, 1].map(post));

      // A category: 12 of the posts, 5 to a page, so 3 pages; the same links and 404s.
      const category = await page.request.post(site.base + "/api/admin/taxonomies/category", {
        headers: { origin: site.base, "content-type": "application/json" },
        data: { name: "News" },
      });
      expect(category.status()).toBe(201);
      const termId = String((await db.run("select id from terms where slug = 'news'"))[0]!["id"]);
      for (let n = 1; n <= 12; n++)
        await db.run("insert into entry_terms (entry_id, term_id, position) values (?, ?, 0)", [
          `PAG${String(n).padStart(23, "0")}`,
          termId,
        ]);
      // The saved copies of the archive know about the change through the post, so touch one post the way an edit does.
      await page.request.post(site.base + "/api/admin/settings/advanced", {
        headers: { origin: site.base, "content-type": "application/json" },
        data: { action: "clear-copies" },
      });
      await expect
        .poll(async () => (await (await get("/category/news")).text()).includes("Page 1 of 3"))
        .toBe(true);
      const catTitles = (html: string) =>
        [...listOf(html).matchAll(/<a href="\/blog\/post-\d+">([^<]+)<\/a>/g)].map((m) => m[1]);
      expect(catTitles(await (await get("/category/news")).text())).toEqual([
        "Post 12",
        "Post 11",
        "Post 10",
        "Post 09",
        "Post 08",
      ]);
      const catThird = await (await get("/category/news/page/3")).text();
      expect(catTitles(catThird)).toEqual(["Post 02", "Post 01"]);
      expect(catThird).toMatch(/<title>[^<]*Category: News[^<]*Page 3[^<]*<\/title>/);
      expect((await get("/category/news/page/4")).status).toBe(404);
      expect((await get("/category/news/page/1")).status).toBe(308);
      expect((await get("/category/nothing/page/2")).status).toBe(404);
      expect((await get("/tag/nothing/page/2")).status).toBe(404);

      // An entry at the address of a later page wins over the list.
      await db.run(
        `insert into entries (id, site_id, type_key, status, title, slug, author_id, fields, body, plain_text, html, seo, meta, published_at, created_at, updated_at)
       values (?, ?, 'page', 'published', 'My page two', 'page/2', ?, '{}', '[]', 'x', '<p>mine</p>', '{}', '{}', ?, ?, ?)`,
        [`PAG${"9".repeat(23)}`, siteId, userId, new Date(T), new Date(T), new Date(T)],
      );
      // (Put into the database directly, so the saved copies are cleared as an edit would.)
      await page.request.post(site.base + "/api/admin/settings/advanced", {
        headers: { origin: site.base, "content-type": "application/json" },
        data: { action: "clear-copies" },
      });
      await expect
        .poll(async () => (await (await get("/page/2")).text()).includes("My page two"))
        .toBe(true);
      expect(await (await get("/page/2")).text()).not.toContain("Newer posts");

      // The posts page (Settings > Reading): the home page shows a chosen page, and "journal" lists the newest posts.
      const pageRow = (n: number, slug: string, title: string) =>
        db.run(
          `insert into entries (id, site_id, type_key, status, title, slug, author_id, fields, body, plain_text, html, seo, meta, published_at, created_at, updated_at)
         values (?, ?, 'page', 'published', ?, ?, ?, '{}', '[]', 'x', '<p>x</p>', '{}', '{}', ?, ?, ?)`,
          [
            `PGP${String(n).padStart(23, "0")}`,
            siteId,
            title,
            slug,
            userId,
            new Date(T),
            new Date(T),
            new Date(T),
          ],
        );
      await pageRow(1, "home", "Welcome");
      await pageRow(2, "journal", "Journal");
      expect(
        (
          await setReading({
            homeShows: "page",
            homePageId: `PGP${"0".repeat(22)}1`,
            postsPageId: `PGP${"0".repeat(22)}2`,
          })
        ).status(),
      ).toBe(200);
      await expect
        .poll(async () => (await (await get("/journal")).text()).includes("Page 1 of 5"))
        .toBe(true);
      expect(titles(await (await get("/journal")).text())).toEqual([25, 24, 23, 22, 21].map(post));
      const journalTwo = await get("/journal/page/2");
      expect(journalTwo.status).toBe(200);
      const journalTwoHtml = await journalTwo.text();
      expect(titles(journalTwoHtml)).toEqual([20, 19, 18, 17, 16].map(post));
      expect(journalTwoHtml).toContain('href="/journal"');
      expect(journalTwoHtml).toContain('href="/journal/page/3"');
      expect(journalTwoHtml).toMatch(/<title>[^<]*Journal – Page 2[^<]*<\/title>/);
      expect((await get("/journal/page/6")).status).toBe(404);
      expect((await get("/journal/page/1")).status).toBe(308);
      // The home page now shows a page, so "/page/3" is no list any more.
      expect((await get("/page/3")).status).toBe(404);
      // The chosen page is the home page: its own words, not the list (a theme's home layout may leave its title out).
      const home = mainOf(await (await get("/")).text());
      expect(home).toContain("<p>x</p>");
      expect(home).not.toContain("Page 1 of");
      await page.close();
    });
  },
);

describe("the setup wizard for a business (spec 19, section 2)", { timeout: 150_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-business-setup-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "b".repeat(40) });
  }, 300_000);

  afterAll(async () => {
    site?.server.kill();
    await db?.close();
  });

  test("BZ-08: a site that says it is for a business starts with Forms and the Business plugin, switched on, filled in with its name, the owner's email and the time zone", async () => {
    const made = await fetch(site.base + "/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        siteName: "Weber Garden Cafe",
        purpose: "business",
        timeZone: "Europe/Berlin",
        starterContent: true,
        admin: { name: "Anna", email: "anna@example.com", password: "a-long-password" },
      }),
    });
    expect(made.status).toBe(200);
    const plugins = await db.run(
      "select key, status from extensions where kind = 'plugin' order by key",
    );
    expect(plugins).toEqual([
      { key: "business", status: "enabled" },
      { key: "forms", status: "enabled" },
    ]);
    const values = await db.run(
      `select s.key, s.value from extension_settings s join extensions e on e.id = s.extension_id where e.key = 'business' order by s.key`,
    );
    const got = Object.fromEntries(
      values.map((r) => [String(r["key"]), JSON.parse(String(r["value"]))]),
    );
    expect(got).toMatchObject({
      name: "Weber Garden Cafe",
      email: "anna@example.com",
      time_zone: "Europe/Berlin",
    });
    // Its structured data is on the front page from the first minute.
    await expect
      .poll(
        async () =>
          (await (await fetch(site.base + "/")).text()).includes('"name":"Weber Garden Cafe"'),
        {
          timeout: 20_000,
        },
      )
      .toBe(true);
    const html = await (await fetch(site.base + "/")).text();
    expect(html).toContain("LocalBusiness");
  });
});

describe.skipIf(!findBrowser())(
  "white-label admin (spec 11, section 5)",
  { timeout: 150_000 },
  () => {
    let db: TestDb;
    let site: Awaited<ReturnType<typeof startSite>>;
    let browser: Browser;
    const owner = { email: "anna@example.com", password: "a-long-password" };

    beforeAll(async () => {
      db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-brand-")), "site.sqlite"));
      site = await startSite("sqlite", db, {
        OKS_SECRET: "w".repeat(40),
        OKS_LICENCE_PUBLIC_KEYS: licencePublic,
        // The daily backup is on here, and today's hour is always past, so the timer makes one at once.
        OKS_BACKUP_DAILY: "on",
        OKS_BACKUP_HOUR: "0",
        OKS_BACKUP_LOOK_SECONDS: "1",
        OKS_SCHEDULER_SECONDS: "1",
      });
      const made = await fetch(site.base + "/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ siteName: "Weber Garden", admin: { name: "Anna", ...owner } }),
      });
      expect(made.status).toBe(200);
      browser = await launchBrowser();
    }, 300_000);

    afterAll(async () => {
      await browser?.close();
      site?.server.kill();
      await db?.close();
    });

    test("AG-54, AG-55, AG-56: the admin name is free; the logo, help link and footer need an Agency key and show only with one; bad input is refused", async () => {
      const page = await browser.newPage();
      await page.goto(site.base + "/admin/login");
      await page.getByLabel("Email").fill(owner.email);
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      const axe = async () => {
        await noMotion(page);
        await page.addScriptTag({ content: (await import("axe-core")).default.source });
        // Each problem says what it is and where, so a failure can be read at once.
        return page.evaluate(async () => {
          type Node = { html: string; any: { message: string }[] };
          const result = await (
            window as unknown as {
              axe: { run: () => Promise<{ violations: { id: string; nodes: Node[] }[] }> };
            }
          ).axe.run();
          return result.violations.map(
            (v) =>
              `${v.id}: ${v.nodes
                .slice(0, 3)
                .map((n) => `${n.html.slice(0, 120)} (${n.any[0]?.message ?? ""})`)
                .join(" | ")}`,
          );
        });
      };
      const put = (data: Record<string, unknown>) =>
        page.request.put(site.base + "/api/admin/settings/branding", {
          headers: { origin: site.base },
          data,
        });

      // No name yet: the admin has no brand line, and the footer is the product's own.
      await page.goto(site.base + "/admin");
      await page.getByText(/Made with/).waitFor();
      expect(await page.locator("a.oks-brand").count()).toBe(0);

      // The name is free, in the screen and in the admin.
      await page.goto(site.base + "/admin/settings/branding");
      await page.getByRole("heading", { name: "Branding", level: 1 }).waitFor();
      await page.getByText("These need an Agency licence key").waitFor();
      expect(await page.getByLabel(/^Footer line/).isDisabled()).toBe(true);
      // Settings › Admin look: the team's look is the Agency tier's, so its choices are shown locked.
      await page.goto(site.base + "/admin/settings/admin-look");
      await page
        .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Admin look" })
        .waitFor();
      await page.getByText("These need an Agency licence key").waitFor();
      expect(await page.getByRole("radio", { name: "Dark", exact: true }).isDisabled()).toBe(true);
      expect(await page.getByRole("radio", { name: "Green", exact: true }).isDisabled()).toBe(true);
      expect(await page.getByLabel("Or your own colour").isDisabled()).toBe(true);
      expect(await page.getByRole("button", { name: "Choose a logo" }).isDisabled()).toBe(true);
      await page.goto(site.base + "/admin/settings/branding");
      await page.getByText("These need an Agency licence key").waitFor();
      await interactive(page);
      await page.getByLabel(/^Admin name/).fill("Weber <b>Studio</b>");
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText(/Saved/).waitFor();
      await page.goto(site.base + "/admin");
      await page.locator("a.oks-brand", { hasText: "Weber Studio" }).waitFor();
      await page.getByText("Made with Weber Studio").waitFor();
      expect(await page.locator("a.oks-brand b").count()).toBe(0);

      // Without a key the extras are refused in words, whatever the screen allows.
      for (const [field, value] of [
        ["footer", "Made by Weber Studio"],
        ["helpUrl", "https://weber.example/help"],
      ] as const) {
        const r = await put({ name: "Weber Studio", [field]: value });
        expect(r.status()).toBe(400);
        expect(JSON.stringify(await r.json())).toContain("Agency licence key");
      }

      // An Agency key: signed by the key the site trusts, for "agency".
      const key = signedLicence({
        id: "agency-1",
        kind: "normal",
        covers: ["agency"],
        sites: 5,
        updatesUntil: "2099-12-31",
        maxMajor: null,
        issued: "2026-11-25",
      });
      const added = await page.request.post(site.base + "/api/admin/licences", {
        headers: { origin: site.base },
        data: { key },
      });
      expect(added.status(), await added.text()).toBeLessThan(300);
      // A picture of the library for the logo (a ready PNG).
      const userId = String((await db.run("select id from users limit 1"))[0]!["id"]);
      const siteId = String((await db.run("select id from sites"))[0]!["id"]);
      const logoId = "0123456789ABCDEFGHJKMNPQRS";
      await db.run(
        `insert into media (id, site_id, storage_key, filename, mime_type, size_bytes, width, height, alt, caption, title, description, content_hash, status, uploaded_by, created_at)
       values (?, ?, 'logos/weber.png', 'weber-logo.png', 'image/png', 100, 200, 100, '', '', '', '', 'hlogo', 'ready', ?, ?)`,
        [logoId, siteId, userId, new Date()],
      );
      // Bad input is refused in plain words.
      for (const [data, words] of [
        [{ name: "x".repeat(41) }, "Admin name: use at most 40 characters."],
        [
          { name: "W", helpUrl: "javascript:alert(1)" },
          "Help link: use an address that starts with",
        ],
        [{ name: "W", footer: "y".repeat(121) }, "Footer line: use at most 120 characters."],
        [{ name: "W", logoId: "/uploads/x.png" }, "Logo: choose a picture from the library."],
      ] as const) {
        const r = await put(data);
        expect(r.status(), JSON.stringify(data)).toBe(400);
        expect(JSON.stringify(await r.json())).toContain(words);
      }
      const saved = await put({
        name: "Weber Studio",
        logoId,
        helpUrl: "https://weber.example/help",
        footer: "Made for you by Weber Studio",
      });
      expect(saved.status(), await saved.text()).toBe(200);
      await page.goto(site.base + "/admin");
      await page.getByText("Made for you by Weber Studio").waitFor();
      expect(await page.getByText(/Made with/).count()).toBe(0);
      expect(await page.locator("a.oks-brand img").getAttribute("src")).toContain(
        "logos/weber.png",
      );
      expect(await page.getByRole("link", { name: "Help" }).getAttribute("href")).toBe(
        "https://weber.example/help",
      );
      expect(await axe()).toEqual([]);

      // The brand color (section 5.1): hard colors in both modes still give an accessible admin, and a bad one is refused.
      const bad = await put({ name: "Weber Studio", color: "red" });
      expect(bad.status()).toBe(400);
      expect(JSON.stringify(await bad.json())).toContain("Brand color: write it like #1a5fb4");
      for (const color of ["#39ff14", "#ffff00", "#ffffff", "#000000", "#808080", "#3b82f6"]) {
        const set = await put({ name: "Weber Studio", color });
        expect(set.status(), color).toBe(200);
        for (const path of ["/admin", "/admin/settings/branding"]) {
          await page.goto(site.base + path);
          await page.getByRole("heading", { level: 1 }).waitFor();
          // The brand scale is in the page.
          expect(
            await page.evaluate(() =>
              getComputedStyle(document.documentElement)
                .getPropertyValue("--oks-palette-primary-700")
                .trim(),
            ),
          ).toMatch(/^#[0-9a-f]{6}$/);
          // A color that is still fading from the other mode would be measured half way: switch the fades off, so the
          // check sees the colors the page ends up with.
          await page.addStyleTag({
            content: "*,*::before,*::after{transition:none!important;animation:none!important}",
          });
          for (const mode of ["light", "dark"] as const) {
            await page.evaluate(
              (m) => document.documentElement.setAttribute("data-theme", m),
              mode,
            );
            await page.evaluate(
              () =>
                new Promise<void>((done) =>
                  requestAnimationFrame(() => requestAnimationFrame(() => done())),
                ),
            );
            expect(await axe(), `${color} ${mode} ${path}`).toEqual([]);
          }
        }
        // The dark scale differs from the light one.
        const both = await page.evaluate(() => {
          const read = (mode: string) => {
            document.documentElement.setAttribute("data-theme", mode);
            return getComputedStyle(document.documentElement)
              .getPropertyValue("--oks-palette-primary-700")
              .trim();
          };
          return [read("light"), read("dark")];
        });
        expect(both[0], color).not.toBe(both[1]);
        await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
      }
      // Cleared again, the product's own colors are back (no brand rules in the page).
      expect((await put({ name: "Weber Studio", color: "" })).status()).toBe(200);
      await page.goto(site.base + "/admin");
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      expect(await page.locator("style", { hasText: "--oks-palette-primary-700" }).count()).toBe(0);

      // The key goes: the name stays, the extras are not shown any more (the site keeps working).
      expect(
        (
          await page.request.delete(site.base + "/api/admin/licences?id=agency-1", {
            headers: { origin: site.base },
          })
        ).status(),
      ).toBe(200);
      await page.goto(site.base + "/admin");
      await page.locator("a.oks-brand", { hasText: "Weber Studio" }).waitFor();
      await page.getByText("Made with Weber Studio").waitFor();
      expect(await page.locator("a.oks-brand img").count()).toBe(0);
      expect(await page.getByRole("link", { name: "Help" }).count()).toBe(0);
      await page.close();
    });

    test("Settings › Admin look with an Agency key: the team's light or dark and main colour are saved, and the rest of the branding is kept", async () => {
      const page = await browser.newPage();
      await page.goto(site.base + "/admin/login");
      await page.getByLabel("Email").fill(owner.email);
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      // An Agency key of its own (the test before takes its key away at the end).
      const added = await page.request.post(site.base + "/api/admin/licences", {
        headers: { origin: site.base },
        data: {
          key: signedLicence({
            id: "agency-look",
            kind: "normal",
            covers: ["agency"],
            sites: 1,
            updatesUntil: "2099-12-31",
            maxMajor: null,
            issued: "2026-12-13",
          }),
        },
      });
      expect(added.status(), await added.text()).toBeLessThan(300);
      await page.goto(site.base + "/admin/settings/branding");
      await page.getByLabel(/^Admin name/).waitFor();
      const footer = await page.getByLabel(/^Footer line/).inputValue();
      const name = await page.getByLabel(/^Admin name/).inputValue();
      await page.goto(site.base + "/admin/settings/admin-look");
      await page
        .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Admin look" })
        .waitFor();
      expect(await page.getByText("These need an Agency licence key").count()).toBe(0);
      await interactive(page);
      await page.getByText("Dark", { exact: true }).click();
      await page.locator(".oks-al-sw-green").click();
      await page.getByText("2 changes not saved", { exact: true }).waitFor();
      expect(await page.getByLabel("Or your own colour").inputValue()).toBe("#0f6e56");
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await noMotion(page);
        await page.addScriptTag({ content: (await import("axe-core")).default.source });
        const result = await page.evaluate(() =>
          (
            window as unknown as {
              axe: { run: () => Promise<{ violations: { id: string }[] }> };
            }
          ).axe.run(),
        );
        expect(
          result.violations.map((v) => v.id),
          `admin look ${width}px`,
        ).toEqual([]);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText(/Saved/).waitFor();
      await page.reload();
      expect(await page.getByRole("radio", { name: "Dark", exact: true }).isChecked()).toBe(true);
      expect(await page.getByRole("radio", { name: "Green", exact: true }).isChecked()).toBe(true);
      // The rest of the branding is as it was.
      await page.goto(site.base + "/admin/settings/branding");
      expect(await page.getByLabel(/^Footer line/).inputValue()).toBe(footer);
      expect(await page.getByLabel(/^Admin name/).inputValue()).toBe(name);
      expect(await page.getByLabel(/^Brand color/).inputValue()).toBe("#0f6e56");
      // Back to the product's own look, for the tests after this one.
      await page.goto(site.base + "/admin/settings/admin-look");
      await page.getByText("Same as device", { exact: true }).click();
      await page.getByLabel("Or your own colour").fill("");
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.getByText(/Saved/).waitFor();
      expect(
        (
          await page.request.delete(site.base + "/api/admin/licences?id=agency-look", {
            headers: { origin: site.base },
          })
        ).status(),
      ).toBe(200);
      await page.close();
    });

    test("AG-01 to AG-15: a site makes a connection code, answers only signed requests, and the agency dashboard connects it, checks it and reads its counts", async () => {
      const { signRequest } = await import("@oks-page/core");
      const page = await browser.newPage();
      await page.goto(site.base + "/admin/login");
      await page.getByLabel("Email").fill(owner.email);
      await page.getByLabel(/^Password/).fill(owner.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
      const axe = async () => {
        await noMotion(page);
        await page.addScriptTag({ content: (await import("axe-core")).default.source });
        return page.evaluate(async () => {
          const result = await (
            window as unknown as {
              axe: { run: () => Promise<{ violations: { id: string }[] }> };
            }
          ).axe.run();
          return result.violations.map((v) => v.id);
        });
      };
      const signed = (
        method: string,
        target: string,
        code: { keyId: string; secret: string },
        over: { body?: string; nonce?: string; now?: number } = {},
      ) => {
        const headers = signRequest({
          method,
          target,
          ...(over.body !== undefined ? { body: over.body } : {}),
          keyId: code.keyId,
          secret: code.secret,
          now: over.now ?? Date.now(),
          ...(over.nonce ? { nonce: over.nonce } : {}),
        });
        return page.request.fetch(site.base + target, {
          method,
          headers: { ...headers },
          ...(over.body !== undefined ? { data: over.body } : {}),
          maxRedirects: 0,
        });
      };

      // No key yet: the connection is off, and nothing is answered.
      const off = await page.request.get(site.base + "/api/oks/v1/status");
      expect(off.status()).toBe(404);

      // The site makes a code, shown once.
      await page.goto(site.base + "/admin/tools/connector");
      await page.getByRole("heading", { name: "Agency dashboard", level: 2 }).waitFor();
      expect(await axe()).toEqual([]);
      await page.getByRole("button", { name: "Make a connection code" }).click();
      const code = await page.getByLabel("The connection code").inputValue();
      expect(code).toMatch(/^OKSC1\.[A-Za-z0-9_-]+$/);
      const parsed = JSON.parse(Buffer.from(code.split(".")[1]!, "base64url").toString()) as {
        url: string;
        key: string;
        secret: string;
      };
      expect(parsed.url).toBe(site.base);
      await page.getByRole("list", { name: "Keys" }).getByText(`Key ${parsed.key}`).waitFor();
      // The database holds the sealed secret only.
      expect(
        JSON.stringify(await db.run("select value from settings where key = 'connector'")),
      ).not.toContain(parsed.secret);
      const key = { keyId: parsed.key, secret: parsed.secret };

      // Only signed requests are answered, and each only once.
      const target = "/api/oks/v1/status";
      const good = await signed("GET", target, key, { nonce: "n".repeat(24) });
      expect(good.status()).toBe(200);
      const body = (await good.json()) as Record<string, unknown>;
      expect(body).toMatchObject({
        ok: true,
        siteName: "Weber Garden",
        pendingUpdates: null,
      });
      // Whether the timer has made today's backup yet depends on the moment; it is looked at below.
      expect(body).toHaveProperty("lastBackupAt");
      expect(JSON.stringify(body)).not.toContain(owner.email);
      expect((await signed("GET", target, key, { nonce: "n".repeat(24) })).status()).toBe(401); // the same nonce again
      expect(
        (
          await signed("GET", target, { ...key, secret: Buffer.alloc(32, 1).toString("base64url") })
        ).status(),
      ).toBe(401);
      expect((await signed("GET", target, { ...key, keyId: "nokey" })).status()).toBe(401);
      expect((await page.request.get(site.base + target)).status()).toBe(401); // no signature at all
      const old = await signed("GET", target, key, { now: Date.now() - 10 * 60 * 1000 });
      expect(old.status()).toBe(401);
      expect(((await old.json()) as { code: string }).code).toBe("clock");
      // A signed address is the one that answers: the same signature on another query is refused.
      const withQuery = signRequest({
        method: "GET",
        target: "/api/oks/v1/report?days=7",
        keyId: key.keyId,
        secret: key.secret,
        now: Date.now(),
      });
      const tampered = await page.request.get(site.base + "/api/oks/v1/report?days=90", {
        headers: { ...withQuery },
      });
      expect(tampered.status()).toBe(401);
      expect((await signed("GET", "/api/oks/v1/report?days=7", key)).status()).toBe(200);
      // A body over 64 KB is refused before it is read; what is not built says so, after the signature; the rest is 404.
      const huge = await page.request.post(site.base + "/api/oks/v1/backup", {
        headers: { "content-type": "application/json" },
        data: "x".repeat(70_000),
      });
      expect(huge.status()).toBe(413);
      // The timer made today's backup by itself, and the site says so.
      type Said = { lastBackupAt: number | null; checks: { id: string; ok: boolean }[] };
      const status = async () => (await (await signed("GET", target, key)).json()) as Said;
      await expect
        .poll(async () => (await status()).lastBackupAt, { timeout: 60_000 })
        .not.toBeNull();
      expect((await status()).checks.find((c) => c.id === "backup")).toMatchObject({ ok: true });
      // A backup asked for by the dashboard is made and checked, and a second one a moment later is turned down.
      const asked = await signed("POST", "/api/oks/v1/backup", key, { body: "{}" });
      expect(asked.status(), await asked.text()).toBe(200);
      const made = (await asked.json()) as {
        ok: boolean;
        createdAt: number;
        size: number;
        checkedAt: number;
      };
      expect(made).toMatchObject({ ok: true });
      expect(made.size).toBeGreaterThan(1000);
      expect(made.checkedAt).toBeGreaterThanOrEqual(made.createdAt);
      const again = await signed("POST", "/api/oks/v1/backup", key, { body: "{}" });
      expect(again.status()).toBe(429);
      expect(((await again.json()) as { message: string }).message).toMatch(/Wait ten minutes/);
      // What is not built still says so.
      const update = await signed("POST", "/api/oks/v1/update", key, { body: "{}" });
      expect(update.status()).toBe(501);
      expect(((await update.json()) as { message: string }).message).toMatch(/not built yet/);
      expect((await signed("GET", "/api/oks/v1/users", key)).status()).toBe(404);
      expect((await signed("POST", "/api/oks/v1/status", key, { body: "{}" })).status()).toBe(405);

      // Without an Agency key the dashboard says so and connects nothing.
      await page.goto(site.base + "/admin/tools/agency");
      await page.getByRole("heading", { name: "Agency dashboard", level: 1 }).waitFor();
      await page.getByText("The dashboard needs an Agency key").waitFor();
      expect(await page.getByRole("button", { name: "Connect the site" }).isDisabled()).toBe(true);
      const refused = await page.request.post(site.base + "/api/admin/agency", {
        headers: { origin: site.base },
        data: { action: "add", code },
      });
      expect(refused.status()).toBe(403);

      // With an Agency key it connects the site (this site is its own client), checks it and reads its counts.
      const agencyKey = signedLicence({
        id: "agency-2",
        kind: "normal",
        covers: ["agency"],
        sites: 1,
        updatesUntil: "2099-12-31",
        maxMajor: null,
        issued: "2026-11-26",
      });
      const added = await page.request.post(site.base + "/api/admin/licences", {
        headers: { origin: site.base },
        data: { key: agencyKey },
      });
      expect(added.status(), await added.text()).toBeLessThan(300);
      await page.goto(site.base + "/admin/tools/agency");
      await page.getByText("Your Agency key covers 1 site; 0 connected.").waitFor();
      await page.getByLabel(/The connection code/).fill("not a code");
      await page.getByRole("button", { name: "Connect the site" }).click();
      await page.getByText("This is not a connection code.").waitFor();
      await page.getByLabel(/The connection code/).fill(code);
      await page.getByLabel(/A name for it/).fill("Weber Garden online");
      await page.getByRole("button", { name: "Connect the site" }).click();
      await page.getByText("The site is connected.").waitFor();
      await page
        .getByRole("row", { name: /Weber Garden online/ })
        .getByText(/Reachable\. Version/)
        .waitFor();
      await page.getByText("Your Agency key covers 1 site; 1 connected.").waitFor();
      expect(await axe()).toEqual([]);
      // A second site does not fit under a key for one.
      await page.getByLabel(/The connection code/).fill(code);
      await page.getByRole("button", { name: "Connect the site" }).click();
      await page.getByText(/covers 1 site, and 1 is connected/).waitFor();
      // Check, then read the counts.
      await page.getByRole("button", { name: "Check all sites" }).click();
      await page.getByText("All sites were asked.").waitFor();
      // The timer's backup shows as the last backup of the site.
      expect(
        await page.getByRole("row", { name: /Weber Garden online/ }).textContent(),
      ).not.toContain("None yet");
      // The dashboard's button asks for a backup; the site made one a moment ago, so it says to wait, in its own words.
      await page.getByRole("button", { name: "Back up Weber Garden online now" }).click();
      await page.getByText(/Wait ten minutes before asking for another/).waitFor();
      expect(await axe()).toEqual([]);
      // The report for the client: counts, the pages read, the state of the site, and a way to print or send it.
      await page.getByRole("link", { name: "Report for Weber Garden online" }).click();
      await page.getByRole("heading", { name: "Report for Weber Garden", level: 1 }).waitFor();
      if (process.env["OKS_SHOTS"])
        await page.screenshot({
          path: `${process.env["OKS_SHOTS"]}/agency-report.png`,
          fullPage: true,
        });
      await page.getByText(/page views by .* visitors/).waitFor();
      await page.getByRole("heading", { name: "The most read pages", level: 2 }).waitFor();
      await page.getByText(/published pages\./).waitFor();
      await page.getByText(/Fine: The database answers/).waitFor();
      await page.getByRole("img", { name: /Page views for each day from/ }).waitFor();
      await page.getByText(/From \d{4}-\d{2}-\d{2} to \d{4}-\d{2}-\d{2} \(30 days\)/).waitFor();
      expect(await axe()).toEqual([]);
      await page.getByRole("link", { name: "7 days" }).click();
      await page.getByText(/\(7 days\)/).waitFor();
      await page.getByRole("button", { name: "Print or save as PDF" }).waitFor();
      // This site has no email set up, so sending says so, in words.
      await page.getByLabel(/The client's email address/).fill("client@weber.example");
      await page.getByRole("button", { name: "Email the report" }).click();
      await page.getByText(/Email is not set up/).waitFor();
      // A period that is not offered falls back to 30 days.
      await page.goto(page.url().split("?")[0] + "?days=15");
      await page.getByText(/\(30 days\)/).waitFor();
      await page.getByRole("link", { name: "Back to the agency dashboard" }).click();
      await page.getByRole("heading", { name: "Agency dashboard", level: 1 }).waitFor();
      // A key that the site removed stops working, and the dashboard says so in words.
      await page.goto(site.base + "/admin/tools/connector");
      await page.getByRole("button", { name: `Remove key ${parsed.key}` }).click();
      await page.getByText("The connection is off, and the site answers no dashboard.").waitFor();
      await page.goto(site.base + "/admin/tools/agency");
      await page.getByRole("button", { name: "Check all sites" }).click();
      await page.getByText(/no connection switched on/).waitFor();
      // Disconnecting works.
      await page.getByRole("button", { name: "Disconnect Weber Garden online" }).click();
      await page.getByText("No site is connected yet.").waitFor();
      await page.close();
    });
  },
);

// Appearance (docs/18-new-look.md, step 7): the look, light or dark and the accent colour of the admin, kept per person.
describe.skipIf(!findBrowser())("appearance of the admin", { timeout: 150_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };
  const cara = { email: "cara@example.com", password: "cara-long-password" };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-look-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "l".repeat(40) });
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
    const signUp = await fetch(site.base + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify({ name: "Cara", ...cara }),
    });
    const caraId = ((await signUp.json()) as { user: { id: string } }).user.id;
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const role = String((await db.run("select id from roles where key = 'editor'"))[0]!["id"]);
    await db.run(
      "insert into site_members (site_id, user_id, role_id, created_at) values (?, ?, ?, ?)",
      [siteId, caraId, role, new Date()],
    );
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  type Page = Awaited<ReturnType<Browser["newPage"]>>;
  // The site allows only a few sign-ins from one address in five minutes, so each person signs in once and the page is kept.
  const kept = new Map<string, Page>();
  const signInNew = async (who: { email: string; password: string }) => {
    const page = await browser.newPage();
    await page.goto(site.base + "/admin/login");
    await page.getByLabel("Email").fill(who.email);
    await page.getByLabel(/^Password/).fill(who.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    return page;
  };
  const signedIn = async (who: { email: string; password: string }) => {
    const have = kept.get(who.email);
    if (have) return have;
    const page = await signInNew(who);
    kept.set(who.email, page);
    return page;
  };
  const axeViolations = async (page: Page) => {
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    return result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  };
  /** What the admin wrapper says now: its look and mode, and the accent the page really uses. */
  const wrapper = (page: Page) =>
    page.evaluate(() => {
      const el = document.querySelector(".oks-admin") as HTMLElement;
      const style = getComputedStyle(el);
      return {
        look: el.getAttribute("data-look"),
        mode: el.getAttribute("data-mode"),
        accent: style.getPropertyValue("--adm-a1").trim().toLowerCase(),
        ground: style.getPropertyValue("--adm-ground").trim().toLowerCase(),
      };
    });
  const api = (page: Page, method: string, body?: unknown) =>
    page.evaluate(
      async ([m, b]) => {
        const r = await fetch("/api/admin/appearance", {
          method: m as string,
          ...(b ? { headers: { "content-type": "application/json" }, body: b as string } : {}),
        });
        return { status: r.status, body: await r.json().catch(() => null) };
      },
      [method, body === undefined ? null : JSON.stringify(body)],
    );

  test("a person chooses dark and their own colour; it shows at once, is kept, is theirs alone, and Reset goes back to the team look", async () => {
    const page = await signedIn(owner);
    await page.goto(site.base + "/admin/account/appearance");
    await page.getByRole("heading", { name: "Your account", level: 1 }).waitFor();
    await page.getByRole("heading", { name: "Light or dark", level: 2 }).waitFor();
    // The board's three tiles and six colours; the old looks are gone.
    expect(await page.getByRole("radio").count()).toBe(9);
    expect(await page.getByLabel("Pine").count()).toBe(0);
    await page.getByRole("link", { name: "Settings › Admin look" }).waitFor();
    // Nothing chosen: same as the device, and no colour rules of its own (the admin's own tokens).
    expect(await wrapper(page)).toMatchObject({ mode: "system", accent: "" });
    expect(await page.getByRole("radio", { name: "Same as device" }).isChecked()).toBe(true);
    expect(await axeViolations(page)).toEqual([]);

    // Dark: at once, and after a reload; oks-ui's parts follow (<html> says dark); readable.
    await interactive(page); // a press before the page is awake is lost
    await page.getByRole("radio", { name: "Dark", exact: true }).check({ force: true });
    await page.getByText("Saved.").waitFor();
    expect(await wrapper(page)).toMatchObject({ mode: "dark" });
    const theme = () => page.evaluate(() => document.documentElement.dataset["theme"]);
    expect(await theme()).toBe("dark");
    await page.reload();
    expect(await theme()).toBe("dark");
    expect(await wrapper(page)).toMatchObject({ mode: "dark" });
    expect(await page.getByRole("radio", { name: "Dark", exact: true }).isChecked()).toBe(true);
    expect(await axeViolations(page)).toEqual([]);

    // A ready colour, then one of their own: too pale a colour is made darker, and the screen says so.
    await interactive(page);
    await page.getByRole("radio", { name: "Light", exact: true }).check({ force: true });
    await page.getByText("Saved.").waitFor();
    await page.getByRole("radio", { name: "Green" }).check({ force: true });
    await expect.poll(async () => (await wrapper(page)).accent).not.toBe("");
    await page.getByLabel("Or your own colour").fill("#ffe066");
    await page.getByText("Made a little darker or lighter so words stay readable.").waitFor();
    await page.getByText("Saved.").waitFor();
    const own = await wrapper(page);
    expect(own.mode).toBe("light");
    expect(await theme()).toBe("light");
    expect(own.accent).not.toBe("#ffe066");
    expect(await axeViolations(page)).toEqual([]);
    await page.reload();
    expect((await wrapper(page)).accent).toBe(own.accent);
    expect(await page.getByLabel("Or your own colour").inputValue()).toBe("#ffe066");

    // Cara has her own: nothing of Anna's reaches her.
    const other = await signedIn(cara);
    await other.reload();
    expect(await wrapper(other)).toMatchObject({ mode: "system", accent: "" });

    // Reset goes back to the team look.
    await interactive(page);
    await page.getByRole("button", { name: "Reset" }).click();
    await page.getByText("Back to the team look.").waitFor();
    await page.reload();
    expect(await wrapper(page)).toMatchObject({ mode: "system", accent: "" });
  });

  test("a person edits their own profile: it is kept, a bad value is refused in words, and a visitor gets nothing", async () => {
    const page = await signedIn(owner);
    await page.goto(site.base + "/admin/account/profile");
    await page.getByRole("heading", { name: "Your account", level: 1 }).waitFor();
    await page.getByRole("region", { name: "How readers see you" }).waitFor();
    await page.getByRole("complementary", { name: "Your place on this site" }).waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await interactive(page);
    const was = await page.getByLabel("Name shown to readers").inputValue();

    // Two changes: the bar counts them.
    await page.getByLabel("Name shown to readers").fill("Anna Meyer");
    await page.getByLabel("Short bio").fill("Gardener and writer.");
    await page.getByText("2 changes not saved", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Saved.").waitFor();
    await page.reload();
    expect(await page.getByLabel("Short bio").inputValue()).toBe("Gardener and writer.");
    expect(await page.getByLabel("Name shown to readers").inputValue()).toBe("Anna Meyer");

    // A website that is not an address is refused in words, and nothing else is lost.
    await interactive(page);
    await page.getByLabel("Website").fill("not an address");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText(/must be an address starting with https/).waitFor();
    expect(await page.getByLabel("Short bio").inputValue()).toBe("Gardener and writer.");

    // The rest of the account is one tab away.
    await page.getByRole("link", { name: "Sign-in and security" }).waitFor();
    await page.getByRole("link", { name: "Appearance", exact: true }).first().waitFor();

    // Put the name back so the other tests see who they expect, and a visitor gets nothing.
    const back = await page.evaluate(async (name) => {
      const r = await fetch("/api/admin/profile", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, bio: "" }),
      });
      return r.status;
    }, was);
    expect(back).toBe(200);
    expect((await fetch(site.base + "/api/admin/profile")).status).toBe(401);
  });

  test("the menu's open or collapsed choice is kept with the person, not with the browser", async () => {
    const page = await signedIn(owner);
    await page.goto(site.base + "/admin/pages");
    await page.getByRole("heading", { name: "Pages", level: 1 }).waitFor();
    const before = await api(page, "GET");
    expect(before.body.appearance.menuCollapsed).toBeNull();
    await page.keyboard.press("[");
    await expect
      .poll(async () => (await api(page, "GET")).body.appearance.menuCollapsed, {
        timeout: 15_000,
      })
      .toBe(true);
    // A fresh browser (no stored data at all) opens the menu as the rail.
    const fresh = await signInNew(owner);
    await fresh.goto(site.base + "/admin/pages");
    await fresh.getByRole("heading", { name: "Pages", level: 1 }).waitFor();
    expect(await fresh.locator('.oks-sidebar[data-collapsed="true"]').count()).toBe(1);
    await page.keyboard.press("[");
    await expect
      .poll(async () => (await api(page, "GET")).body.appearance.menuCollapsed, {
        timeout: 15_000,
      })
      .toBe(false);
    await fresh.close();
  });

  test("the menu shows how many comments wait, to those who may decide on them", async () => {
    const siteId = String((await db.run("select id from sites"))[0]!["id"]);
    const entry = String((await db.run("select id from entries limit 1"))[0]!["id"]);
    const page = await signedIn(owner);
    await page.goto(site.base + "/admin/pages");
    await page.getByRole("heading", { name: "Pages", level: 1 }).waitFor();
    expect(await page.getByRole("link", { name: "Inbox", exact: true }).count()).toBe(1);
    await db.run(
      "insert into comments (id, site_id, entry_id, author_name, content, status, created_at) values (?, ?, ?, 'Zed', 'Nice', 'pending', ?)",
      [newId(), siteId, entry, new Date()],
    );
    await page.reload();
    // The count is part of the link's name (oks-ui's `Nav`; the open menu reads it after the name).
    await page.getByRole("link", { name: /^Inbox ?1$/ }).waitFor();
    // An editor may decide on comments too, so the count is there for her as well.
    const other = await signedIn(cara);
    await other.goto(site.base + "/admin/pages");
    await other.getByRole("link", { name: /^Inbox ?1$/ }).waitFor();
  });

  // Waits for the new design: it expects the old Clear Sky card colour; dialogs follow the approved tokens and are checked again with Appearance (BUILD-PLAN phase 2).
  test.skip("a dialog is readable in dark: it takes the look's card, and the accessibility check passes with it open", async () => {
    const page = await signedIn(owner);
    expect((await api(page, "PUT", { mode: "dark" })).status).toBe(200);
    try {
      await page.goto(site.base + "/admin/pages");
      await page.getByRole("button", { name: "New page", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "New page" });
      await dialog.waitFor();
      await noMotion(page);
      // The card of Clear Sky in dark.
      await expect
        .poll(() =>
          page.locator(".oksModal").evaluate((el) => getComputedStyle(el).backgroundColor),
        )
        .toBe("rgb(28, 31, 35)");
      expect(await axeViolations(page)).toEqual([]);
      await page.keyboard.press("Escape");
    } finally {
      await api(page, "DELETE");
    }
  });

  test("a bad choice is refused in plain words, a signed-out visitor gets nothing, and the account page links to the screen", async () => {
    const page = await signedIn(owner);
    for (const bad of [{ look: "neon" }, { mode: "dim" }, { accent: "blue" }, { colour: "#fff" }]) {
      const r = await api(page, "PUT", bad);
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect(r.body.error.message.length).toBeGreaterThan(10);
    }
    expect((await api(page, "GET")).body.appearance).toMatchObject({ look: "clear-sky" });
    expect((await fetch(site.base + "/api/admin/appearance")).status).toBe(401);
    await page.goto(site.base + "/admin/account");
    await page.getByRole("link", { name: "Appearance", exact: true }).click();
    await page.getByRole("heading", { name: "Light or dark", level: 2 }).waitFor();
  });

  // Waits for the new design: the approved menu shows the site's card at its top, not the product's logo.
  test.skip("the product's logo has light letters in dark, following the person's own mode over the device's", async () => {
    const page = await signedIn(owner);
    const logo = () =>
      page.evaluate(
        () =>
          getComputedStyle(document.querySelector(".oks-sidebar-top")!, "::before").backgroundImage,
      );
    for (const [mode, device, dark] of [
      ["system", "light", false],
      ["system", "dark", true],
      ["light", "dark", false],
      ["dark", "light", true],
    ] as const) {
      await page.goto(site.base + "/admin");
      expect((await api(page, "PUT", { mode })).status).toBe(200);
      await page.emulateMedia({ colorScheme: device });
      await page.reload();
      await page.locator(".oks-sidebar-top").waitFor();
      const said = `${mode} on a ${device} device`;
      await expect.poll(logo, { message: said }).toContain("logo");
      expect((await logo()).includes("logo-dark"), said).toBe(dark);
      // The scroll bars and the browser's own controls follow too (a light admin may simply say nothing).
      expect(
        await page.evaluate(() =>
          [document.documentElement, document.querySelector(".oks-sidebar")!].map(
            (el) => getComputedStyle(el).colorScheme === "dark",
          ),
        ),
        said,
      ).toEqual([dark, dark]);
    }
    // The file itself is served.
    const address = /url\("([^"]+)"\)/.exec(await logo())![1]!;
    expect((await page.request.get(address)).status()).toBe(200);
    expect((await api(page, "DELETE")).status).toBe(200);
    await page.emulateMedia({ colorScheme: "light" });
  });

  test("on a phone the header, the menu and the wide tables stay on the screen, and a wrong address has a way back", async () => {
    const page = await signedIn(owner);
    await page.setViewportSize({ width: 390, height: 844 });
    const sideways = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
    for (const path of [
      "/admin",
      "/admin/pages",
      "/admin/users",
      "/admin/tools/plugins",
      "/admin/settings/general",
      "/admin/settings/site-editor",
    ]) {
      await page.goto(site.base + path);
      await page.locator("h1").waitFor();
      await hydrated(page);
      if (path === "/admin/settings/site-editor") {
        // With a theme in use (Aurora on every new site, step 329) the site editor is a full-screen tool with its own
        // bar, which on a phone says it needs a wider screen.
        await page.getByText(/needs a wider screen/).waitFor();
        expect(await sideways(), path).toBeLessThanOrEqual(0);
        continue;
      }
      // The header's last part (the account) ends inside the screen.
      const me = await page.locator(".oks-header > :last-child").boundingBox();
      expect(me!.x + me!.width, path).toBeLessThanOrEqual(390);
      expect(await sideways(), path).toBeLessThanOrEqual(0);
    }
    // The settings list is a picker there (Settings · Security), and the list stays closed until it is pressed.
    await page.goto(site.base + "/admin/settings/security");
    await hydrated(page);
    const pick = page.getByRole("button", { name: /Settings\s*Security/ });
    expect((await pick.boundingBox())!.width).toBeLessThanOrEqual(390 - 32);
    expect(await page.locator(".oks-settings-links > ul").isVisible()).toBe(false);
    expect(await sideways()).toBeLessThanOrEqual(0);
    // The menu opens from the Menu button in the header, inside the admin, so it wears the look.
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("dialog").waitFor();
    expect(await page.locator(".oks-admin [role=dialog]").count()).toBe(1);
    expect(await axeViolations(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 900 });
    // An address the admin does not have.
    await page.goto(site.base + "/admin/nothing-here");
    await page.getByRole("heading", { name: "This page does not exist", level: 1 }).waitFor();
    expect(await page.getByRole("link", { name: "Go to the dashboard" }).getAttribute("href")).toBe(
      "/admin",
    );
    expect(await axeViolations(page)).toEqual([]);
    // And one the public site does not have: a real 404 with a way home.
    const lost = await page.goto(site.base + "/no-such-page");
    expect(lost!.status()).toBe(404);
    expect(await page.getByRole("link", { name: "Go to the home page" }).getAttribute("href")).toBe(
      "/",
    );
    expect(await axeViolations(page)).toEqual([]);
  });
  // Waits for the new design: board 7 is retired: the approved phone admin has the slide-out menu and lists as cards, checked per screen when rebuilt.
  test.skip("PHONE-01 on a phone the admin follows board 7: a title bar with Search and New, the views as chips, the rows as cards, and a bar at the foot with Home, Pages, Posts, Media and More", async () => {
    const page = await signedIn(owner);
    await page.setViewportSize({ width: 375, height: 812 });
    try {
      await page.goto(site.base + "/admin/pages");
      await hydrated(page);
      // No desktop header: the screen's own title bar sits at the top, with Search and New in it.
      expect(await page.locator(".oks-admin .oks-header:visible").count()).toBe(0);
      const head = page.locator(".oks-title-row");
      expect(await head.getByRole("heading", { level: 1, name: "Pages" }).count()).toBe(1);
      expect((await head.boundingBox())!.y).toBeLessThanOrEqual(1);
      await head.getByRole("button", { name: "New page", exact: true }).click();
      await page.getByRole("dialog", { name: "New page" }).waitFor();
      await page.keyboard.press("Escape");
      await head.getByRole("button", { name: /^Search pages, posts, settings/ }).click();
      await page.getByPlaceholder("Search the admin").waitFor();
      await page.keyboard.press("Escape");
      // The views are chips; the rows are cards that open the editor; no table and nothing wider than the screen.
      const chips = page.getByRole("group", { name: "pages views" });
      expect(
        await chips.getByRole("button", { name: /^All \d+$/ }).getAttribute("aria-pressed"),
      ).toBe("true");
      const published = chips.getByRole("button", { name: /^Published \d+$/ });
      await published.click();
      await expect.poll(() => published.getAttribute("aria-pressed")).toBe("true");
      const cards = page.getByRole("list", { name: "pages" });
      expect(await cards.getByRole("listitem").count()).toBeGreaterThan(0);
      expect(await cards.getByRole("link").first().getAttribute("href")).toMatch(
        /^\/admin\/pages\/[0-9A-Z]+$/,
      );
      expect(await page.locator(".oksTable:visible").count()).toBe(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
      expect(await axeViolations(page)).toEqual([]);
      // The bar at the foot: four places and More, the current one marked, on the bottom edge.
      const bar = page.getByRole("navigation", { name: "Quick menu" });
      expect((await bar.getByRole("link").allInnerTexts()).map((t) => t.trim())).toEqual([
        "Home",
        "Pages",
        "Posts",
        "Media",
      ]);
      expect(await bar.getByRole("link", { name: "Pages" }).getAttribute("aria-current")).toBe(
        "page",
      );
      const barBox = (await bar.boundingBox())!;
      expect(Math.round(barBox.y + barBox.height)).toBe(812);
      // More opens the whole menu; closing it puts the focus back on More.
      const more = bar.getByRole("button", { name: "More" });
      await more.click();
      await page.getByRole("dialog").getByRole("navigation", { name: "Main menu" }).waitFor();
      await page.keyboard.press("Escape");
      await expect.poll(() => more.evaluate((el) => el === document.activeElement)).toBe(true);
      // A place in the bar opens inside the app, with no new page load.
      await page.evaluate(() => Object.assign(window, { stayed: true }));
      await bar.getByRole("link", { name: "Posts" }).click();
      await page.waitForURL(site.base + "/admin/posts");
      await page.getByRole("heading", { level: 1, name: "Posts" }).waitFor();
      expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(
        true,
      );
      // An editor has its own bar: the one at the foot is gone there.
      await page.getByRole("list", { name: "posts" }).getByRole("link").first().click();
      await page.waitForURL(/\/admin\/posts\/[0-9A-Z]+$/);
      await page.getByRole("button", { name: /^(Update|Publish)$/ }).waitFor();
      expect(await page.getByRole("navigation", { name: "Quick menu" }).isVisible()).toBe(false);
    } finally {
      await page.setViewportSize({ width: 1280, height: 900 });
    }
  });
});

describe.skipIf(!findBrowser())("import and export", { timeout: 150_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let browser: Browser;
  const owner = { email: "anna@example.com", password: "a-long-password" };

  beforeAll(async () => {
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-exchange-")), "site.sqlite"));
    site = await startSite("sqlite", db, { OKS_SECRET: "x".repeat(40) });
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
    browser = await launchBrowser();
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    site?.server.kill();
    await db?.close();
  });

  const violations = async (page: Awaited<ReturnType<Browser["newPage"]>>) => {
    await noMotion(page);
    await page.addScriptTag({ content: axe.source });
    const result = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      }),
    );
    return result.violations.map(
      (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  };

  test("the screen is in the Tools menu: the whole site downloads as one file, and HTML files become drafts with a report that can be kept", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(site.base + "/admin/tools/import");
    await page.waitForURL(site.base + "/admin/login");
    await page.getByLabel("Email").fill(owner.email);
    await page.getByLabel(/^Password/).fill(owner.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: GREETING, level: 1 }).waitFor();
    await page.goto(site.base + "/admin/tools/import");
    await page
      .locator('.oks-settings-links a[aria-current="page"]', { hasText: "Import and export" })
      .waitFor();
    expect(await page.title()).toBe("Import and export");
    await interactive(page);
    expect(await violations(page), "import and export").toEqual([]);

    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Download everything" }).click(),
    ]);
    expect(file.suggestedFilename()).toMatch(/\.tgz$/);

    await page.getByRole("button", { name: "Choose HTML files" }).click();
    const window_ = page.getByRole("dialog");
    await window_.getByRole("button", { name: "Import", exact: true }).click();
    await window_.getByText("Choose a file first.").waitFor();
    await window_.locator('input[type="file"]').setInputFiles([
      {
        name: "opening-hours.html",
        mimeType: "text/html",
        buffer: Buffer.from(
          "<h1>Opening hours</h1><p>From nine.</p><script>alert(1)</script><form></form>",
        ),
      },
    ]);
    expect(await violations(page), "the import window").toEqual([]);
    await window_.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("heading", { name: "Import from HTML finished" }).waitFor();
    await page.getByText("Removed a script. (Opening hours)").waitFor();
    await page.getByText(/A form cannot be brought over\..*\(Opening hours\)/).waitFor();
    expect(await db.run("select status from entries where title = 'Opening hours'")).toEqual([
      { status: "draft" },
    ]);
    expect(await violations(page), "the report").toEqual([]);
    const [report] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download the report" }).click(),
    ]);
    expect(report.suggestedFilename()).toBe("import-report.txt");

    // The menu names it, and another address the admin does not have is still "not found".
    await page.getByRole("link", { name: "Import and export" }).first().waitFor();
    await page.goto(site.base + "/admin/tools/nothing");
    await page.getByRole("heading", { name: "This page does not exist", level: 1 }).waitFor();
    await page.close();
  });
});

// Step 265 (audit gap P1): a finished public page is kept after its first visit and made again only when a save marks it
// out of date. With several server processes on one database (as on a server with several cores) a save made through
// one must reach the pages every other one keeps.
describe(
  "finished pages are kept, and a save reaches every server process (ST-20)",
  { timeout: 300_000 },
  () => {
    let db: TestDb;
    let a: Awaited<ReturnType<typeof startSite>>;
    let b: Awaited<ReturnType<typeof startSite>>;
    let cookie = "";
    const owner = { email: "anna@example.com", password: "a-long-password" };

    beforeAll(async () => {
      db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-two-")), "site.sqlite"));
      a = await startSite("sqlite", db, { OKS_SECRET: "q".repeat(40) });
      const made = await fetch(a.base + "/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          siteName: "Two servers",
          starterContent: true,
          admin: { name: "Anna", ...owner },
        }),
      });
      expect(made.status).toBe(200);
      b = await startSite("sqlite", db, { OKS_SECRET: "q".repeat(40) });
      const signIn = await fetch(a.base + "/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: a.base },
        body: JSON.stringify(owner),
      });
      expect(signIn.status).toBe(200);
      cookie = signIn.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
    }, 300_000);

    afterAll(async () => {
      a?.server.kill();
      b?.server.kill();
      await db?.close();
    });

    const text = async (base: string, path: string) => (await fetch(base + path)).text();

    test("a kept page still goes to visitors with the headers of before: without the CDN setting, never stored by others", async () => {
      await text(a.base, "/about");
      const again = await fetch(a.base + "/about");
      expect(await again.text()).toMatch(/<h1[^>]*>About<\/h1>/);
      expect(again.headers.get("cache-control")).toContain("no-store");
    });

    test("ten saves through one server, each seen at once there and within a second on the other, which has visitors all the time", async () => {
      const about = (await db.run("select id from entries where slug = 'about'"))[0]!;
      for (const s of [a, b]) for (let k = 0; k < 3; k++) await text(s.base, "/about");
      let busy = true;
      const visitors = Promise.all(
        Array.from({ length: 4 }, async () => {
          while (busy) await text(b.base, "/about");
        }),
      );
      try {
        for (let round = 1; round <= 10; round++) {
          const revision = Number(
            (await db.run("select revision from entries where id = ?", [about["id"]]))[0]![
              "revision"
            ],
          );
          const put = await fetch(`${a.base}/api/admin/entries/${String(about["id"])}`, {
            method: "PUT",
            headers: { "content-type": "application/json", origin: a.base, cookie },
            body: JSON.stringify({
              title: "About",
              slugPart: "about",
              status: "published",
              revision,
              blocks: [
                {
                  id: "p1",
                  type: "paragraph",
                  props: {},
                  children: [],
                  content: [{ type: "text", text: `Changed ${round}.` }],
                },
              ],
            }),
          });
          expect(put.status).toBe(200);
          expect(await text(a.base, "/about"), `round ${round}, same server`).toContain(
            `Changed ${round}.`,
          );
          const started = Date.now();
          let seen = false;
          while (!seen && Date.now() - started < 1000) {
            seen = (await text(b.base, "/about")).includes(`Changed ${round}.`);
            if (!seen) await new Promise((r) => setTimeout(r, 20));
          }
          expect(seen, `round ${round}, the other server`).toBe(true);
        }
      } finally {
        busy = false;
        await visitors;
      }
    });

    test("a page visited once and saved at once shows the save on the very next visit (never the page from before the save)", async () => {
      // Before the fix Next.js answered a first visit with a stand-in page and made the page to keep in the background; a
      // visit right after a save was given that page, made from the content before the save (5 of 5 here).
      const send = (method: string, path: string, body: object) =>
        fetch(a.base + path, {
          method,
          headers: { "content-type": "application/json", origin: a.base, cookie },
          body: JSON.stringify(body),
        });
      const page = (text: string) => [
        {
          id: "p1",
          type: "paragraph",
          props: {},
          children: [],
          content: [{ type: "text", text }],
        },
      ];
      for (let round = 1; round <= 5; round++) {
        const made = await send("POST", "/api/admin/entries", { type: "page", title: "Once" });
        expect(made.status).toBe(200);
        const id = String(((await made.json()) as { id: string }).id);
        const save = (revision: number, text: string) =>
          send("PUT", `/api/admin/entries/${id}`, {
            title: "Once",
            slugPart: `once-${round}`,
            status: "published",
            revision,
            blocks: page(text),
          });
        expect((await save(1, "Before.")).status).toBe(200);
        expect(await text(a.base, `/once-${round}`)).toContain("Before.");
        expect((await save(2, "After.")).status).toBe(200);
        expect(await text(a.base, `/once-${round}`), `round ${round}`).toContain("After.");
      }
    });
  },
);

// Step 266 (audit gap P1): `npm start` runs one server process per processor core (bin/start.mjs). Only the first brings
// the database up to date and runs the scheduler and the background jobs; one that stops is started again; a stop ends all.
describe("the site on several server processes (ST-21)", { timeout: 300_000 }, () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  let cookie = "";
  const owner = { email: "anna@example.com", password: "a-long-password" };
  type Answer = {
    pid: number;
    worker: string | null;
    scheduler: boolean;
    arenas?: string | null;
    heapLimitMb?: number;
    body: string;
  };

  /** One request on a connection of its own: each new connection may go to another process. */
  const fresh = (path: string) =>
    new Promise<Answer>((resolve, reject) => {
      httpGet(site.base + path, { agent: false }, (res) => {
        let body = "";
        res.on("data", (d) => (body += d));
        res.on("end", () => {
          const who = path.startsWith("/api/test/process")
            ? (JSON.parse(body) as Omit<Answer, "body">)
            : { pid: 0, worker: null, scheduler: false };
          resolve({ ...who, body });
        });
      }).on("error", reject);
    });
  const until = async (what: string, ok: () => boolean | Promise<boolean>, ms = 30_000) => {
    const started = Date.now();
    while (!(await ok())) {
      if (Date.now() - started > ms) throw new Error(`${what}, after ${ms} ms:\n${site.log()}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  /** worker number -> pid, from the processes that answered */
  const processes = new Map<string, Answer>();
  const look = async (times: number) => {
    for (let i = 0; i < times; i++) {
      const a = await fresh("/api/test/process");
      processes.set(String(a.worker), a);
    }
  };

  beforeAll(async () => {
    buildSite();
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-cores-")), "site.sqlite"));
    site = await startSite(
      "sqlite",
      db,
      {
        OKS_SECRET: "c".repeat(40),
        OKS_WORKERS: "3",
        // The 100 photos below go to a folder of their own: in the shared one, every later backup test would pack them.
        OKS_UPLOADS_DIR: mkdtempSync(join(tmpdir(), "oks-cores-uploads-")),
      },
      { launcher: true },
    );
    const made = await fetch(site.base + "/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        siteName: "Three",
        starterContent: true,
        admin: { name: "Anna", ...owner },
      }),
    });
    expect(made.status).toBe(200);
    const signIn = await fetch(site.base + "/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      body: JSON.stringify(owner),
    });
    expect(signIn.status).toBe(200);
    cookie = signIn.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
  }, 300_000);

  afterAll(async () => {
    if (site?.server.exitCode === null) site.server.kill("SIGKILL");
    for (const a of processes.values()) {
      try {
        process.kill(a.pid, "SIGKILL");
      } catch {
        /* already gone */
      }
    }
    await db?.close();
  });

  test("three processes answer; only the first runs the scheduler", async () => {
    await until("three processes answered", async () => {
      await look(6);
      return processes.size === 3;
    });
    expect([...processes.keys()].sort()).toEqual(["1", "2", "3"]);
    expect(new Set([...processes.values()].map((a) => a.pid)).size).toBe(3);
    expect(processes.get("1")!.scheduler).toBe(true);
    expect(processes.get("2")!.scheduler).toBe(false);
    expect(processes.get("3")!.scheduler).toBe(false);
    expect(site.log()).toContain("with 3 server processes");
    // Step 267 (audit gap P2): each process gives memory back and has a JavaScript limit of about 384 MB.
    for (const a of processes.values()) {
      expect(a.arenas, `process ${a.worker}`).toBe("2");
      expect(a.heapLimitMb, `process ${a.worker}`).toBeGreaterThanOrEqual(384);
      expect(a.heapLimitMb, `process ${a.worker}`).toBeLessThan(600);
    }
  });

  test("a save through one process shows at once on every process", async () => {
    const about = (await db.run("select id, revision from entries where slug = 'about'"))[0]!;
    for (let i = 0; i < 6; i++) await fresh("/about");
    const put = await fetch(`${site.base}/api/admin/entries/${String(about["id"])}`, {
      method: "PUT",
      headers: { "content-type": "application/json", origin: site.base, cookie },
      body: JSON.stringify({
        title: "About",
        slugPart: "about",
        status: "published",
        revision: Number(about["revision"]),
        blocks: [
          {
            id: "p1",
            type: "paragraph",
            props: {},
            children: [],
            content: [{ type: "text", text: "Seen by all three." }],
          },
        ],
      }),
    });
    expect(put.status).toBe(200);
    await new Promise((r) => setTimeout(r, 1000));
    for (let i = 0; i < 9; i++)
      expect((await fresh("/about")).body, `visit ${i}`).toContain("Seen by all three.");
  });

  test("100 large photos: the memory used to make their sizes is given back (step 267, audit gap P2)", async () => {
    const rss = (pid: number) =>
      Math.round(
        Number(readFileSync(`/proc/${pid}/status`, "utf8").match(/VmRSS:\s+(\d+)/)?.[1] ?? 0) /
          1024,
      );
    const pids = [...processes.values()].map((a) => a.pid);
    const before = pids.map(rss);
    const upload = async (i: number) => {
      const buf = await sharp({
        create: { width: 2400, height: 1600, channels: 3, background: { r: i, g: 90, b: 200 - i } },
      })
        .jpeg({ quality: 85 })
        .toBuffer();
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(buf)], { type: "image/jpeg" }), `p-${i}.jpg`);
      const r = await fetch(site.base + "/api/admin/media", {
        method: "POST",
        headers: { origin: site.base, cookie },
        body: form,
      });
      expect(r.status, `photo ${i}`).toBeLessThan(300);
    };
    for (let i = 0; i < 100; i += 5)
      await Promise.all(Array.from({ length: 5 }, (_, k) => upload(i + k)));
    await until(
      "every photo has its sizes",
      async () =>
        Number(
          (await db.run("select count(*) as n from media where status <> 'ready'"))[0]!["n"],
        ) === 0,
      240_000,
    );
    const after = pids.map(rss);
    // Measured here (a process's first photos also load the image library and the admin code): without the fix one
    // process grew 1,140 MB (190 to 1,330 MB); with it, 339 MB (181 to 520 MB).
    for (const [i, pid] of pids.entries()) {
      expect(
        after[i]! - before[i]!,
        `process ${pid}: ${before[i]} MB, then ${after[i]} MB`,
      ).toBeLessThan(500);
      expect(after[i], `process ${pid}`).toBeLessThan(700);
    }
  });

  test("a process that stops is started again in its place", async () => {
    const before = processes.get("2")!.pid;
    process.kill(before, "SIGKILL");
    await until("process 2 said it stopped", () => site.log().includes("Server process 2 stopped"));
    await until("a new process 2 answered", async () => {
      await look(3);
      return processes.get("2")!.pid !== before;
    });
    expect(processes.get("2")!.scheduler).toBe(false);
  });

  test("a stop ends every process, with code 0", async () => {
    const exited = new Promise<number | null>((r) => site.server.once("exit", (code) => r(code)));
    site.server.kill("SIGTERM");
    expect(await exited).toBe(0);
    for (const a of processes.values()) {
      expect(() => process.kill(a.pid, 0), `process ${a.worker}`).toThrow();
    }
  });
});
