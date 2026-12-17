// Writes a new project: the few small files that re-export the site, the admin and the API from the package
// (architecture overview, "What a site project looks like").
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import type { InstallOptions } from "./options.js";

const own = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  name: string;
  version: string;
};
/** The package this installer installs: its own name without the "create-" in front. */
export const PRODUCT = own.name.replace(/^create-/, "");
/** What the export build leaves out of a project, and the page it puts in place (the same list `oks export --check` reads). */
export const EXPORT_REMOVED = {
  removed: [
    "proxy.ts",
    "app/api",
    "app/not-found-handler",
    "app/maintenance-handler",
    "app/search",
    "app/preview",
    "app/privacy-request",
    "app/collect",
    "app/sitemap.xml",
    "app/robots.txt",
    "app/feed.xml",
    "app/atom.xml",
    "app/category",
    "app/test-form",
    "app/admin",
    "app/uploads",
    "app/fonts",
    "app/site-style",
    "app/page-style",
  ],
  replaced: { "app/[[...slug]]/page.tsx": "export/page.tsx" },
};
const NEXT = "16.4.6";
const REACT = "19.3.1";

export class FolderNotEmptyError extends Error {}

/** A name that is allowed in a package.json: lower case letters, digits and hyphens. */
export const packageNameOf = (dir: string): string =>
  basename(resolve(dir))
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "site";

export interface ProjectFile {
  path: string;
  content: string;
}

