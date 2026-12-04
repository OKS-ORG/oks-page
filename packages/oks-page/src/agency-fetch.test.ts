// The agency dashboard's calls to its client sites go only where they should (audit, smaller gaps; step 285).
import { callSite } from "@oks-page/core";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { agencyFetch } from "./agency-fetch";

describe("the agency's calls to client sites (AG-60)", () => {
  let server: Server;
  let port = 0;
  const seen: { method: string; url: string; signed: boolean; body: string }[] = [];

  beforeAll(async () => {
    server = createServer((req: IncomingMessage, res) => {
      let body = "";
      req.on("data", (c: Buffer) => (body += c.toString()));
      req.on("end", () => {
        seen.push({
          method: req.method ?? "",
          url: req.url ?? "",
          signed: Object.keys(req.headers).some((h) => h.startsWith("x-oks-")),
          body,
        });
        if (req.url?.startsWith("/moved")) {
          res.writeHead(302, { location: "http://127.0.0.1:1/elsewhere" }).end();
          return;
        }
        res
          .writeHead(200, { "content-type": "application/json" })
          .end('{"ok":true,"name":"Client"}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as { port: number }).port;
  });

  afterAll(() => {
    server.close();
  });

  const site = (url: string) => ({ url, keyId: "k1", secret: "s".repeat(43) });
  const ctx = (fetch: typeof globalThis.fetch) => ({ fetch, now: Date.now, timeoutMs: 3_000 });

  test("a name that leads inside a private network, this machine or the cloud's metadata service is refused, and nothing is sent", async () => {
    const before = seen.length;
    for (const address of ["10.0.0.5", "192.168.1.20", "127.0.0.1", "169.254.169.254", "fd00::1"]) {
      const fetch = agencyFetch({
        allowPrivate: false,
        resolve: async () => [{ address, family: address.includes(":") ? 6 : 4 }],
      });
      const result = await callSite(
        site(`https://client.example:${port}`),
        "/api/oks/v1/status",
        ctx(fetch),
      );
      expect(result, address).toEqual({
        ok: false,
        code: "refused",
        message: "The site's address points inside a private network, which is not allowed.",
      });
    }
    expect(seen.length).toBe(before);
  });

  test("a site on this machine is reached only where that is allowed (tests and development); GET and a signed POST with its body arrive", async () => {
    const fetch = agencyFetch({ allowPrivate: true });
    const status = await callSite<{ name: string }>(
      site(`http://127.0.0.1:${port}`),
      "/api/oks/v1/status",
      ctx(fetch),
    );
    expect(status).toEqual({ ok: true, data: { ok: true, name: "Client" } });
    const posted = await callSite(
      site(`http://127.0.0.1:${port}`),
      "/api/oks/v1/update",
      ctx(fetch),
      {
        method: "POST",
        body: { action: "backup" },
      },
    );
    expect(posted.ok).toBe(true);
    expect(seen.at(-2)).toMatchObject({ method: "GET", url: "/api/oks/v1/status", signed: true });
    expect(seen.at(-1)).toMatchObject({
      method: "POST",
      url: "/api/oks/v1/update",
      signed: true,
      body: '{"action":"backup"}',
    });
  });

  test("a redirect is not followed: the dashboard says the site sent it elsewhere", async () => {
    const fetch = agencyFetch({ allowPrivate: true });
    const before = seen.length;
    const result = await callSite(
      site(`http://127.0.0.1:${port}/moved`),
      "/api/oks/v1/status",
      ctx(fetch),
    );
    expect(result).toMatchObject({ ok: false, code: "refused" });
    expect((result as { message: string }).message).toContain("another address");
    expect(seen.length).toBe(before + 1);
  });
});
