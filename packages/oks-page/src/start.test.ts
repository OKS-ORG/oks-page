// The launcher that starts the site on every processor core (bin/start.mjs, audit gap P1, step 266): how many server
// processes, which port, and that only the first one does the site's own work.
import { describe, expect, test } from "vitest";
// @ts-expect-error plain JavaScript, with no type file: it runs before anything is built
import { listenOptions, memorySettings, workerCount } from "../bin/start.mjs";
import { doesSiteWork } from "./instrumentation";

const GB = 1024 * 1024 * 1024;

describe("the launcher (step 266)", () => {
  test("START-01: by default one process per core, as far as the memory allows, and at least one", () => {
    expect(workerCount({}, 6, 16 * GB)).toBe(6);
    expect(workerCount({ OKS_WORKERS: "auto" }, 6, 16 * GB)).toBe(6);
    // 2 GB: (2048 - 512) / 768 = 2 processes, though there are 8 cores; 1.5 GB: one.
    expect(workerCount({}, 8, 2 * GB)).toBe(2);
    expect(workerCount({}, 8, 1.5 * GB)).toBe(1);
    expect(workerCount({}, 4, 0.5 * GB)).toBe(1);
    expect(workerCount({}, 1, 64 * GB)).toBe(1);
  });

  test("START-02: OKS_WORKERS sets how many; a value that is not a whole number above zero is ignored", () => {
    expect(workerCount({ OKS_WORKERS: "3" }, 6, 16 * GB)).toBe(3);
    expect(workerCount({ OKS_WORKERS: " 1 " }, 6, 16 * GB)).toBe(1);
    expect(workerCount({ OKS_WORKERS: "0" }, 6, 16 * GB)).toBe(6);
    expect(workerCount({ OKS_WORKERS: "two" }, 6, 16 * GB)).toBe(6);
    expect(workerCount({ OKS_WORKERS: "1.5" }, 6, 16 * GB)).toBe(6);
  });

  test("START-03: the port and host come from -p / -H, else PORT / HOSTNAME, else 3000", () => {
    expect(listenOptions([], {})).toEqual({ port: 3000 });
    expect(listenOptions([], { PORT: "8080", HOSTNAME: "127.0.0.1" })).toEqual({
      port: 8080,
      host: "127.0.0.1",
    });
    expect(listenOptions(["-p", "4000", "-H", "0.0.0.0"], { PORT: "8080" })).toEqual({
      port: 4000,
      host: "0.0.0.0",
    });
    expect(listenOptions(["--port=5000", "--hostname=localhost"], {})).toEqual({
      port: 5000,
      host: "localhost",
    });
    expect(() => listenOptions(["-p", "x"], {})).toThrow(/is not a port number/);
  });

  test("START-05: each process gives memory back (MALLOC_ARENA_MAX=2) and has a JavaScript limit; the owner's own settings stay (step 267)", () => {
    expect(memorySettings({})).toEqual({
      env: { MALLOC_ARENA_MAX: "2" },
      execArgv: ["--max-old-space-size=384"],
    });
    expect(memorySettings({ OKS_HEAP_MB: "1024" }).execArgv).toEqual(["--max-old-space-size=1024"]);
    expect(memorySettings({ OKS_HEAP_MB: "lots" }).execArgv).toEqual(["--max-old-space-size=384"]);
    expect(memorySettings({ OKS_HEAP_MB: "10" }).execArgv).toEqual(["--max-old-space-size=384"]);
    expect(memorySettings({ MALLOC_ARENA_MAX: "4" }).env).toEqual({});
    expect(memorySettings({ NODE_OPTIONS: "--max-old-space-size=2048" }).execArgv).toEqual([]);
  });

  test("START-04: only the first process (or the only one) migrates and runs the scheduler and background jobs", () => {
    expect(doesSiteWork({})).toBe(true);
    expect(doesSiteWork({ OKS_WORKER: "" })).toBe(true);
    expect(doesSiteWork({ OKS_WORKER: "1" })).toBe(true);
    expect(doesSiteWork({ OKS_WORKER: "2" })).toBe(false);
    expect(doesSiteWork({ OKS_WORKER: "12" })).toBe(false);
  });
});
