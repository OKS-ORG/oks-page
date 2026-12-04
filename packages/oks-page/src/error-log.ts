// A failing request, as one line of JSON on the error output (step 286). Hosting services read such lines into their
// log search and alerts; a plain console message spreads over many lines and cannot be filtered. The line carries the
// code the visitor's error page has (Next.js's "digest"), so the owner can find the fault a visitor reports. The
// query part of the address is left out: it can hold a sign-in or reset token.
import type { Instrumentation } from "next";

export interface ErrorLine {
  level: "error";
  time: string;
  msg: string;
  method: string;
  path: string;
  route: string;
  kind: string;
  digest?: string;
  stack?: string;
}

/** The line for one failing request. */
export function errorLine(
  error: unknown,
  request: { path: string; method: string },
  context: { routePath: string; routeType: string },
  now: Date = new Date(),
): ErrorLine {
  const e = (typeof error === "object" && error !== null ? error : {}) as {
    message?: unknown;
    digest?: unknown;
    stack?: unknown;
  };
  return {
    level: "error",
    time: now.toISOString(),
    msg: typeof e.message === "string" ? e.message : String(error),
    method: request.method,
    path: request.path.split("?")[0] ?? "",
    route: context.routePath,
    kind: context.routeType,
    ...(typeof e.digest === "string" ? { digest: e.digest } : {}),
    ...(typeof e.stack === "string" ? { stack: e.stack } : {}),
  };
}

/** Next.js calls this for every request that fails on the server (instrumentation's `onRequestError`). */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const line = JSON.stringify(errorLine(error, request, context));
  // The error output where there is one (Node.js); the console elsewhere.
  if (typeof process !== "undefined" && process.stderr?.write) process.stderr.write(`${line}\n`);
  else console.error(line);
};
