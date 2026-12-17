// The installer: what it asks, what it writes, and what it refuses.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { main, type Io } from "./cli.js";
import { EXPORT_REMOVED, generateProject, newSecret, PRODUCT, projectFiles } from "./generate.js";
import {
  complete,
  detectPackageManager,
  folderFromName,
  nameFromFolder,
  parseArgs,
  UsageError,
} from "./options.js";
import { drawAnswered, drawChoice, pressKey } from "./terminal.js";

describe("the options", () => {
  test("flags are read, and the defaults are SQLite, local uploads and installing", () => {
    expect(parseArgs(["my-site", "--db", "sqlite", "--yes"])).toEqual({
      dir: "my-site",
      database: "sqlite",
      yes: true,
    });
    expect(complete(parseArgs(["my-site"]), "pnpm/10.28.0 npm/? node/v22")).toEqual({
      dir: "my-site",
      siteName: "My Site",
      samples: true,
      database: "sqlite",
      storage: "local",
      packageManager: "pnpm",
      install: true,
      workspace: false,
    });
  });

  test("the package manager comes from the user agent, and falls back to npm", () => {
    expect(detectPackageManager("yarn/4.1.0 npm/? node/v22.0.0")).toBe("yarn");
    expect(detectPackageManager("bun/1.2 npm/? node/v22")).toBe("npm");
    expect(detectPackageManager(undefined)).toBe("npm");
  });

  test("wrong answers are refused with a plain message", () => {
    const refused = (args: string[]) => {
      try {
        complete(parseArgs(args));
      } catch (error) {
        expect(error).toBeInstanceOf(UsageError);
        return (error as Error).message;
      }
      throw new Error("was not refused");
    };
    expect(refused([])).toMatch(/Give the folder/);
    expect(refused(["a", "--db", "mysql"])).toMatch(/--db must be one of: sqlite, postgres/);
    expect(refused(["a", "--db", "postgres"])).toMatch(/needs --database-url/);
    expect(refused(["a", "--db", "postgres", "--database-url", "mysql://x"])).toMatch(
      /must start with postgres/,
    );
    expect(refused(["a", "--storage", "ftp"])).toMatch(/--storage must be one of: local, s3/);
    expect(refused(["a", "--storage", "s3"])).toMatch(/S3 storage needs --s3-bucket/);
    expect(
      refused(["a", "--storage", "s3", "--s3-bucket", "my bucket", "--s3-access-key-id", "k"]),
    ).toMatch(/cannot have spaces/);
    expect(refused(["a", "b"])).toMatch(/Only one folder name/);
    expect(refused(["a", "--nope"])).toMatch(/Unknown option --nope/);
    expect(refused(["a", "--db"])).toMatch(/--db needs a value/);
  });
});

