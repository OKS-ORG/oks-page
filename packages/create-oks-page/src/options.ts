// The questions of the installer (installation guide, "What the installer asks") and their command-line flags.
export const DATABASES = ["sqlite", "postgres"] as const;
export type Database = (typeof DATABASES)[number];
export const STORAGES = ["local", "s3"] as const;
export type Storage = (typeof STORAGES)[number];
export const PACKAGE_MANAGERS = ["npm", "pnpm", "yarn"] as const;
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

/** Where an S3-compatible bucket is and how to reach it (written to .env as OKS_S3_*). */
export interface S3Settings {
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Default: us-east-1. */
  region?: string;
  /** The service's address, for a bucket that is not on Amazon S3 (Cloudflare R2, MinIO, …). */
  endpoint?: string;
}

export interface InstallOptions {
  /** The folder to create. */
  dir: string;
  /** The site's name: the wizard starts with it filled in. */
  siteName: string;
  /** Whether the wizard starts with the sample pages chosen. */
  samples: boolean;
  database: Database;
  /** For PostgreSQL: the connection URL. */
  databaseUrl?: string;
  storage: Storage;
  s3?: S3Settings;
  packageManager: PackageManager;
  /** Install the dependencies after the files are written. */
  install: boolean;
  /** Developers only: link the package from this workspace instead of the registry (`--workspace`). */
  workspace: boolean;
}

/** What was asked on the command line. Anything missing is asked in a question, or takes its default with `--yes`. */
export interface GivenOptions extends Partial<Omit<InstallOptions, "install" | "s3">> {
  install?: boolean;
  yes: boolean;
  s3?: Partial<S3Settings>;
}

export class UsageError extends Error {}

const flagValue = (args: string[], i: number, name: string): string => {
  const value = args[i + 1];
  if (value === undefined || value.startsWith("--")) throw new UsageError(`${name} needs a value.`);
  return value;
};

const oneOf = <T extends string>(name: string, value: string, allowed: readonly T[]): T => {
  if (!(allowed as readonly string[]).includes(value))
    throw new UsageError(`${name} must be one of: ${allowed.join(", ")}.`);
  return value as T;
};

export function parseArgs(args: string[]): GivenOptions {
  const given: GivenOptions = { yes: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--yes" || arg === "-y") given.yes = true;
    else if (arg === "--no-install") given.install = false;
    else if (arg === "--workspace") given.workspace = true;
    else if (arg === "--db") given.database = oneOf("--db", flagValue(args, i++, arg), DATABASES);
    else if (arg === "--database-url") given.databaseUrl = flagValue(args, i++, arg);
    else if (arg === "--storage")
      given.storage = oneOf("--storage", flagValue(args, i++, arg), STORAGES);
    else if (arg === "--name") given.siteName = flagValue(args, i++, arg).trim();
    else if (arg === "--samples") given.samples = true;
    else if (arg === "--no-samples") given.samples = false;
    else if (arg === "--s3-bucket") given.s3 = { ...given.s3, bucket: flagValue(args, i++, arg) };
    else if (arg === "--s3-region") given.s3 = { ...given.s3, region: flagValue(args, i++, arg) };
    else if (arg === "--s3-endpoint")
      given.s3 = { ...given.s3, endpoint: flagValue(args, i++, arg) };
    else if (arg === "--s3-access-key-id")
      given.s3 = { ...given.s3, accessKeyId: flagValue(args, i++, arg) };
    else if (arg === "--package-manager")
      given.packageManager = oneOf(
        "--package-manager",
        flagValue(args, i++, arg),
        PACKAGE_MANAGERS,
      );
    else if (arg.startsWith("-")) throw new UsageError(`Unknown option ${arg}.`);
    else if (given.dir === undefined) given.dir = arg;
    else throw new UsageError(`Only one folder name is expected, but there is also "${arg}".`);
  }
  return given;
}

/** The package manager that started the installer, from `npm_config_user_agent` ("pnpm/10.28.0 npm/? node/v22 ..."). */
export function detectPackageManager(userAgent: string | undefined): PackageManager {
  const name = userAgent?.split(" ")[0]?.split("/")[0];
  return (PACKAGE_MANAGERS as readonly (string | undefined)[]).includes(name)
    ? (name as PackageManager)
    : "npm";
}

/** "my-site" becomes "My Site": the site's name when none was given. */
export function nameFromFolder(dir: string): string {
  const last =
    dir
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop() ?? "";
  const words = last.split(/[-_\s]+/).filter(Boolean);
  return words.length > 0
    ? words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ")
    : "My Site";
}

/** "Anna's Garden" becomes "annas-garden": the folder when only a name was given. */
export function folderFromName(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "my-site";
}

/** A value written on one line of .env: no line breaks, no quotes, no spaces at the ends. */
const envValue = (name: string, value: string | undefined): string | undefined => {
  const v = value?.trim();
  if (!v) return undefined;
  if (/["'`\s]/.test(v)) throw new UsageError(`${name} cannot have spaces, quotes or line breaks.`);
  return v;
};

/** The S3 settings, from the flags and the secret key (asked, or OKS_S3_SECRET_ACCESS_KEY). */
function completeS3(given: Partial<S3Settings> | undefined): S3Settings {
  const bucket = envValue("--s3-bucket", given?.bucket);
  const accessKeyId = envValue("--s3-access-key-id", given?.accessKeyId);
  const secretAccessKey = envValue("The secret access key", given?.secretAccessKey);
  if (!bucket || !accessKeyId || !secretAccessKey)
    throw new UsageError(
      "S3 storage needs --s3-bucket, --s3-access-key-id and the secret key (asked, or in OKS_S3_SECRET_ACCESS_KEY).",
    );
  const endpoint = envValue("--s3-endpoint", given?.endpoint);
  if (endpoint && !/^https?:\/\/[^/]/.test(endpoint))
    throw new UsageError("--s3-endpoint must be an address such as https://s3.example.com");
  const region = envValue("--s3-region", given?.region);
  return {
    bucket,
    accessKeyId,
    secretAccessKey,
    ...(region ? { region } : {}),
    ...(endpoint ? { endpoint } : {}),
  };
}

/** The final options, from the flags and the defaults. A missing folder name or PostgreSQL URL is an error here. */
export function complete(given: GivenOptions, userAgent?: string): InstallOptions {
  const dir = given.dir || (given.siteName ? folderFromName(given.siteName) : "");
  if (!dir) throw new UsageError("Give the folder to create, for example: my-site");
  const database = given.database ?? "sqlite";
  if (database === "postgres") {
    if (!given.databaseUrl) throw new UsageError("PostgreSQL needs --database-url postgres://…");
    if (!/^postgres(ql)?:\/\//.test(given.databaseUrl))
      throw new UsageError("--database-url must start with postgres:// or postgresql://");
  }
  const storage = given.storage ?? "local";
  return {
    dir,
    siteName: given.siteName || nameFromFolder(dir),
    samples: given.samples ?? true,
    database,
    ...(given.databaseUrl ? { databaseUrl: given.databaseUrl } : {}),
    storage,
    ...(storage === "s3" ? { s3: completeS3(given.s3) } : {}),
    packageManager: given.packageManager ?? detectPackageManager(userAgent),
    install: given.install ?? true,
    workspace: given.workspace ?? false,
  };
}
