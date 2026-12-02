// A clean stop. Hosts stop a server with a signal (SIGTERM; Ctrl+C sends SIGINT). Next.js then stops taking requests,
// finishes the ones in progress and exits. Work that runs apart from a request (the daily backup, the email queue, image
// sizes, the scheduled round) would be cut off in the middle, so it is tracked here, and the server's "closed" answer, which
// Next.js waits for before it exits, waits for that work too: at most OKS_STOP_SECONDS (default 25; hosts usually allow
// 30). Nothing new starts once the stop has begun. Work cut off anyway is safe: a backup is written to a ".part" file
// that is renamed only when it is whole, and image sizes and emails are queued in the database and resumed at the next start.
import http from "node:http";
import https from "node:https";

type State = { stopping: boolean; work: Set<Promise<unknown>>; watching: boolean };
const KEY = Symbol.for("oks.stopping");

function state(): State {
  const g = globalThis as Record<symbol, State | undefined>;
  return (g[KEY] ??= { stopping: false, work: new Set(), watching: false });
}

/** True once the server has been told to stop: background work starts nothing new. */
export function isStopping(): boolean {
  return state().stopping;
}

/** Background work the stop waits for. Returns the same promise. */
export function track<T>(work: Promise<T>): Promise<T> {
  const { work: all } = state();
  all.add(work);
  const done = () => void all.delete(work);
  work.then(done, done);
  return work;
}

/** How many tracked pieces of work are running (for tests and the log). */
export function runningWork(): number {
  return state().work.size;
}

/** The longest the stop waits, in milliseconds (OKS_STOP_SECONDS; 0 means do not wait). */
export function stopLimitMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env["OKS_STOP_SECONDS"];
  const seconds = raw === undefined || raw === "" ? 25 : Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 25_000;
}

/** Waits until the tracked work is done, or the limit is reached. True when everything finished. */
export async function settle(limitMs: number): Promise<boolean> {
  const { work } = state();
  const end = Date.now() + limitMs;
  while (work.size > 0) {
    const left = end - Date.now();
    if (left <= 0) return false;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.allSettled([...work]),
      new Promise((resolve) => (timer = setTimeout(resolve, left))),
    ]);
    clearTimeout(timer);
  }
  return true;
}

/** What the stop signal does here: no new background work, and the log says what is being waited for. */
export function beginStop(): void {
  const s = state();
  if (s.stopping) return;
  s.stopping = true;
  if (s.work.size > 0)
    console.log(
      `[oks] Stopping: waiting for ${s.work.size} background job(s) to finish (at most ${stopLimitMs() / 1000} s).`,
    );
}

/** Tests only: back to "running", with no work tracked. */
export function resetStopForTests(): void {
  const s = state();
  s.stopping = false;
  s.work.clear();
}

/** Starts watching for the stop signal. Once per process. */
export function watchStop(): void {
  const s = state();
  if (s.watching) return;
  s.watching = true;
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, beginStop);
  // Next.js calls server.close() when the signal comes and exits once its callback runs. The callback waits for the
  // work, but only when a stop is under way (a test closing a server of its own does not wait).
  type Close = (this: unknown, callback?: (err?: Error) => void) => unknown;
  for (const proto of [http.Server.prototype, https.Server.prototype] as { close: Close }[]) {
    const close = proto.close;
    proto.close = function (this: unknown, callback?: (err?: Error) => void) {
      if (!callback) return close.call(this);
      return close.call(this, (err?: Error) => {
        if (!s.stopping || s.work.size === 0) return callback(err);
        void settle(stopLimitMs()).then((finished) => {
          if (!finished)
            console.error(
              `[oks] Stopping: ${s.work.size} background job(s) did not finish in time; they continue at the next start.`,
            );
          callback(err);
        });
      });
    };
  }
}
