// `create-oks-page [folder] [options]`: asks a few questions, writes the project, installs its dependencies.
// The questions follow the board (Batch 9, "Installer"): Site name, Database, Media storage, Add sample content?
import { FolderNotEmptyError, generateProject, PRODUCT } from "./generate.js";
import {
  complete,
  folderFromName,
  nameFromFolder,
  parseArgs,
  UsageError,
  type GivenOptions,
  type InstallOptions,
} from "./options.js";
import { drawAnswered, type Choice } from "./terminal.js";

const USAGE = `Usage: create-${PRODUCT} <folder> [options]

  --name <name>             The site's name. Default: from the folder ("my-site" is "My Site").
  --db sqlite|postgres      The database. Default: sqlite (no server needed).
  --database-url <url>      For PostgreSQL: postgres://user:password@host/db
  --storage local|s3        Where uploads go. Default: local (./uploads).
  --s3-bucket <name>        For S3: the bucket.
  --s3-access-key-id <id>   For S3: the access key ID. The secret key is asked, or read from
                            OKS_S3_SECRET_ACCESS_KEY.
  --s3-region <region>      For S3: the region. Default: us-east-1.
  --s3-endpoint <url>       For S3-compatible storage that is not Amazon (Cloudflare R2, MinIO, …).
  --samples, --no-samples   Start the setup with the sample pages chosen, or an empty site. Default: samples.
  --package-manager <name>  npm, pnpm or yarn. Default: the one that started this command.
  --no-install              Write the files and stop: install the dependencies yourself.
  --yes, -y                 Do not ask questions; use the defaults.
`;

export interface Io {
  out(text: string): void;
  /** Asks for a line of text; resolves to the answer, or "" when the person only pressed Enter. */
  ask(question: string, hint?: string): Promise<string>;
  /** Asks for a line that is not shown while typed (a secret key). */
  askSecret(question: string): Promise<string>;
  /** Asks to pick one answer with the arrow keys; resolves to its place in the list. */
  choose(question: string, choices: Choice[], start?: number): Promise<number>;
  interactive: boolean;
  /** Draw the words in colour (a terminal that shows it, and NO_COLOR not set). */
  color?: boolean;
  /** The environment: OKS_S3_SECRET_ACCESS_KEY gives the secret key without asking. */
  env?: Record<string, string | undefined>;
  /** Runs the install command; returns true when it succeeded. */
  run(command: string, args: string[], cwd: string): boolean;
}

const DATABASE_CHOICES: Choice[] = [
  { label: "SQLite", note: "no setup, best to start" },
  { label: "PostgreSQL", note: "paste a connection address" },
];
const STORAGE_CHOICES: Choice[] = [
  { label: "This computer", note: "./uploads" },
  { label: "S3-compatible storage", note: "Amazon S3, Cloudflare R2, MinIO, …" },
];

const databaseWords = (o: GivenOptions) => (o.database === "postgres" ? "PostgreSQL" : "SQLite");
const storageWords = (o: GivenOptions) =>
  o.storage === "s3"
    ? `S3-compatible storage (${o.s3?.bucket ?? ""})`
    : "This computer (./uploads)";

/**
 * Asks what the flags did not say, in the board's order, and shows each answer as a line of its own. Questions are asked
 * only when there is a person to ask and `--yes` was not given; otherwise the answers given or the defaults are shown.
 */
async function questions(given: GivenOptions, io: Io): Promise<GivenOptions> {
  const next: GivenOptions = { ...given, s3: { ...given.s3 } };
  const asking = io.interactive && !given.yes;
  const said = (label: string, value: string) => io.out(drawAnswered(label, value, io.color));

  const suggestedName = next.dir ? nameFromFolder(next.dir) : "My Site";
  if (!next.siteName && asking)
    next.siteName = (await io.ask("Site name", suggestedName)) || suggestedName;
  said("Site name", next.siteName || suggestedName);
  if (!next.dir && next.siteName) next.dir = folderFromName(next.siteName);
  if (next.dir) said("Folder", next.dir);

  if (!next.database && asking)
    next.database =
      (await io.choose("Database", DATABASE_CHOICES, 0)) === 1 ? "postgres" : "sqlite";
  said("Database", databaseWords(next));
  if (next.database === "postgres" && !next.databaseUrl && asking)
    next.databaseUrl = await io.ask("Connection address", "postgres://user:password@host/db");

  if (!next.storage && asking)
    next.storage = (await io.choose("Media storage", STORAGE_CHOICES, 0)) === 1 ? "s3" : "local";
  if (next.storage === "s3") {
    const s3 = next.s3!;
    if (asking) {
      if (!s3.bucket) s3.bucket = await io.ask("Bucket");
      if (s3.endpoint === undefined)
        s3.endpoint = await io.ask("Endpoint", "optional, for storage that is not Amazon");
      if (s3.region === undefined) s3.region = await io.ask("Region", "optional, us-east-1");
      if (!s3.accessKeyId) s3.accessKeyId = await io.ask("Access key ID");
    }
    const fromEnv = io.env?.["OKS_S3_SECRET_ACCESS_KEY"];
    if (fromEnv) s3.secretAccessKey = fromEnv;
    if (!s3.secretAccessKey && asking) s3.secretAccessKey = await io.askSecret("Secret access key");
  }
  said("Media storage", storageWords(next));

  if (next.samples === undefined && asking)
    next.samples =
      (await io.choose("Add sample content?", [{ label: "Yes" }, { label: "No" }], 0)) === 0;
  said("Add sample content?", next.samples === false ? "No" : "Yes");
  return next;
}

/** Runs the installer. Returns the exit code: 0 done, 1 something went wrong, 2 the command was not understood. */
export async function main(argv: string[], io: Io, userAgent?: string): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    io.out(USAGE);
    return 0;
  }
  // The words of the design: a title, a line for each answer, a tick for each thing done, then what to do next.
  const paint = (code: string, text: string) => (io.color ? `\x1b[${code}m${text}\x1b[0m` : text);
  const dim = (text: string) => paint("90", text);
  const bold = (text: string) => paint("1", text);
  const ok = (text: string) => paint("32", `✓ ${text}`);
  let options: InstallOptions;
  try {
    const given = parseArgs(argv);
    io.out(`\n${bold(`${PRODUCT}  ·  create a new site`)}\n`);
    options = complete(await questions(given, io), userAgent);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    io.out(`${error.message}\n\n${USAGE}`);
    return 2;
  }
  if (io.interactive)
    io.out(`\n${dim("Tip: every question has a flag, for example --db sqlite --yes")}`);
  io.out("");
  let made: { dir: string; files: string[] };
  try {
    made = generateProject(options);
  } catch (error) {
    if (!(error instanceof FolderNotEmptyError)) throw error;
    io.out(error.message);
    return 1;
  }
  io.out(ok(`Created ${made.dir} (${made.files.length} files)`));
  io.out(ok("Wrote .env with a new secret key"));
  if (options.install) {
    io.out(dim(`Installing everything with ${options.packageManager}…`));
    if (!io.run(options.packageManager, ["install"], made.dir)) {
      io.out(
        `The install did not finish. Run "${options.packageManager} install" in ${made.dir} when you can.`,
      );
      return 1;
    }
    io.out(ok(`Installed everything with ${options.packageManager}`));
  }
  const run = options.packageManager === "npm" ? "npm run dev" : `${options.packageManager} dev`;
  io.out(
    `\n${bold("Next:")}\n   cd ${options.dir}\n${options.install ? "" : `   ${options.packageManager} install\n`}   ${run}\n\nThen open http://localhost:3000/admin to finish the setup.`,
  );
  return 0;
}
