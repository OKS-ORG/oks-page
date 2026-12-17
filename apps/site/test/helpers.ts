// Shared by the site tests: building the app, starting it, and putting data in the database.
import type { TestDb } from "@oks-page/db/testing";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { join } from "node:path";

export const siteDir = join(import.meta.dirname, "..");
export const next = join(siteDir, "node_modules", "next", "dist", "bin", "next");
export const T = new Date(1_700_000_000_000);

/** One build serves both databases: the pages read the database only when they are asked for. OKS_REUSE_BUILD=1 keeps an existing build. */
let built = false;

export function buildSite() {
  // Once per test process: a file that brings in more tests (security.cases.ts) shares the build.
  if (built) return;
  built = true;
  if (process.env["OKS_REUSE_BUILD"] && existsSync(join(siteDir, ".next", "BUILD_ID"))) return;
  execFileSync(process.execPath, [next, "build"], {
    cwd: siteDir,
    env: { ...process.env, OKS_SQLITE_PATH: "/nonexistent", OKS_BUILD: "" },
    stdio: "pipe",
  });
}

export const freePort = () =>
  new Promise<number>((resolve) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const port = (s.address() as { port: number }).port;
      s.close(() => resolve(port));
    });
  });

/** The launcher a new site's `npm start` runs: every processor core (step 266). */
export const launcher = join(
  siteDir,
  "node_modules",
  (JSON.parse(readFileSync(join(siteDir, "..", "..", "brand.json"), "utf8")) as { product: string })
    .product,
  "bin",
  "start.mjs",
);

export async function startSite(
  kind: string,
  db: TestDb,
  extra: Record<string, string> = {},
  how: { launcher?: boolean } = {},
) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  // Backups of a test site go to a folder of their own, never into the project. It is removed when the site stops: /tmp
  // is held in memory, and the backups of a whole run (each with a new site's sample photos, step 339) filled it.
  const backups = mkdtempSync(join(tmpdir(), "oks-backups-"));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    OKS_TEST: "1",
    // The tests never ask YouTube or Vimeo for a picture (PB-94 has its own tests with a fake network).
    OKS_VIDEO_COVERS: "off",
    PORT: String(port),
    NODE_ENV: "production",
    OKS_BACKUP_DIR: backups,
    // The files of a test site go to a folder of its own database (the same one when the site is started again), so a
    // backup holds only that site's files: one folder shared by every test site kept the files of every run, and each
    // test backup had grown to hundreds of MB once new sites came with sample photos (step 339).
    OKS_UPLOADS_DIR: join(
      siteDir,
      "uploads",
      `test-${createHash("sha256").update(db.location).digest("hex").slice(0, 16)}`,
    ),
    // The daily backup is off in the tests unless a test turns it on.
    OKS_BACKUP_DAILY: "off",
    // The site's address, as a production site sets it (a test can leave it out with OKS_SITE_URL: "").
    OKS_SITE_URL: base,
    ...Object.fromEntries(
      Object.entries(extra).map(([k, v]) => [k, v.replaceAll("{port}", String(port))]),
    ),
  };
  for (const [k, v] of Object.entries(env)) if (v === "") delete env[k];
  if (kind === "sqlite") env["OKS_SQLITE_PATH"] = db.location;
  else {
    env["OKS_DATABASE_URL"] = process.env["DATABASE_URL"]!;
    env["OKS_PG_SEARCH_PATH"] = db.location;
  }
  const server = spawn(
    process.execPath,
    [
      how.launcher ? launcher : next,
      ...(how.launcher ? [] : ["start"]),
      "-p",
      String(port),
      "-H",
      "127.0.0.1",
    ],
    { cwd: siteDir, env, stdio: "pipe" },
  );
  server.on("exit", () => rmSync(backups, { recursive: true, force: true }));
  let log = "";
  server.stdout?.on("data", (d) => (log += d));
  server.stderr?.on("data", (d) => (log += d));
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/not-found-handler`)).status === 404)
        return { server, base, port, log: () => log };
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  server.kill();
  throw new Error("The site did not start:\n" + log);
}

export async function seed(db: TestDb) {
  const site = "SITE0000000000000000000001";
  const user = "USER0000000000000000000001";
  await db.run("insert into sites (id, name, created_at, updated_at) values (?, 'S', ?, ?)", [
    site,
    T,
    T,
  ]);
  await db.run(
    "insert into users (id, name, email, created_at, updated_at) values (?, 'U', 'u@example.com', ?, ?)",
    [user, T, T],
  );
  let n = 0;
  const entry = async (slug: string, title: string, status = "published", type = "page") => {
    const id = `ENT${String(++n).padStart(23, "0")}`;
    await db.run(
      "insert into entries (id, site_id, type_key, status, title, slug, author_id, fields, body, plain_text, html, seo, meta, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, '{}', '[]', ?, ?, '{}', '{}', ?, ?)",
      [id, site, type, status, title, slug, user, title, `<p>${title} body</p>`, T, T],
    );
    return id;
  };
  return { site, user, entry };
}

/** The export build (static mode) of the site, written to `out`, reading the given database. */
export function buildExport(
  kind: string,
  db: TestDb,
  out: string,
  extra: Record<string, string> = {},
) {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
  if (kind === "sqlite") env["OKS_SQLITE_PATH"] = db.location;
  else {
    env["OKS_DATABASE_URL"] = process.env["DATABASE_URL"]!;
    env["OKS_PG_SEARCH_PATH"] = db.location;
  }
  execFileSync(process.execPath, [join(siteDir, "scripts", "build-export.mjs"), out], {
    cwd: siteDir,
    env,
    stdio: "pipe",
  });
}

/** A Chrome or Chromium to drive, or null. In CI one must exist. */
export function findBrowser(): string | null {
  const candidates = [
    process.env["CHROMIUM_PATH"],
    "/opt/pw-browsers/chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  return candidates.find((p): p is string => typeof p === "string" && existsSync(p)) ?? null;
}
