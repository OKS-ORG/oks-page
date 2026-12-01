// Handing the memory controller to a group's children (cgroup v2), against stand-in files: the real ones need root.
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { handOutMemory } from "./cgroup.js";

/** A group in which a new process appears `late` times just before the controller is switched on. */
function group(late: number, code = "EBUSY") {
  let inGroup = ["10", "11"];
  const moved: string[] = [];
  let enabled = false;
  let left = late;
  return {
    moved,
    enabled: () => enabled,
    files: {
      read: () => inGroup.join("\n"),
      write: (path: string, value: string) => {
        if (path === join("/g", "leaf", "cgroup.procs")) {
          moved.push(value);
          inGroup = inGroup.filter((pid) => pid !== value);
          return;
        }
        if (left > 0) {
          left -= 1;
          inGroup.push(`new-${left}`);
        }
        if (inGroup.length > 0) throw Object.assign(new Error("busy"), { code });
        enabled = true;
      },
      wait: () => undefined,
    },
  };
}

describe("handing out the memory controller", () => {
  test("every process is moved into the leaf, then the controller is switched on", () => {
    const g = group(0);
    handOutMemory("/g", join("/g", "leaf"), g.files);
    expect(g.moved).toEqual(["10", "11"]);
    expect(g.enabled()).toBe(true);
  });

  test("a process that starts meanwhile is moved too, and it is tried again", () => {
    const g = group(3);
    handOutMemory("/g", join("/g", "leaf"), g.files);
    expect(g.moved).toHaveLength(5);
    expect(g.enabled()).toBe(true);
  });

  test("a group that stays busy, or any other refusal, is reported", () => {
    expect(() => handOutMemory("/g", join("/g", "leaf"), group(1000).files)).toThrow("busy");
    const denied = group(1, "EACCES");
    expect(() => handOutMemory("/g", join("/g", "leaf"), denied.files)).toThrow("busy");
    expect(denied.moved).toEqual(["10", "11"]);
  });
});
