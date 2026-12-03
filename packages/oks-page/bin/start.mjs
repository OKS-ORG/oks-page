#!/usr/bin/env node
// Starts the site on every processor core (audit gap P1, step 266): one Next.js server process per core, all answering on
// the same port. `npm start` runs it in a new site ("start": "oks-page-start"); `next start` still works, on one core.
//
// - How many: OKS_WORKERS (a number, or "auto", the default): the cores, but no more than the memory allows (each process
//   needs 450 to 770 MB; 768 MB is set aside for each, and 512 MB for the system), and at least one.
// - Memory: each process gives back what it used for photos, and its JavaScript memory is limited (memorySettings).
// - The first process starts alone and does the work done once for the site: it brings the database up to date, then runs
//   the scheduler and the background jobs. The others start when it answers, and only answer visitors (OKS_WORKER=2, 3...).
// - A process that stops by itself is started again, after a second, in its place (the first one's work included). One
//   that keeps stopping within 10 seconds of its start, five times in a row, stops the site, with what it said.
// - A stop (SIGTERM, or Ctrl+C) is passed to every process; each finishes its requests and background work (stopping.ts).
//
// Plain JavaScript: it runs before anything is built.
import cluster from "node:cluster";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism, totalmem } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers";
import { fileURLToPath } from "node:url";

const MB = 1024 * 1024;
// Step 267: measured up to 770 MB for one process under heavy load (photos, then 200 visitors at once).
const PER_PROCESS = 768 * MB;
const FOR_THE_SYSTEM = 512 * MB;

/** How many server processes to start. */
export function workerCount(
  env = process.env,
  cores = availableParallelism(),
  memory = totalmem(),
) {
  const asked = (env.OKS_WORKERS ?? "").trim();
  if (asked !== "" && asked !== "auto") {
    const n = Number(asked);
    if (Number.isInteger(n) && n >= 1) return n;
  }
  const byMemory = Math.floor((memory - FOR_THE_SYSTEM) / PER_PROCESS);
  return Math.max(1, Math.min(cores, byMemory));
}

/**
 * The memory settings of each server process (audit gap P2, step 267). Measured with 3,000 posts, 400 large photos and
 * 200 visitors at once: one process grew to 1.4 to 1.8 GB and stayed there, of which JavaScript held only 150 to 250 MB.
 * - MALLOC_ARENA_MAX=2: Linux's memory allocator otherwise keeps a pool of memory per thread and seldom gives it back,
 *   so the memory used once to resize photos stayed taken (1.3 GB after the photos; 400 MB with this setting).
 * - A limit on JavaScript's memory (OKS_HEAP_MB, 384 by default): otherwise Node lets it grow to a share of the
 *   machine's memory before cleaning up (up to 650 MB measured), which a small server does not have.
 * A setting the owner made (MALLOC_ARENA_MAX, or --max-old-space-size in NODE_OPTIONS) is kept.
 */
export function memorySettings(env = process.env) {
  const asked = Number((env.OKS_HEAP_MB ?? "").trim() || 384);
  const heapMb = Number.isInteger(asked) && asked >= 64 ? asked : 384;
  const own = /--max-old-space-size/.test(env.NODE_OPTIONS ?? "");
  return {
    env: env.MALLOC_ARENA_MAX ? {} : { MALLOC_ARENA_MAX: "2" },
    execArgv: own ? [] : [`--max-old-space-size=${heapMb}`],
  };
}

