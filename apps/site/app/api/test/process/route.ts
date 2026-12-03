// Test builds only: which server process answered, and whether it runs the scheduler (step 266, several processes).
export function GET(request: Request) {
  // Reading the request makes this route dynamic (it must not be frozen at build time).
  void new URL(request.url);
  if (!process.env["OKS_TEST"]) return new Response("Not found", { status: 404 });
  const g = globalThis as { __oksScheduler?: boolean };
  return Response.json({
    pid: process.pid,
    worker: process.env["OKS_WORKER"] ?? null,
    scheduler: g.__oksScheduler === true,
  });
}
