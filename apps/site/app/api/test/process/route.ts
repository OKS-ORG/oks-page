// Test builds only: which server process answered, and whether it runs the scheduler (step 266, several processes).
export async function GET(request: Request) {
  // Reading the request makes this route dynamic (it must not be frozen at build time).
  void new URL(request.url);
  if (!process.env["OKS_TEST"]) return new Response("Not found", { status: 404 });
  const g = globalThis as { __oksScheduler?: boolean };
  return Response.json({
    pid: process.pid,
    worker: process.env["OKS_WORKER"] ?? null,
    scheduler: g.__oksScheduler === true,
    arenas: process.env["MALLOC_ARENA_MAX"] ?? null,
    heapLimitMb: Math.round(
      (await import("node:v8")).getHeapStatistics().heap_size_limit / 1048576,
    ),
    // In MB: what the process holds, and how much of it is JavaScript (step 267, memory).
    memory: Object.fromEntries(
      Object.entries(process.memoryUsage()).map(([k, v]) => [k, Math.round(v / 1048576)]),
    ),
  });
}