describe("the board's questions (step 298)", () => {
  test("the site's name and the folder come from each other", () => {
    expect(nameFromFolder("my-site")).toBe("My Site");
    expect(nameFromFolder("/home/anna/garden_notes/")).toBe("Garden Notes");
    expect(folderFromName("Anna’s Café Garden")).toBe("annas-cafe-garden");
    expect(folderFromName("!!!")).toBe("my-site");
    expect(complete(parseArgs(["--name", "Anna's Garden"]))).toMatchObject({
      dir: "annas-garden",
      siteName: "Anna's Garden",
    });
  });

  test("a choice is drawn with a dot on the chosen answer, and the arrow keys move it round", () => {
    const db = [
      { label: "SQLite", note: "no setup, best to start" },
      { label: "PostgreSQL", note: "paste a connection address" },
    ];
    const lines = drawChoice("Database", db, 1);
    expect(lines[0]).toMatch(/^◆ {2}Database +○ SQLite \(no setup, best to start\)$/);
    expect(lines[1]).toMatch(/● PostgreSQL \(paste a connection address\)$/);
    expect(lines.at(-1)).toContain("↑ ↓ or ← → to choose  ·  Enter to confirm  ·  Esc to quit");
    expect(drawChoice("Add sample content?", [{ label: "Yes" }, { label: "No" }], 0)[0]).toMatch(
      /● Yes {3}○ No$/,
    );
    expect(drawAnswered("Database", "SQLite")).toMatch(/^◇ {2}Database {15}SQLite$/);
    expect(pressKey(0, 2, { name: "down" })).toEqual({ index: 1 });
    expect(pressKey(1, 2, { name: "right" })).toEqual({ index: 0 });
    expect(pressKey(0, 2, { name: "up" })).toEqual({ index: 1 });
    expect(pressKey(1, 2, { name: "return" })).toEqual({ done: 1 });
    expect(pressKey(1, 2, { name: "escape" })).toEqual({ quit: true });
    expect(pressKey(1, 2, { name: "c", ctrl: true })).toEqual({ quit: true });
  });

  test("S3 storage writes its settings to .env, and the answers for the wizard to .oks/setup.json", () => {
    const base = mkdtempSync(join(tmpdir(), "oks-s3-"));
    try {
      const made = generateProject(
        complete({
          dir: join(base, "s3"),
          yes: true,
          siteName: "Anna's Garden",
          samples: false,
          storage: "s3",
          s3: {
            bucket: "pics",
            accessKeyId: "AKID",
            secretAccessKey: "s3cret",
            endpoint: "https://r2.example.com",
          },
        }),
      );
      const env = readFileSync(join(made.dir, ".env"), "utf8");
      expect(env).toContain(
        "OKS_STORAGE=s3\nOKS_S3_BUCKET=pics\nOKS_S3_ENDPOINT=https://r2.example.com",
      );
      expect(env).toContain("OKS_S3_ACCESS_KEY_ID=AKID\nOKS_S3_SECRET_ACCESS_KEY=s3cret");
      expect(env).not.toContain("OKS_S3_REGION");
      expect(JSON.parse(readFileSync(join(made.dir, ".oks", "setup.json"), "utf8"))).toEqual({
        siteName: "Anna's Garden",
        samples: false,
      });
      // .oks is not committed: the answers stay on this computer.
      expect(readFileSync(join(made.dir, ".gitignore"), "utf8").split("\n")).toContain(".oks");
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

describe("the project", () => {
  let base = "";
  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "oks-create-"));
  });
  afterEach(() => rmSync(base, { recursive: true, force: true }));

  const options = (over = {}) =>
    complete({ dir: join(base, "My Site"), yes: true, ...over }, "pnpm/10.28.0");

  test("a new site gets every screen and address the product has", () => {
    // The product's own test site is the list; only the pages made for the tests are left out. A screen missing here is a
    // "not found" on a real site (the Appearance screen was, up to beta.4).
    const testOnly = /^app\/(api\/test|test-form)\//;
    const site = fileURLToPath(new URL("../../../apps/site/", import.meta.url));
    const has = readdirSync(join(site, "app"), { recursive: true })
      .map((name) => `app/${String(name).replaceAll("\\", "/")}`)
      .filter((path) => /\.tsx?$/.test(path) && !testOnly.test(path));
    const options = complete(parseArgs(["my-site"]));
    const written = new Set(projectFiles(options, newSecret()).map((f) => f.path));
    expect(has.length).toBeGreaterThan(100);
    expect(has.filter((path) => !written.has(path))).toEqual([]);
  });

  test("no file is listed twice in a project", () => {
    const paths = projectFiles(options(), "x".repeat(40)).map((f) => f.path);
    const twice = paths.filter((path, i) => paths.indexOf(path) !== i);
    expect(twice).toEqual([]);
  });

  test("every file of a project is written, with a package name made from the folder", () => {
    const made = generateProject(options());
    expect(made.files).toEqual(
      expect.arrayContaining([
        "package.json",
        ".env",
        ".gitignore",
        "next.config.mjs",
        "proxy.ts",
        "instrumentation.ts",
        "app/layout.tsx",
        "app/[[...slug]]/page.tsx",
        "app/admin/setup/page.tsx",
        "app/admin/page.tsx",
        "app/admin/login/page.tsx",
        "app/admin/pages/page.tsx",
        "app/admin/posts/[id]/page.tsx",
        "app/api/admin/entries/[id]/route.ts",
        "app/api/setup/route.ts",
        "app/api/auth/[...all]/route.ts",
        "app/not-found-handler/route.ts",
        "app/oks-not-found/page.tsx",
        "app/oks-not-found/not-found.tsx",
        "data/.gitkeep",
        "uploads/.gitkeep",
      ]),
    );
    const pkg = JSON.parse(readFileSync(join(made.dir, "package.json"), "utf8"));
    expect(pkg.name).toBe("my-site");
    // The exact version: a reinstall never moves the site to a newer release on its own.
    expect(pkg.dependencies[PRODUCT]).toMatch(/^\d+\.\d+\.\d+/);
    expect(pkg.dependencies.next).toBe("16.4.6");
    // pnpm 10 must be allowed to build the SQLite driver.
    expect(pkg.pnpm.onlyBuiltDependencies).toEqual(["better-sqlite3"]);
  });

  test("a project can export a static site: the export files, the build script and the command are there", () => {
    const files = Object.fromEntries(
      projectFiles(options(), "x".repeat(40)).map((f) => [f.path, f.content]),
    );
    expect(files["export/page.tsx"]).toContain(
      `export { default, generateMetadata, generateStaticParams } from "${PRODUCT}/site-export";`,
    );
    expect(JSON.parse(files["export/removed.json"]!)).toEqual(EXPORT_REMOVED);
    expect(files["scripts/build-export.mjs"]).toContain(
      `import { runExportBuild } from "${PRODUCT}/export-build";`,
    );
    const pkg = JSON.parse(files["package.json"]!);
    expect(pkg.scripts.export).toBe("oks export . --uploads uploads");
    // Step 266: `npm start` uses every processor core (the product's bin/start.mjs).
    expect(pkg.scripts.start).toBe(`${PRODUCT}-start`);
    expect(pkg.devDependencies[`@${PRODUCT}/cli`]).toMatch(/^\d+\.\d+\.\d+/);
    // The list in a new project is the one this repository's own site uses, so what `oks export --check` reads is the same.
    const own = JSON.parse(
      readFileSync(new URL("../../../apps/site/export/removed.json", import.meta.url), "utf8"),
    );
    expect(own).toEqual(EXPORT_REMOVED);
  });

  test("the files only re-export from the package, and the proxy writes its own matcher", () => {
    const files = Object.fromEntries(
      projectFiles(options(), "x".repeat(40)).map((f) => [f.path, f.content]),
    );
    expect(files["app/layout.tsx"]).toBe(`export { default } from "${PRODUCT}/layout";\n`);
    expect(files["app/api/auth/[...all]/route.ts"]).toBe(
      `export { GET, POST } from "${PRODUCT}/api-auth";\n`,
    );
    expect(files["next.config.mjs"]).toContain(`import { withOksPage } from "${PRODUCT}/next";`);
    expect(files["proxy.ts"]).toContain("export const config = {");
    expect(files["proxy.ts"]).toContain(`export { proxy } from "${PRODUCT}/proxy";`);
  });

  test("each project gets its own secret key of at least 32 characters, and .env is not committed", () => {
    expect(newSecret()).not.toBe(newSecret());
    const a = readFileSync(
      join(generateProject(options({ dir: join(base, "a") })).dir, ".env"),
      "utf8",
    );
    const b = readFileSync(
      join(generateProject(options({ dir: join(base, "b") })).dir, ".env"),
      "utf8",
    );
    const secret = (env: string) => /^OKS_SECRET=(.+)$/m.exec(env)![1]!;
    expect(secret(a).length).toBeGreaterThanOrEqual(32);
    expect(secret(a)).not.toBe(secret(b));
    expect(readFileSync(join(base, "a", ".gitignore"), "utf8").split("\n")).toContain(".env");
  });

  test("SQLite writes the file path; PostgreSQL writes the URL", () => {
    const sqlite = readFileSync(
      join(generateProject(options({ dir: join(base, "s") })).dir, ".env"),
      "utf8",
    );
    expect(sqlite).toContain("OKS_SQLITE_PATH=./data/site.sqlite");
    expect(sqlite).not.toContain("OKS_DATABASE_URL");
    const pg = readFileSync(
      join(
        generateProject(
          options({
            dir: join(base, "p"),
            database: "postgres",
            databaseUrl: "postgres://u:p@h/db",
          }),
        ).dir,
        ".env",
      ),
      "utf8",
    );
    expect(pg).toContain("OKS_DATABASE_URL=postgres://u:p@h/db");
    expect(pg).not.toContain("OKS_SQLITE_PATH=");
  });

  test("a folder with files in it is refused and left as it was; an empty one is used", () => {
    const dir = join(base, "taken");
    mkdirSync(dir);
    writeFileSync(join(dir, "mine.txt"), "keep");
    expect(() => generateProject(options({ dir }))).toThrow(/is not empty/);
    expect(readFileSync(join(dir, "mine.txt"), "utf8")).toBe("keep");
    expect(existsSync(join(dir, "package.json"))).toBe(false);
    const empty = join(base, "empty");
    mkdirSync(empty);
    expect(() => generateProject(options({ dir: empty }))).not.toThrow();
  });
});

describe("the command", () => {
  let base = "";
  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "oks-cmd-"));
  });
  afterEach(() => rmSync(base, { recursive: true, force: true }));

  function terminal(answers: (string | number)[] = [], interactive = false) {
    const out: string[] = [];
    const asked: string[] = [];
    const ran: string[][] = [];
    const io: Io = {
      interactive,
      out: (text) => out.push(text),
      ask: async (question) => {
        asked.push(question);
        return String(answers.shift() ?? "");
      },
      askSecret: async (question) => {
        asked.push(`${question} (hidden)`);
        return String(answers.shift() ?? "");
      },
      choose: async (question) => {
        asked.push(question);
        return Number(answers.shift() ?? 0);
      },
      run: (command, args) => {
        ran.push([command, ...args]);
        return true;
      },
    };
    return { io, out, asked, ran };
  }

  test("with --yes it asks nothing, writes the site, installs, and says what to do next", async () => {
    const t = terminal();
    const code = await main([join(base, "site"), "--yes"], t.io, "pnpm/10.28.0");
    expect(code).toBe(0);
    expect(t.asked).toEqual([]);
    expect(t.ran).toEqual([["pnpm", "install"]]);
    expect(existsSync(join(base, "site", "package.json"))).toBe(true);
    expect(t.out.join("\n")).toContain(
      "Then open http://localhost:3000/admin to finish the setup.",
    );
    // The words of the design: a title, what was chosen, a tick for each thing done, then what to do next.
    const said = t.out.join("\n");
    expect(said).toContain("create a new site");
    expect(said).toMatch(/◇ {2}Site name {14}Site\n/);
    expect(said).toMatch(/◇ {2}Database {15}SQLite\n/);
    expect(said).toMatch(/◇ {2}Media storage {10}This computer \(\.\/uploads\)\n/);
    expect(said).toMatch(/◇ {2}Add sample content\? {4}Yes/);
    expect(said).toContain("✓ Wrote .env with a new secret key");
    expect(said).toContain("✓ Installed everything with pnpm");
    expect(said).toContain("Next:\n   cd ");
    expect(said).not.toContain("\x1b[");
  });

  test("--no-install writes the files and tells the person to install", async () => {
    const t = terminal();
    expect(await main([join(base, "site"), "--no-install"], t.io, "npm/10 node/v22")).toBe(0);
    expect(t.ran).toEqual([]);
    expect(t.out.join("\n")).toContain("npm install");
  });

  test("on a terminal it asks the board's questions in order, for what the flags left out", async () => {
    const t = terminal(
      ["Anna's Garden", 1, "postgres://u:p@h/db", 1, "pics", "", "eu-west-1", "AKID", "s3cret", 1],
      true,
    );
    expect(await main([join(base, "asked"), "--no-install"], t.io, "pnpm/10")).toBe(0);
    expect(t.asked).toEqual([
      "Site name",
      "Database",
      "Connection address",
      "Media storage",
      "Bucket",
      "Endpoint",
      "Region",
      "Access key ID",
      "Secret access key (hidden)",
      "Add sample content?",
    ]);
    const env = readFileSync(join(base, "asked", ".env"), "utf8");
    expect(env).toContain("OKS_DATABASE_URL=postgres://u:p@h/db");
    expect(env).toContain("OKS_S3_REGION=eu-west-1");
    expect(env).toContain("OKS_S3_SECRET_ACCESS_KEY=s3cret");
    expect(env).not.toContain("OKS_S3_ENDPOINT");
    expect(JSON.parse(readFileSync(join(base, "asked", ".oks", "setup.json"), "utf8"))).toEqual({
      siteName: "Anna's Garden",
      samples: false,
    });
    const said = t.out.join("\n");
    expect(said).toMatch(/◇ {2}Database {15}PostgreSQL/);
    expect(said).toMatch(/◇ {2}Media storage {10}S3-compatible storage \(pics\)/);
    // The secret is never shown.
    expect(said).not.toContain("s3cret");
  });

  test("the S3 secret key can come from OKS_S3_SECRET_ACCESS_KEY; without it --yes is refused", async () => {
    const flags = [
      "--storage",
      "s3",
      "--s3-bucket",
      "pics",
      "--s3-access-key-id",
      "AKID",
      "--yes",
      "--no-install",
    ];
    const without = terminal();
    expect(await main([join(base, "a"), ...flags], without.io)).toBe(2);
    expect(without.out.join("\n")).toContain("S3 storage needs --s3-bucket");
    const t = terminal();
    t.io.env = { OKS_S3_SECRET_ACCESS_KEY: "from-env" };
    expect(await main([join(base, "b"), ...flags], t.io)).toBe(0);
    expect(t.asked).toEqual([]);
    expect(readFileSync(join(base, "b", ".env"), "utf8")).toContain(
      "OKS_S3_SECRET_ACCESS_KEY=from-env",
    );
  });

  test("a mistake is answered with the usage text and code 2; a taken folder with code 1", async () => {
    const bad = terminal();
    expect(await main(["x", "--db", "mysql"], bad.io)).toBe(2);
    expect(bad.out.join("\n")).toContain("Usage:");
    mkdirSync(join(base, "taken"));
    writeFileSync(join(base, "taken", "f"), "x");
    const taken = terminal();
    expect(await main([join(base, "taken"), "--yes"], taken.io)).toBe(1);
    expect(taken.out.join("\n")).toMatch(/is not empty/);
  });

  test("a failed install is reported, and the files stay", async () => {
    const t = terminal();
    t.io.run = () => false;
    expect(await main([join(base, "site"), "--yes"], t.io, "pnpm/10")).toBe(1);
    expect(t.out.join("\n")).toMatch(/install did not finish/);
    expect(existsSync(join(base, "site", ".env"))).toBe(true);
  });
});
