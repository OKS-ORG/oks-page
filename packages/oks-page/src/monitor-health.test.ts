// The health address for hosting monitors, and the error log lines (step 286).
import { describe, expect, test } from "vitest";
import { healthAnswer } from "./api-monitor-health";
import { errorLine } from "./error-log";

describe("the health address (LOG-01)", () => {
  test("a database that answers: 200 ok, never stored", async () => {
    const answer = await healthAnswer(async () => [{ ok: 1 }]);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ status: "ok" });
    expect(answer.headers.get("cache-control")).toBe("no-store");
  });

  test("a database that fails, or does not answer in time: 503 down, and no word of why", async () => {
    const failed = await healthAnswer(async () => {
      throw new Error("SQLITE_CANTOPEN: /data/site.sqlite");
    });
    expect(failed.status).toBe(503);
    expect(await failed.text()).toBe('{"status":"down"}');
    const started = Date.now();
    const stuck = await healthAnswer(() => new Promise(() => {}), 50);
    expect(stuck.status).toBe(503);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

describe("a failing request as one line of JSON (LOG-02)", () => {
  test("the line has the time, the address without its query, the route, the kind and the visitor's error code", () => {
    const error = Object.assign(new Error("made on purpose"), { digest: "123456" });
    const line = errorLine(
      error,
      { path: "/admin/reset-password?token=secret", method: "GET" },
      { routePath: "/admin/reset-password", routeType: "render" },
      new Date("2026-12-04T10:00:00Z"),
    );
    expect(line).toMatchObject({
      level: "error",
      time: "2026-12-04T10:00:00.000Z",
      msg: "made on purpose",
      method: "GET",
      path: "/admin/reset-password",
      route: "/admin/reset-password",
      kind: "render",
      digest: "123456",
    });
    expect(JSON.stringify(line)).not.toContain("secret");
    expect(line.stack).toContain("made on purpose");
  });

  test("something thrown that is not an Error is still one line", () => {
    const line = errorLine(
      "plain text",
      { path: "/", method: "POST" },
      { routePath: "/", routeType: "action" },
    );
    expect(line.msg).toBe("plain text");
    expect(line).not.toHaveProperty("digest");
  });
});
