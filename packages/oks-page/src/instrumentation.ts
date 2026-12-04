// Runs once when the server starts (Next.js "instrumentation"). A project re-exports it from its own instrumentation.ts.
// It makes the tables of a new database. Set OKS_AUTO_MIGRATE=0 to run migrations yourself.

/** Each failing request, as one line of JSON for the host's logs (error-log.ts, step 286). */
export { onRequestError } from "./error-log";

/**
 * Whether this process brings the database up to date and runs the scheduler and the background jobs: the only one, or the
 * first of several (OKS_WORKER, set by bin/start.mjs).
 */
export function doesSiteWork(env: NodeJS.ProcessEnv = process.env): boolean {
  const n = env["OKS_WORKER"];
  return n === undefined || n === "" || n === "1";
}

/** The database is up to date: the launcher (bin/start.mjs) starts the other server processes, which never migrate. */
function tellLauncher(): void {
  if (process.env["OKS_WORKER"] === "1") process.send?.({ oks: "site-ready" });
}

export async function register(): Promise<void> {
  if (process.env["NEXT_RUNTIME"] !== "nodejs") return;
  // `next build` starts the server code too, with no database; only a running server migrates.
  if (process.env["NEXT_PHASE"] === "phase-production-build") return;
  // The visitor's real address and the size limit on requests, before any request is answered (peer-stamp.ts).
  const { stampPeers } = await import("./peer-stamp");
  await stampPeers();
  // A clean stop: background work is finished (or left safe) before the server exits (stopping.ts).
  const { watchStop } = await import("./stopping");
  watchStop();
  // The site's own address, as saved at setup, so links never come from a header a visitor wrote (site-address.ts).
  try {
    const { loadSiteAddress } = await import("./site-address");
    await loadSiteAddress();
  } catch {
    // A database that is not there yet: the address is read again later.
  }
  // With several server processes (bin/start.mjs), the first one does the site's own work; the others only answer visitors.
  if (!doesSiteWork()) return;
  if (process.env["OKS_AUTO_MIGRATE"] === "0") return tellLauncher();
  const { migrateDatabase } = await import("./db");
  const applied = await migrateDatabase();
  if (applied.length > 0) console.log(`[oks] Applied ${applied.length} database migration(s).`);
  tellLauncher();
  // Image sizes that were being made when the last server stopped are queued again, and waiting ones are run.
  try {
    const [{ recoverStaleJobs }, { getRunner }, { kickMediaJobs }] = await Promise.all([
      import("@oks-page/core"),
      import("./db"),
      import("./uploads"),
    ]);
    await recoverStaleJobs(getRunner());
    kickMediaJobs();
  } catch (error) {
    console.error("[oks] Could not start the background jobs:", error);
  }
  // Scheduled pages go live on time, and the old trash is emptied.
  try {
    const { startScheduler } = await import("./scheduler");
    startScheduler();
  } catch (error) {
    console.error("[oks] Could not start the scheduler:", error);
  }
}
