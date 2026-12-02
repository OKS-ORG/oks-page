// ST-01 to ST-06: a clean stop (stopping.ts). Background work is waited for, up to a limit, and nothing new starts.
import { mkdtempSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  beginStop,
  isStopping,
  resetStopForTests,
  runningWork,
  settle,
  stopLimitMs,
  track,
  watchStop,
} from "./stopping";

const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const listening = () =>
  new Promise<Server>((resolve) => {
    const s = createServer(() => undefined).listen(0, "127.0.0.1", () => resolve(s));
  });
const closed = (s: Server) => new Promise<number>((resolve) => s.close(() => resolve(Date.now())));

afterEach(() => {
  resetStopForTests();
  vi.unstubAllEnvs();
});

describe("a clean stop", () => {
  test("ST-01 tracked work is counted while it runs and forgotten when it ends, also when it fails", async () => {
    const ok = track(later(30));
    const bad = track(later(30).then(() => Promise.reject(new Error("no"))));
    expect(runningWork()).toBe(2);
    await ok;
    await expect(bad).rejects.toThrow("no");
    await later(0);
    expect(runningWork()).toBe(0);
  });

  test("ST-02 settle waits for the work, but never past the limit", async () => {
    void track(later(40));
    expect(await settle(2000)).toBe(true);
    void track(later(5000));
    const start = Date.now();
    expect(await settle(100)).toBe(false);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  test("ST-03 the limit comes from OKS_STOP_SECONDS (default 25 s; 0 allowed; nonsense gives the default)", () => {
    expect(stopLimitMs({})).toBe(25_000);
    expect(stopLimitMs({ OKS_STOP_SECONDS: "0" })).toBe(0);
    expect(stopLimitMs({ OKS_STOP_SECONDS: "60" })).toBe(60_000);
    expect(stopLimitMs({ OKS_STOP_SECONDS: "soon" })).toBe(25_000);
    expect(stopLimitMs({ OKS_STOP_SECONDS: "-3" })).toBe(25_000);
  });

  test("ST-04 when stopping, the server's close waits for the background work (so Next.js exits after it)", async () => {
    watchStop();
    const server = await listening();
    let finished = 0;
    void track(later(300).then(() => (finished = Date.now())));
    beginStop();
    expect(isStopping()).toBe(true);
    const at = await closed(server);
    expect(finished).toBeGreaterThan(0);
    expect(at).toBeGreaterThanOrEqual(finished);
  });

  test("ST-05 without a stop, closing a server does not wait for background work; with a stop, it waits at most the limit", async () => {
    watchStop();
    const first = await listening();
    void track(later(5000));
    const start = Date.now();
    await closed(first);
    expect(Date.now() - start).toBeLessThan(1000);
    vi.stubEnv("OKS_STOP_SECONDS", "0.2");
    const second = await listening();
    beginStop();
    const t = Date.now();
    await closed(second);
    expect(Date.now() - t).toBeGreaterThanOrEqual(150);
    expect(Date.now() - t).toBeLessThan(2000);
  });

  test("ST-06 a half-written backup older than six hours is removed at start; a recent one and finished ones are kept", async () => {
    const dir = mkdtempSync(join(tmpdir(), "oks-stop-"));
    vi.stubEnv("OKS_BACKUP_DIR", dir);
    for (const name of ["old.tgz.part", "new.tgz.part", "daily.tgz"])
      writeFileSync(join(dir, name), "x");
    const sevenHoursAgo = (Date.now() - 7 * 60 * 60 * 1000) / 1000;
    utimesSync(join(dir, "old.tgz.part"), sevenHoursAgo, sevenHoursAgo);
    utimesSync(join(dir, "daily.tgz"), sevenHoursAgo, sevenHoursAgo);
    const { removeLeftoverBackupParts } = await import("./scheduler");
    expect(await removeLeftoverBackupParts()).toBe(1);
    expect(readdirSync(dir).sort()).toEqual(["daily.tgz", "new.tgz.part"]);
  });
});
