// GET /api/health (step 286): for a hosting service's monitor or a load balancer. It asks the database one trivial
// question and answers 200 {"status":"ok"} or 503 {"status":"down"}. Anyone may ask, so it says nothing else: no
// version, no error text, no database name. It is never stored, so a monitor always sees the site as it is now.
// (The admin's Site health screen is a different thing: api-health.ts, for people who manage the settings.)
import { connection } from "next/server";
import { getRunner } from "./db";

/** A database that has not answered in this time counts as down: a monitor should not wait on a stuck one. */
export const HEALTH_TIMEOUT_MS = 3_000;

/** The answer, from a check that resolves when the database answered. */
export async function healthAnswer(
  check: () => Promise<unknown>,
  timeoutMs = HEALTH_TIMEOUT_MS,
): Promise<Response> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const up = await Promise.race([
    Promise.resolve()
      .then(check)
      .then(
        () => true,
        () => false,
      ),
    new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    }),
  ]);
  clearTimeout(timer);
  return Response.json(
    { status: up ? "ok" : "down" },
    { status: up ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}

export async function GET(): Promise<Response> {
  await connection();
  return healthAnswer(() => getRunner().all("select 1 as ok"));
}

/** Some monitors ask with HEAD: the same answer without the body. */
export async function HEAD(): Promise<Response> {
  const answer = await GET();
  return new Response(null, { status: answer.status, headers: answer.headers });
}