/** The files of a project, as data, so tests can read them without writing anything. */
export function projectFiles(options: InstallOptions, secret: string): ProjectFile[] {
  const from = (part: string) => `"${PRODUCT}/${part}"`;
  const packageJson = {
    name: packageNameOf(options.dir),
    version: "0.1.0",
    private: true,
    type: "module",
    scripts: {
      dev: "next dev",
      build: "next build",
      // Every processor core, as far as the memory allows (OKS_WORKERS sets how many); "next start" uses one.
      start: `${PRODUCT}-start`,
      // Static mode: make the exported site in `out`, then send it to a place (Tools > Publish, or `oks publish`).
      export: "oks export . --uploads uploads",
    },
    // pnpm 10 does not run install scripts unless they are allowed: without this the SQLite driver is never built.
    pnpm: { onlyBuiltDependencies: ["better-sqlite3"] },
    dependencies: {
      next: NEXT,
      // The exact version: a site changes version only when its owner upgrades it (a range would take a newer beta on any
      // reinstall).
      [PRODUCT]: options.workspace ? "workspace:*" : own.version,
      react: REACT,
      "react-dom": REACT,
    },
    devDependencies: {
      [`@${PRODUCT}/cli`]: options.workspace ? "workspace:*" : own.version,
      "@types/node": "^22.20.5",
      "@types/react": "^19.3.0",
      typescript: "~5.9.3",
    },
  };
  const env = [
    "# The secret key of this site. Keep it private and never commit this file.",
    `OKS_SECRET=${secret}`,
    "",
    options.database === "sqlite"
      ? "# SQLite: the database is this file."
      : "# PostgreSQL: the connection URL.",
    options.database === "sqlite"
      ? "OKS_SQLITE_PATH=./data/site.sqlite"
      : `OKS_DATABASE_URL=${options.databaseUrl}`,
    "",
    "# The public address of the site, once it has one (it decides whether cookies are Secure).",
    "# OKS_SITE_URL=https://example.com",
    "",
    ...(options.s3
      ? [
          "# Media storage: an S3-compatible bucket.",
          "OKS_STORAGE=s3",
          `OKS_S3_BUCKET=${options.s3.bucket}`,
          ...(options.s3.region ? [`OKS_S3_REGION=${options.s3.region}`] : []),
          ...(options.s3.endpoint ? [`OKS_S3_ENDPOINT=${options.s3.endpoint}`] : []),
          `OKS_S3_ACCESS_KEY_ID=${options.s3.accessKeyId}`,
          `OKS_S3_SECRET_ACCESS_KEY=${options.s3.secretAccessKey}`,
          "",
        ]
      : []),
  ].join("\n");
  return [
    { path: "package.json", content: JSON.stringify(packageJson, null, 2) + "\n" },
    { path: ".env", content: env },
    // The installer's answers: the setup wizard starts with them filled in (.oks is not committed).
    {
      path: ".oks/setup.json",
      content:
        JSON.stringify({ siteName: options.siteName, samples: options.samples }, null, 2) + "\n",
    },
    // Static mode (spec 10): the export build leaves out what needs a server and draws the public pages ahead of time.
    {
      path: "export/page.tsx",
      content: `// The page for the export build (static mode): used in place of app/[[...slug]]/page.tsx by scripts/build-export.mjs.\nexport { default, generateMetadata, generateStaticParams } from ${from("site-export")};\n`,
    },
    { path: "export/removed.json", content: JSON.stringify(EXPORT_REMOVED, null, 2) + "\n" },
    {
      path: "scripts/build-export.mjs",
      content: `// Builds the public pages as plain files (static mode): \`oks export\` runs this.\nimport { runExportBuild } from ${from("export-build")};\n\nawait runExportBuild(process.argv[2]);\n`,
    },
    {
      path: ".gitignore",
      content:
        "node_modules\n.next\n.env\ndata\nuploads\nbackups\n.oks\nnext-env.d.ts\n*.tsbuildinfo\n",
    },
    {
      path: "README.md",
      content: `# ${packageNameOf(options.dir)}\n\nA site made with ${PRODUCT}.\n\n\`\`\`bash\n${options.packageManager} ${options.packageManager === "npm" ? "run " : ""}dev\n\`\`\`\n\nThen open http://localhost:3000/admin to finish the setup.\n\nThe secret key and the database settings are in \`.env\`. Do not commit that file.\n`,
    },
    {
      path: "next.config.mjs",
      content: `import { withOksPage } from ${from("next")};\n\nexport default withOksPage({});\n`,
    },
    {
      path: "tsconfig.json",
      content:
        JSON.stringify(
          {
            compilerOptions: {
              target: "ES2023",
              lib: ["dom", "dom.iterable", "ES2023"],
              strict: true,
              noEmit: true,
              esModuleInterop: true,
              module: "esnext",
              moduleResolution: "bundler",
              resolveJsonModule: true,
              isolatedModules: true,
              jsx: "react-jsx",
              incremental: true,
              skipLibCheck: true,
              plugins: [{ name: "next" }],
            },
            include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
            exclude: ["node_modules"],
          },
          null,
          2,
        ) + "\n",
    },
    // Next.js reads the matcher while it builds, so it is written here and not re-exported.
    {
      path: "proxy.ts",
      content: `export { proxy } from ${from("proxy")};\n// Next.js reads the matcher while it builds, so it is written out here and not re-exported.\nexport const config = {\n  matcher: [\n    "/((?!api|admin|_next|robots.txt|sitemap.xml|feed.xml|atom.xml|not-found-handler|maintenance-handler|test-form|uploads|fonts|site-style|page-style|favicon.ico).*)",\n  ],\n};\n`,
    },
    {
      path: "instrumentation.ts",
      content: `// Makes the tables of a new database when the server starts (set OKS_AUTO_MIGRATE=0 to turn this off), and logs each failing request as one line of JSON.\nexport { register, onRequestError } from ${from("instrumentation")};\n`,
    },
    { path: "app/layout.tsx", content: `export { default } from ${from("layout")};\n` },
    {
      path: "app/[[...slug]]/page.tsx",
      content: `export { default, generateMetadata, generateStaticParams } from ${from("site")};\n`,
    },
    {
      path: "app/preview/[id]/page.tsx",
      content: `export { default, metadata } from ${from("preview-page")};\n`,
    },
    {
      path: "app/search/page.tsx",
      content: `export { default, metadata } from ${from("search-page")};\n`,
    },
    {
      path: "app/maintenance-handler/route.ts",
      content: `export { GET } from ${from("maintenance-handler")};\n`,
    },
    {
      path: "app/not-found-handler/route.ts",
      content: `export { GET } from ${from("not-found-handler")};\n`,
    },
    {
      // An address the site does not have: the proxy sends it to this folder, whose page is drawn in the theme's look
      // with a 404 (step 340).
      path: "app/oks-not-found/page.tsx",
      content: `export { default } from ${from("site-not-found-page")};\n`,
    },
    {
      path: "app/oks-not-found/not-found.tsx",
      content: `export { default } from ${from("site-not-found")};\n`,
    },
    {
      path: "app/admin/not-found.tsx",
      content: `export { default } from ${from("admin-not-found")};\n`,
    },
    {
      path: "app/admin/error.tsx",
      // Next.js wants the error screen's own file to be a client one.
      content: `"use client";\nexport { default } from ${from("admin-error")};\n`,
    },
    {
      // A public page that fails, and a failure of the whole layout: plain words in place of Next.js's own page (audit Q2).
      path: "app/error.tsx",
      content: `"use client";\nexport { default } from ${from("site-error")};\n`,
    },
    {
      path: "app/global-error.tsx",
      content: `"use client";\nexport { default } from ${from("site-global-error")};\n`,
    },
    {
      path: "app/admin/[...missing]/page.tsx",
      content: `export { default, metadata } from ${from("admin-missing-page")};\n`,
    },
    {
      path: "app/admin/setup/page.tsx",
      content: `export { default, metadata } from ${from("setup-page")};\n`,
    },
    {
      path: "app/admin/page.tsx",
      content: `export { default, metadata } from ${from("admin-page")};\n`,
    },
    {
      path: "app/admin/login/page.tsx",
      content: `export { default, metadata } from ${from("login-page")};\n`,
    },
    {
      path: "app/admin/forgot-password/page.tsx",
      content: `export { default, metadata } from ${from("forgot-password-page")};\n`,
    },
    {
      path: "app/admin/reset-password/page.tsx",
      content: `export { default, metadata } from ${from("reset-password-page")};\n`,
    },
    {
      path: "app/admin/media/page.tsx",
      content: `export { default, metadata } from ${from("media-page")};\n`,
    },
    {
      path: "app/admin/settings/general/page.tsx",
      content: `export { default, metadata } from ${from("settings-general-page")};\n`,
    },
    {
      path: "app/admin/settings/media/page.tsx",
      content: `export { default, metadata } from ${from("settings-media-page")};\n`,
    },
    {
      path: "app/admin/settings/security/page.tsx",
      content: `export { default, metadata } from ${from("settings-security-page")};\n`,
    },
    {
      path: "app/admin/settings/licences/page.tsx",
      content: `export { default, metadata } from ${from("settings-licences-page")};\n`,
    },
    {
      path: "app/admin/settings/email/texts/page.tsx",
      content: `export { default, metadata } from ${from("settings-email-texts-page")};\n`,
    },
    {
      path: "app/admin/settings/email/page.tsx",
      content: `export { default, metadata } from ${from("settings-email-page")};\n`,
    },
    {
      path: "app/admin/settings/reading/page.tsx",
      content: `export { default, metadata } from ${from("settings-reading-page")};\n`,
    },
    {
      path: "app/admin/settings/content-types/page.tsx",
      content: `export { default, metadata } from ${from("settings-content-types-page")};\n`,
    },
    {
      path: "app/admin/content/page.tsx",
      content: `export { default, metadata } from ${from("content-hub-page")};\n`,
    },
    {
      path: "app/admin/content/[type]/page.tsx",
      content: `export { default, metadata } from ${from("content-type-list-page")};\n`,
    },
    {
      path: "app/admin/content/[type]/[id]/page.tsx",
      content: `export { default, metadata } from ${from("entry-edit-page")};\n`,
    },
    {
      path: "app/admin/comments/page.tsx",
      content: `export { default, metadata } from ${from("comments-page")};\n`,
    },
    {
      path: "app/admin/inbox/page.tsx",
      content: `export { default, metadata } from ${from("inbox-page")};\n`,
    },
    {
      path: "app/admin/settings/screens/page.tsx",
      content: `export { default, metadata } from ${from("settings-screens-page")};\n`,
    },
    {
      path: "app/admin/settings/languages/page.tsx",
      content: `export { default, metadata } from ${from("settings-languages-page")};\n`,
    },
    {
      path: "app/admin/settings/writing/page.tsx",
      content: `export { default, metadata } from ${from("settings-writing-page")};\n`,
    },
    {
      path: "app/admin/tools/publish/page.tsx",
      content: `export { default, metadata } from ${from("tools-publish-page")};\n`,
    },
    {
      path: "app/admin/tools/plugins/page.tsx",
      content: `export { default, metadata } from ${from("tools-plugins-page")};
`,
    },
    {
      path: "app/admin/tools/plugins/[plugin]/[page]/page.tsx",
      content: `export { default, metadata } from ${from("tools-plugin-page")};
`,
    },
    {
      path: "app/admin/layout.tsx",
      content: `export { default } from ${from("admin-layout")};\n`,
    },
    {
      path: "app/admin/settings/activity/page.tsx",
      content: `export { default, metadata } from ${from("settings-activity-page")};\n`,
    },
    {
      path: "app/api/admin/activity/route.ts",
      content: `export { GET } from ${from("api-activity")};\n`,
    },
    {
      path: "app/admin/settings/admin-look/page.tsx",
      content: `export { default, metadata } from ${from("settings-admin-look-page")};\n`,
    },
    {
      path: "app/admin/settings/branding/page.tsx",
      content: `export { default, metadata } from ${from("settings-branding-page")};\n`,
    },
    {
      path: "app/api/admin/settings/branding/route.ts",
      content: `export { PUT } from ${from("api-settings-branding")};\n`,
    },
    {
      path: "app/admin/tools/handoff/page.tsx",
      content: `export { default, metadata } from ${from("tools-handoff-page")};\n`,
    },
    {
      path: "app/api/admin/handoff/route.ts",
      content: `export { PUT } from ${from("api-handoff")};\n`,
    },
    {
      path: "app/admin/tools/backups/page.tsx",
      content: `export { default, metadata } from ${from("tools-backups-page")};\n`,
    },
    {
      path: "app/api/admin/backups/route.ts",
      content: `export { POST } from ${from("api-backups")};\n`,
    },
    {
      path: "app/api/admin/backups/[name]/route.ts",
      content: `export { GET } from ${from("api-backup-file")};\n`,
    },
    {
      path: "app/admin/tools/updates/page.tsx",
      content: `export { default, metadata } from ${from("tools-updates-page")};\n`,
    },
    {
      path: "app/api/admin/updates/route.ts",
      content: `export { POST } from ${from("api-updates")};\n`,
    },
    {
      path: "app/admin/tools/health/page.tsx",
      content: `export { default, metadata } from ${from("tools-health-page")};\n`,
    },
    {
      path: "app/api/admin/health/route.ts",
      content: `export { POST } from ${from("api-health")};\n`,
    },
    {
      path: "app/admin/tools/connector/page.tsx",
      content: `export { default, metadata } from ${from("tools-connector-page")};\n`,
    },
    {
      path: "app/admin/tools/agency/report/[id]/page.tsx",
      content: `export { default, metadata } from ${from("tools-agency-report-page")};\n`,
    },
    {
      path: "app/admin/tools/agency/page.tsx",
      content: `export { default, metadata } from ${from("tools-agency-page")};\n`,
    },
    {
      path: "app/api/admin/connector/route.ts",
      content: `export { POST } from ${from("api-connector-admin")};\n`,
    },
    {
      path: "app/api/admin/agency/route.ts",
      content: `export { POST } from ${from("api-agency")};\n`,
    },
    {
      path: "app/api/oks/v1/[action]/route.ts",
      content: `export { GET, POST } from ${from("api-connector")};\n`,
    },
    {
      path: "app/admin/restore/[token]/page.tsx",
      content: `export { default, metadata } from ${from("restore-page")};\n`,
    },
    {
      path: "app/api/admin/restore/route.ts",
      content: `export { POST } from ${from("api-restore")};\n`,
    },
    {
      path: "app/api/admin/client-notice/route.ts",
      content: `export { PUT } from ${from("api-client-notice")};\n`,
    },
    {
      path: "app/admin/tools/collect/page.tsx",
      content: `export { default, metadata } from ${from("tools-collect-page")};\n`,
    },
    {
      path: "app/api/admin/collect/route.ts",
      content: `export { POST } from ${from("api-collect-admin")};\n`,
    },
    {
      path: "app/collect/[token]/page.tsx",
      content: `export { default, metadata } from ${from("collect-page")};\n`,
    },
    {
      path: "app/api/collect/[token]/route.ts",
      content: `export { POST } from ${from("api-collect")};\n`,
    },
    {
      path: "app/api/admin/bundle/route.ts",
      content: `export { GET, POST } from ${from("api-bundle")};\n`,
    },
    {
      path: "app/admin/tools/statistics/page.tsx",
      content: `export { default, metadata } from ${from("tools-statistics-page")};\n`,
    },
    {
      path: "app/admin/insights/page.tsx",
      content: `export { default, metadata } from ${from("insights-page")};\n`,
    },
    {
      path: "app/admin/tools/privacy/page.tsx",
      content: `export { default, metadata } from ${from("tools-privacy-page")};\n`,
    },
    {
      path: "app/admin/tools/search/page.tsx",
      content: `export { default, metadata } from ${from("tools-search-page")};\n`,
    },
    {
      path: "app/admin/settings/privacy/page.tsx",
      content: `export { default, metadata } from ${from("settings-privacy-page")};\n`,
    },
    {
      path: "app/admin/settings/domains/page.tsx",
      content: `export { default, metadata } from ${from("settings-domains-page")};\n`,
    },
    {
      path: "app/admin/settings/advanced/page.tsx",
      content: `export { default, metadata } from ${from("settings-advanced-page")};\n`,
    },
    {
      path: "app/admin/settings/maintenance/page.tsx",
      content: `export { default, metadata } from ${from("settings-maintenance-page")};\n`,
    },
    {
      path: "app/admin/settings/redirects/page.tsx",
      content: `export { default, metadata } from ${from("settings-redirects-page")};\n`,
    },
    {
      path: "app/admin/settings/search-engines/page.tsx",
      content: `export { default, metadata } from ${from("settings-seo-page")};\n`,
    },
    {
      path: "app/admin/users/page.tsx",
      content: `export { default, metadata } from ${from("users-page")};\n`,
    },
    {
      path: "app/admin/invite/[token]/page.tsx",
      content: `export { default, metadata } from ${from("invite-page")};\n`,
    },
    {
      path: "app/admin/account/appearance/page.tsx",
      content: `export { default, metadata } from ${from("appearance-page")};\n`,
    },
    {
      path: "app/api/admin/appearance/route.ts",
      content: `export { DELETE, GET, PUT } from ${from("api-appearance")};\n`,
    },
    {
      path: "app/api/admin/attention/route.ts",
      content: `export { GET } from ${from("api-attention")};\n`,
    },
    {
      path: "app/api/admin/dashboard-layout/route.ts",
      content: `export { DELETE, GET, PUT } from ${from("api-dashboard-layout")};\n`,
    },
    {
      path: "app/api/admin/lock/route.ts",
      content: `export { POST } from ${from("api-lock-route")};\n`,
    },
    {
      path: "app/api/admin/unlock/route.ts",
      content: `export { POST } from ${from("api-unlock-route")};\n`,
    },
    {
      path: "app/api/admin/starter-content/route.ts",
      content: `export { POST } from ${from("api-starter-content")};\n`,
    },
    {
      path: "app/admin/account/profile/page.tsx",
      content: `export { default, metadata } from ${from("profile-page")};\n`,
    },
    {
      path: "app/api/admin/profile/route.ts",
      content: `export { GET, PUT } from ${from("api-profile")};\n`,
    },
    {
      path: "app/admin/account/page.tsx",
      content: `export { default, metadata } from ${from("account-page")};\n`,
    },
    {
      path: "app/admin/pages/page.tsx",
      content: `export { default, metadata } from ${from("pages-list-page")};\n`,
    },
    {
      path: "app/admin/posts/page.tsx",
      content: `export { default, metadata } from ${from("posts-list-page")};\n`,
    },
    {
      path: "app/admin/categories/page.tsx",
      content: `export { default, metadata } from ${from("categories-page")};\n`,
    },
    {
      path: "app/admin/menus/page.tsx",
      content: `export { default, metadata } from ${from("menus-page")};\n`,
    },
    {
      path: "app/admin/tags/page.tsx",
      content: `export { default, metadata } from ${from("tags-page")};\n`,
    },
    {
      path: "app/admin/pages/[id]/page.tsx",
      content: `export { default, metadata } from ${from("entry-edit-page")};\n`,
    },
    {
      path: "app/admin/posts/[id]/page.tsx",
      content: `export { default, metadata } from ${from("entry-edit-page")};\n`,
    },
    {
      path: "app/api/admin/entries/route.ts",
      content: `export { POST } from ${from("api-entries")};\n`,
    },
    {
      path: "app/api/admin/entries/[id]/route.ts",
      content: `export { PUT, PATCH, DELETE } from ${from("api-entry")};\n`,
    },
    {
      path: "app/api/admin/entries/[id]/revisions/route.ts",
      content: `export { GET, POST } from ${from("api-revisions")};\n`,
    },
    {
      path: "app/api/admin/entries/[id]/autosave/route.ts",
      content: `export { GET, PUT, DELETE } from ${from("api-autosave")};\n`,
    },
    {
      path: "app/api/admin/plugin-block/route.ts",
      content: `export { POST } from ${from("api-plugin-block")};\n`,
    },
    {
      path: "app/api/admin/entries/[id]/editing/route.ts",
      content: `export { POST, DELETE } from ${from("api-editing")};\n`,
    },
    {
      path: "app/feed.xml/route.ts",
      content: `export { siteRss as GET } from ${from("feeds")};\n`,
    },
    {
      path: "app/atom.xml/route.ts",
      content: `export { siteAtom as GET } from ${from("feeds")};\n`,
    },
    {
      path: "app/category/[slug]/feed.xml/route.ts",
      content: `export { categoryRss as GET } from ${from("feeds")};\n`,
    },
    {
      path: "app/category/[slug]/atom.xml/route.ts",
      content: `export { categoryAtom as GET } from ${from("feeds")};\n`,
    },
    {
      path: "app/api/admin/entries/[id]/seo/route.ts",
      content: `export { GET, PUT } from ${from("api-entry-seo")};\n`,
    },
    {
      path: "app/api/admin/entries/[id]/editor/route.ts",
      content: `export { GET, PUT } from ${from("api-entry-editor")};\n`,
    },
    {
      path: "app/api/admin/entries/[id]/layout/route.ts",
      content: `export { GET, PUT } from ${from("api-entry-layout")};\n`,
    },
    {
      path: "app/api/admin/entries/[id]/preview-link/route.ts",
      content: `export { POST } from ${from("api-entry-preview")};\n`,
    },
    {
      path: "app/api/admin/entries/[id]/terms/route.ts",
      content: `export { GET, PUT } from ${from("api-entry-terms")};\n`,
    },
    {
      path: "app/api/admin/media/route.ts",
      content: `export { GET, POST } from ${from("api-media")};\n`,
    },
    {
      path: "app/api/admin/media/[id]/route.ts",
      content: `export { GET, POST, PATCH, DELETE } from ${from("api-media-item")};\n`,
    },
    {
      path: "app/api/admin/settings/general/route.ts",
      content: `export { GET, PUT } from ${from("api-settings-general")};\n`,
    },
    {
      path: "app/api/admin/settings/media/route.ts",
      content: `export { GET, PUT } from ${from("api-settings-media")};\n`,
    },
    {
      path: "app/api/admin/settings/email-texts/route.ts",
      content: `export { DELETE, GET, POST, PUT } from ${from("api-settings-email-texts")};\n`,
    },
    {
      path: "app/api/admin/settings/email/route.ts",
      content: `export { DELETE, GET, PUT } from ${from("api-settings-email")};\n`,
    },
    {
      path: "app/api/admin/publish/route.ts",
      content: `export { DELETE, GET, POST } from ${from("api-publish")};\n`,
    },
    {
      path: "app/api/oks/plugins/[plugin]/[route]/route.ts",
      content: `export { GET, POST } from ${from("api-plugin-routes")};\n`,
    },
    {
      path: "app/api/admin/plugins/route.ts",
      content: `export { DELETE, GET, PATCH, POST } from ${from("api-plugins")};
`,
    },
    {
      path: "app/api/admin/plugin-files/[id]/route.ts",
      content: `export { GET } from ${from("api-plugin-files")};\n`,
    },
    {
      path: "app/privacy-request/page.tsx",
      content: `export { default, metadata } from ${from("privacy-request-page")};\n`,
    },
    {
      path: "app/privacy-request/confirm/[token]/page.tsx",
      content: `export { default, metadata } from ${from("privacy-confirm-page")};\n`,
    },
    {
      path: "app/api/privacy/request/route.ts",
      content: `export { POST } from ${from("api-privacy-request")};\n`,
    },
    {
      path: "app/api/privacy/consent/route.ts",
      content: `export { GET, POST } from ${from("api-consent")};\n`,
    },
    {
      path: "app/api/view/route.ts",
      content: `export { POST } from ${from("api-view")};\n`,
    },
    {
      path: "app/api/privacy/confirm/route.ts",
      content: `export { POST } from ${from("api-privacy-confirm")};\n`,
    },
    {
      path: "app/api/admin/privacy-requests/route.ts",
      content: `export { POST } from ${from("api-privacy-requests")};\n`,
    },
    {
      path: "app/api/admin/plugin-pages/route.ts",
      content: `export { GET, POST } from ${from("api-plugin-pages")};
`,
    },
    {
      path: "app/api/admin/content-types/route.ts",
      content: `export { DELETE, GET, PUT } from ${from("api-content-types")};\n`,
    },
    {
      path: "app/api/comments/route.ts",
      content: `export { POST } from ${from("api-comments")};\n`,
    },
    {
      path: "app/api/admin/comments/route.ts",
      content: `export { GET, PATCH, PUT } from ${from("api-admin-comments")};\n`,
    },
    {
      path: "app/api/admin/settings/screens/route.ts",
      content: `export { GET, PUT } from ${from("api-settings-screens")};\n`,
    },
    {
      path: "app/api/admin/settings/reading/route.ts",
      content: `export { GET, PUT } from ${from("api-settings-reading")};\n`,
    },
    {
      path: "app/api/admin/settings/language/route.ts",
      content: `export { GET, PUT } from ${from("api-settings-language")};\n`,
    },
    {
      path: "app/api/admin/settings/site-icon/route.ts",
      content: `export { PUT } from ${from("api-settings-site-icon")};\n`,
    },
    {
      path: "app/api/admin/settings/writing/route.ts",
      content: `export { GET, PUT } from ${from("api-settings-writing")};\n`,
    },
    {
      path: "app/api/admin/settings/privacy/route.ts",
      content: `export { PUT, POST } from ${from("api-settings-privacy")};\n`,
    },
    {
      path: "app/api/admin/settings/advanced/route.ts",
      content: `export { POST } from ${from("api-settings-advanced")};\n`,
    },
    {
      path: "app/api/admin/settings/maintenance/route.ts",
      content: `export { GET, PUT } from ${from("api-settings-maintenance")};\n`,
    },
    {
      path: "app/api/admin/users/route.ts",
      content: `export { GET, POST } from ${from("api-users")};\n`,
    },
    {
      path: "app/api/admin/users/[id]/route.ts",
      content: `export { PATCH, DELETE } from ${from("api-user")};\n`,
    },
    {
      path: "app/api/admin/invitations/[id]/route.ts",
      content: `export { DELETE } from ${from("api-invitation")};\n`,
    },
    {
      path: "app/admin/sign-up/page.tsx",
      content: `export { default, metadata } from ${from("sign-up-page")};\n`,
    },
    {
      path: "app/admin/settings/users/page.tsx",
      content: `export { default, metadata } from ${from("settings-users-sign-up-page")};\n`,
    },
    {
      path: "app/admin/settings/features/page.tsx",
      content: `export { default, metadata } from ${from("settings-features-page")};\n`,
    },
    {
      path: "app/api/sign-up/route.ts",
      content: `export { POST } from ${from("api-sign-up")};\n`,
    },
    {
      path: "app/api/admin/settings/sign-up/route.ts",
      content: `export { GET, PUT, POST } from ${from("api-settings-sign-up")};\n`,
    },
    {
      path: "app/api/admin/settings/features/route.ts",
      content: `export { PUT } from ${from("api-settings-features")};\n`,
    },
    {
      path: "app/api/invite/accept/route.ts",
      content: `export { POST } from ${from("api-invite-accept")};\n`,
    },
    {
      path: "app/api/admin/redirects/route.ts",
      content: `export { GET, POST } from ${from("api-redirects")};\n`,
    },
    {
      path: "app/api/admin/redirects/[id]/route.ts",
      content: `export { DELETE } from ${from("api-redirect")};\n`,
    },
    {
      path: "app/api/admin/settings/seo/route.ts",
      content: `export { GET, PUT } from ${from("api-settings-seo")};\n`,
    },
    {
      path: "app/admin/settings/look/page.tsx",
      content: `export { default, metadata } from ${from("settings-look-page")};\n`,
    },
    {
      path: "app/fonts/[file]/route.ts",
      content: `export { GET } from ${from("api-fonts")};\n`,
    },
    {
      path: "app/api/admin/import/pages/route.ts",
      content: `export { POST } from ${from("api-import-pages")};\n`,
    },
    {
      path: "app/site-style/[file]/route.ts",
      content: `export { GET } from ${from("api-site-style")};\n`,
    },
    {
      path: "app/page-style/[id]/[file]/route.ts",
      content: `export { GET } from ${from("api-page-style")};
`,
    },
    {
      path: "app/api/admin/fonts/route.ts",
      content: `export { GET, POST } from ${from("api-owner-fonts")};\n`,
    },
    {
      path: "app/api/admin/fonts/[key]/route.ts",
      content: `export { DELETE } from ${from("api-owner-font")};\n`,
    },
    {
      path: "app/api/admin/settings/theme/route.ts",
      content: `export { GET, PUT } from ${from("api-settings-theme")};\n`,
    },
    {
      path: "app/api/admin/settings/site-styles/route.ts",
      content: `export { GET, PUT } from ${from("api-site-styles")};\n`,
    },
    {
      path: "app/api/admin/settings/saved-styles/route.ts",
      content: `export { GET, PUT } from ${from("api-saved-styles")};\n`,
    },
    {
      path: "app/admin/settings/themes/page.tsx",
      content: `export { default, metadata } from ${from("settings-themes-page")};\n`,
    },
    {
      path: "app/admin/themes/page.tsx",
      content: `export { default, metadata } from ${from("themes-page")};\n`,
    },
    {
      path: "app/admin/themes/customise/page.tsx",
      content: `export { default, metadata } from ${from("themes-customise-page")};\n`,
    },
    {
      path: "app/admin/themes/[id]/preview/page.tsx",
      content: `export { default, metadata } from ${from("theme-preview-page")};\n`,
    },
    {
      path: "app/admin/themes/[id]/preview/frame/page.tsx",
      content: `export { default, metadata } from ${from("theme-preview-frame-page")};\n`,
    },
    {
      path: "app/admin/builder/frame/page.tsx",
      content: `export { default, metadata } from ${from("builder-frame-page")};\n`,
    },
    {
      path: "app/admin/site-parts/page.tsx",
      content: `export { default, metadata } from ${from("site-parts-page")};\n`,
    },
    {
      path: "app/admin/settings/site-editor/page.tsx",
      content: `export { default, metadata } from ${from("site-editor-page")};\n`,
    },
    {
      path: "app/admin/site-editor/preview/page.tsx",
      content: `export { default, metadata } from ${from("site-editor-preview")};\n`,
    },
    {
      path: "app/api/admin/themes/route.ts",
      content: `export { GET, POST } from ${from("api-themes")};\n`,
    },
    {
      path: "app/api/admin/themes/[id]/route.ts",
      content: `export { DELETE, GET, POST } from ${from("api-theme")};\n`,
    },
    {
      path: "app/api/admin/themes/[id]/layouts/route.ts",
      content: `export { GET, POST } from ${from("api-theme-layouts")};\n`,
    },
    {
      path: "app/api/admin/themes/[id]/layout/route.ts",
      content: `export { DELETE, GET, POST, PUT } from ${from("api-theme-layout")};\n`,
    },
    {
      path: "app/api/admin/themes/[id]/export/route.ts",
      content: `export { GET } from ${from("api-theme-export")};\n`,
    },
    {
      path: "app/api/admin/sections/route.ts",
      content: `export { GET, POST } from ${from("api-sections")};\n`,
    },
    {
      path: "app/api/admin/sections/[id]/route.ts",
      content: `export { DELETE, GET, PATCH, POST, PUT } from ${from("api-section")};\n`,
    },
    {
      path: "app/sitemap.xml/route.ts",
      content: `export { GET } from ${from("sitemap-xml")};\n`,
    },
    {
      path: "app/robots.txt/route.ts",
      content: `export { GET } from ${from("robots-txt")};\n`,
    },
    {
      path: "app/api/admin/settings/security/route.ts",
      content: `export { GET, PUT } from ${from("api-settings-security")};\n`,
    },
    {
      path: "app/api/csp-report/route.ts",
      content: `export { POST } from ${from("api-csp-report")};\n`,
    },
    // For a hosting service's monitor: 200 while the database answers, 503 when it does not (step 286).
    {
      path: "app/api/health/route.ts",
      content: `export { GET, HEAD } from ${from("api-monitor-health")};\n`,
    },
    {
      path: "app/api/admin/licences/route.ts",
      content: `export { GET, POST, DELETE } from ${from("api-licences")};\n`,
    },
    {
      path: "app/api/admin/menus/route.ts",
      content: `export { GET, POST } from ${from("api-menus")};\n`,
    },
    {
      path: "app/api/admin/inbox/replies/route.ts",
      content: `export { GET, PATCH } from ${from("api-inbox-replies")};\n`,
    },
    {
      path: "app/api/admin/menus/[place]/route.ts",
      content: `export { GET, PUT, PATCH, DELETE } from ${from("api-menu")};\n`,
    },
    {
      path: "app/api/admin/taxonomies/[key]/route.ts",
      content: `export { GET, POST } from ${from("api-taxonomy")};\n`,
    },
    {
      path: "app/api/admin/terms/[id]/route.ts",
      content: `export { PATCH, DELETE } from ${from("api-term")};\n`,
    },
    {
      path: "app/uploads/[...key]/route.ts",
      content: `export { GET } from ${from("api-uploads")};\n`,
    },
    { path: "app/api/setup/route.ts", content: `export { POST } from ${from("api-setup")};\n` },
    {
      path: "app/api/auth/[...all]/route.ts",
      content: `export { GET, POST } from ${from("api-auth")};\n`,
    },
    { path: "data/.gitkeep", content: "" },
    { path: "uploads/.gitkeep", content: "" },
  ];
}

/** A new secret key: 48 random bytes as text (96 characters; the site needs at least 32). */
export const newSecret = (): string => randomBytes(48).toString("hex");

/** Writes the project into `options.dir`. The folder may be new or empty; a folder with files in it is refused. */
export function generateProject(options: InstallOptions): { dir: string; files: string[] } {
  const dir = resolve(options.dir);
  if (existsSync(dir) && readdirSync(dir).length > 0)
    throw new FolderNotEmptyError(
      `The folder ${dir} is not empty. Choose another name or an empty folder.`,
    );
  const files = projectFiles(options, newSecret());
  for (const file of files) {
    const target = join(dir, file.path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.content);
  }
  return { dir, files: files.map((f) => f.path) };
}
