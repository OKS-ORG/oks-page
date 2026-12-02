// SEC-10 to SEC-15: the attacks of the December audit, on a running site. A visitor cannot lock others out of signing in,
// cannot pass a limit by making up its address, cannot make the site use another host, cannot make an account, and cannot
// send a huge request. Run from site.test.ts, so that it shares that file's build.
import { openSqlite, type TestDb } from "@oks-page/db/testing";
import { mkdtempSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { buildSite, startSite } from "./helpers";

/** One request from a chosen local address (127.0.0.x), so a test can be two different visitors. */
function send(
  url: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    from?: string;
    /** Say this length and send nothing: the server must refuse from the header alone. */
    claimedLength?: number;
  },
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const headers = { ...options.headers };
    if (options.claimedLength !== undefined)
      headers["content-length"] = String(options.claimedLength);
    // Node sends a body without a length in chunks; a browser always says the length.
    if (options.body !== undefined && !headers["transfer-encoding"])
      headers["content-length"] = String(Buffer.byteLength(options.body));
    const req = httpRequest(
      {
        host: target.hostname,
        port: target.port,
        path: target.pathname + target.search,
        method: options.method ?? "GET",
        headers,
        localAddress: options.from ?? "127.0.0.1",
      },
      (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    // A server that refuses early closes the connection; once its answer is in, that is not an error.
    let answered = false;
    req.on("response", () => (answered = true));
    req.on("error", (e) => {
      if (!answered) reject(e);
    });
    if (options.body !== undefined) req.write(options.body);
    req.end();
  });
}

describe("security of a running site", () => {
  let db: TestDb;
  let site: Awaited<ReturnType<typeof startSite>>;
  const owner = { email: "owner@example.com", password: "owner-password-123" };
  const json = (body: unknown, origin: string, extra: Record<string, string> = {}) => ({
    method: "POST",
    headers: { "content-type": "application/json", origin, ...extra },
    body: JSON.stringify(body),
  });

  beforeAll(async () => {
    buildSite();
    db = await openSqlite(join(mkdtempSync(join(tmpdir(), "oks-sec-")), "site.sqlite"));
    // A server straight on the internet (no proxy trusted), with no address set where it runs, and sign-up as in production.
    site = await startSite("sqlite", db, {
      OKS_SECRET: "s".repeat(40),
      OKS_SITE_URL: "",
      OKS_TRUSTED_PROXIES: "none",
      OKS_TEST_SIGN_UP: "off",
    });
    const made = await send(
      `${site.base}/api/setup`,
      json({ siteName: "Safe Site", admin: { name: "Owner", ...owner } }, site.base),
    );
    expect(made.status).toBe(200);
  }, 240_000);
  afterAll(async () => {
    site?.server.kill();
    await db?.close();
  });

  test("SEC-10 a request with a made-up host cannot become the site's address", async () => {
    // The first request after setup comes with someone else's host.
    await send(`${site.base}/api/auth/get-session`, {
      headers: { host: "evil.example", origin: "http://evil.example" },
    });
    const real = await send(`${site.base}/api/auth/sign-in/email`, json(owner, site.base));
    expect(real.status).toBe(200);
    const forged = await send(
      `${site.base}/api/auth/sign-in/email`,
      json(owner, "http://evil.example", { host: "evil.example" }),
    );
    expect(forged.status).toBe(403);
  });

  test("SEC-11 wrong tries from one visitor do not lock out another (made-up forwarding headers are ignored)", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 8; i++) {
      const r = await send(
        `${site.base}/api/auth/sign-in/email`,
        json({ email: `nobody${i}@example.com`, password: "wrong-password-1" }, site.base, {
          "x-forwarded-for": `198.51.100.${i}`,
        }),
      );
      codes.push(r.status);
    }
    expect(codes.slice(-1)[0]).toBe(429);
    const other = await send(`${site.base}/api/auth/sign-in/email`, {
      ...json(owner, site.base),
      from: "127.0.0.2",
    });
    expect(other.status).toBe(200);
  });

  test("SEC-12 a visitor limit cannot be passed by changing X-Forwarded-For", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 8; i++) {
      const r = await send(
        `${site.base}/api/comments`,
        json({ back: "/", website: "" }, site.base, { "x-forwarded-for": `203.0.113.${i}` }),
      );
      codes.push(r.status);
    }
    expect(codes).toContain(429);
  });

  test("SEC-13 nobody can make an account through the sign-in routes", async () => {
    const r = await send(
      `${site.base}/api/auth/sign-up/email`,
      json(
        { name: "Stranger", email: "stranger@example.com", password: "stranger-pass-1" },
        site.base,
      ),
    );
    expect(r.status).toBe(403);
    expect(await db.run("select id from users where email = ?", ["stranger@example.com"])).toEqual(
      [],
    );
  });

  test("SEC-14 a huge or length-less request is refused before it is read", async () => {
    const big = await send(`${site.base}/api/invite/accept`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: site.base },
      claimedLength: 3 * 1024 * 1024,
    });
    expect(big.status).toBe(413);
    const chunked = await send(`${site.base}/api/comments`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: site.base,
        "transfer-encoding": "chunked",
      },
      body: "{}",
    });
    expect(chunked.status).toBe(411);
  });

  test("SEC-15 the address saved at setup is the one the site uses in links", async () => {
    const rows = await db.run(`select "value" from "settings" where "key" = 'site_address'`);
    expect(JSON.parse(String(rows[0]!["value"]))).toEqual({ url: site.base });
    const robots = await send(`${site.base}/robots.txt`, { headers: { host: "evil.example" } });
    expect(robots.body).not.toContain("evil.example");
  });

  test("ST-10 a running site stops at once when the host sends the stop signal and nothing is running", async () => {
    // Last in this block: the site is stopped here.
    const exited = new Promise<number>((resolve) =>
      site.server.once("exit", () => resolve(Date.now())),
    );
    const sent = Date.now();
    site.server.kill("SIGTERM");
    expect((await exited) - sent).toBeLessThan(5000);
  });
});