/** The port and host, from `-p`/`--port` and `-H`/`--hostname`, else PORT and HOSTNAME, else 3000 and every address. */
export function listenOptions(args, env = process.env) {
  const value = (...names) => {
    for (const name of names) {
      const i = args.indexOf(name);
      if (i >= 0 && args[i + 1]) return args[i + 1];
      const joined = args.find((a) => a.startsWith(`${name}=`));
      if (joined) return joined.slice(name.length + 1);
    }
    return undefined;
  };
  const port = Number(value("-p", "--port") ?? env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error(`"${port}" is not a port number.`);
  const host = value("-H", "--hostname") ?? env.HOSTNAME;
  return { port, ...(host ? { host } : {}) };
}

/**
 * Runs the launcher until the site stops. Resolves with the exit code. `fork` and `say` are for tests.
 */
export function startSite({
  args = process.argv.slice(2),
  env = process.env,
  folder = process.cwd(),
  say = (text) => console.log(text),
  restartDelayMs = 1000,
} = {}) {
  const { port, host } = listenOptions(args, env);
  const count = workerCount(env);
  const next = createRequire(path.join(path.resolve(folder), "package.json")).resolve(
    "next/dist/bin/next",
  );
  const memory = memorySettings(env);
  cluster.setupPrimary({
    exec: next,
    execArgv: [...process.execArgv, ...memory.execArgv],
    args: ["start", "-p", String(port), ...(host ? ["-H", host] : [])],
    cwd: folder,
  });

  /** worker id -> its number (1 = the one that does the site's own work) */
  const numbers = new Map();
  const quickStops = new Map();
  let stopping = false;
  let others = false;
  let done;
  const finished = new Promise((resolve) => (done = resolve));

  const fork = (n) => {
    const worker = cluster.fork({
      ...env,
      ...memory.env,
      OKS_WORKER: String(n),
      OKS_WORKERS_TOTAL: String(count),
    });
    numbers.set(worker.id, { n, startedAt: Date.now() });
    return worker;
  };

  const startOthers = () => {
    if (others || stopping) return;
    others = true;
    for (let n = 2; n <= count; n++) fork(n);
    say(
      `[oks] The site answers on port ${port} with ${count} server process${count === 1 ? "" : "es"}` +
        ` (OKS_WORKERS sets how many).`,
    );
  };
  // The others start once the first has brought the database up to date (instrumentation.ts says so). Should it never say
  // so (an older site's instrumentation file), they start a minute after it answers.
  cluster.on("message", (worker, message) => {
    if (numbers.get(worker.id)?.n === 1 && message?.oks === "site-ready") startOthers();
  });
  cluster.on("listening", (worker) => {
    if (numbers.get(worker.id)?.n === 1 && !others && count > 1)
      setTimeout(startOthers, 60_000).unref();
    else if (count === 1) startOthers();
  });

  cluster.on("exit", (worker, code, signal) => {
    const { n, startedAt } = numbers.get(worker.id) ?? { n: 0, startedAt: 0 };
    numbers.delete(worker.id);
    if (stopping) {
      if (numbers.size === 0) done(0);
      return;
    }
    const quick = Date.now() - startedAt < 10_000;
    const times = quick ? (quickStops.get(n) ?? 0) + 1 : 0;
    quickStops.set(n, times);
    if (times >= 5) {
      say(
        `[oks] Server process ${n} stopped five times in a row just after starting (last: ${signal ?? `code ${code}`}). The site is stopped; the messages above say why.`,
      );
      stop(1);
      return;
    }
    say(`[oks] Server process ${n} stopped (${signal ?? `code ${code}`}); starting it again.`);
    setTimeout(() => {
      if (!stopping) fork(n);
    }, restartDelayMs).unref();
  });

  let exitCode = 0;
  const stop = (code = 0) => {
    if (stopping) return;
    stopping = true;
    exitCode = code;
    if (numbers.size === 0) return done(code);
    for (const worker of Object.values(cluster.workers ?? {})) worker?.process.kill("SIGTERM");
    // Each process allows its own background work OKS_STOP_SECONDS (25); after a minute the rest are ended.
    setTimeout(() => {
      for (const worker of Object.values(cluster.workers ?? {})) worker?.process.kill("SIGKILL");
    }, 60_000).unref();
  };
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => stop(0));

  fork(1);
  return finished.then((code) => code || exitCode);
}

/** Whether this file is the program being run (directly, or through a link such as node_modules/.bin/oks-page-start). */
function runDirectly() {
  const started = process.argv[1];
  if (!started) return false;
  if (started.endsWith("oks-page-start")) return true;
  try {
    return realpathSync(started) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (runDirectly()) {
  startSite().then(
    (code) => process.exit(code),
    (error) => {
      console.error(
        `[oks] The site could not start: ${error instanceof Error ? error.message : error}`,
      );
      process.exit(1);
    },
  );
}
