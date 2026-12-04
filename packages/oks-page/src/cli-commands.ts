// What the `oks` command does inside a project (it finds this file in the project's own copy of the product): `oks migrate` and
// `oks user reset <email>`. The settings (the database and the secret key) are read from the environment, which the
// command line fills from the project's `.env` first.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getAuth } from "./auth";
import { getRunner, migrateDatabase } from "./db";
import { SITE_FILES } from "./site-files";

type Out = (text: string) => void;

/** `oks migrate`: makes the tables of a new database or brings an older one up to date. */
export async function migrateCommand(out: Out): Promise<number> {
  try {
    const applied = await migrateDatabase();
    out(
      applied.length === 0
        ? "The database is up to date. Nothing was changed."
        : `${applied.length} change${applied.length === 1 ? "" : "s"} made to the database.`,
    );
    return 0;
  } catch (error) {
    out(`Problem: ${(error as Error).message}`);
    return 1;
  }
}

/** The start script of a new site (bin/start.mjs): every processor core. */
export const START_SCRIPT = "oks-page-start";

/**
 * Site files an older version wrote with other words. A file that still reads exactly so was never changed by the owner, and is
 * brought up to date. Step 265: the public pages tell Next.js to keep finished pages (generateStaticParams). Step 286:
 * instrumentation.ts also hands Next.js the logger of failing requests (onRequestError).
 */
export const OLDER_SITE_FILES: Record<string, string[]> = {
  "app/[[...slug]]/page.tsx": ['export { default, generateMetadata } from "oks-page/site";\n'],
  "instrumentation.ts": [
    '// Makes the tables of a new database when the server starts. Set OKS_AUTO_MIGRATE=0 to turn this off.\nexport { register } from "oks-page/instrumentation";\n',
  ],
};

/**
 * `oks upgrade`: adds the files of the site (its pages and routes under app/) that this version has and the site does not. A
 * site made by an older version lacks the screens added since; without their files the menu leads to "not found". A file the
 * owner changed stays as it is; one still exactly as an older version wrote it is updated.
 */
export function upgradeCommand(out: Out, folder: string = process.cwd()): number {
  if (!existsSync(join(folder, "package.json")) || !existsSync(join(folder, "app"))) {
    out("Problem: this is not the folder of a site. Run this command in the project's folder.");
    return 1;
  }
  const added: string[] = [];
  const updated: string[] = [];
  for (const [path, content] of Object.entries(SITE_FILES)) {
    const file = join(folder, path);
    if (existsSync(file)) {
      if (!(OLDER_SITE_FILES[path] ?? []).includes(readFileSync(file, "utf8"))) continue;
      writeFileSync(file, content);
      updated.push(path);
      continue;
    }
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    added.push(path);
  }
  // Step 266: `npm start` uses every processor core. Only a start script still as the installer wrote it is changed.
  const pkgFile = join(folder, "package.json");
  try {
    const pkg = JSON.parse(readFileSync(pkgFile, "utf8")) as { scripts?: Record<string, string> };
    if (pkg.scripts?.["start"] === "next start") {
      pkg.scripts["start"] = START_SCRIPT;
      writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + "\n");
      updated.push("package.json (npm start now uses every processor core)");
    }
  } catch {
    // A package.json that is not plain JSON is the owner's own: left as it is.
  }
  if (added.length + updated.length === 0) {
    out("The site has every file this version needs. Nothing was changed.");
    return 0;
  }
  for (const path of added) out(`Added ${path}`);
  for (const path of updated) out(`Updated ${path}`);
  const files = (n: number) => `${n} file${n === 1 ? "" : "s"}`;
  const done = [
    added.length ? `${files(added.length)} added` : "",
    updated.length ? `${files(updated.length)} updated` : "",
  ]
    .filter(Boolean)
    .join(", ");
  out(`${done}. Build the site again (npm run build) and restart it.`);
  return 0;
}

/** A password for one use: 20 characters of letters and digits, written once and kept nowhere else. */
export function oneTimePassword(): string {
  const letters = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(20);
  return Array.from(bytes, (b) => letters[b % letters.length]).join("");
}

/**
 * `oks user reset <email>`: gives the account a new one-time password, signs the person out everywhere and writes a line in
 * the audit log (AU-43). It proves that you run the server by needing the site's secret key (`OKS_SECRET`).
 */
export async function userResetCommand(
  args: string[],
  out: Out,
  env: Record<string, string | undefined> = process.env,
): Promise<number> {
  const email = args.find((a) => !a.startsWith("--"));
  if (!email) {
    out("Usage: oks user reset <email>");
    return 2;
  }
  const secret = env["OKS_SECRET"];
  if (!secret) {
    out(
      "Problem: OKS_SECRET is not set. Run this command in the project's folder, where the .env file is.",
    );
    return 1;
  }
  try {
    getRunner();
    const password = oneTimePassword();
    const result = await getAuth(env["OKS_SITE_URL"] ?? "http://localhost:3000").recover({
      secret,
      email,
      newPassword: password,
    });
    out(`The password of ${email} is now: ${password}`);
    out(
      `${result.sessionsRemoved} sign-in${result.sessionsRemoved === 1 ? "" : "s"} ended. Give the password to the person, ` +
        "and ask them to sign in and change it on the account page. It is not kept anywhere else.",
    );
    return 0;
  } catch (error) {
    out(`Problem: ${(error as Error).message}`);
    return 1;
  }
}
