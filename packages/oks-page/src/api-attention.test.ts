import { describe, expect, test } from "vitest";
import { attentionItems } from "./api-attention";
import type { NeedItem } from "./dashboard-needs";

const line = (key: string): NeedItem => ({
  key,
  kind: "info",
  icon: "mail",
  title: key,
  text: "",
  action: "Open",
  href: "/admin",
});
const system = (core: "current" | "behind" | "unknown", pluginUpdates: number) => ({
  health: null,
  core,
  pluginUpdates,
  lastBackup: null,
  nextBackup: null,
  certificate: "none" as const,
});

describe("the bell's list (founder's choice, 11 Dec 2026)", () => {
  test("it is the dashboard's lines, in their order", () => {
    expect(
      attentionItems({ needs: [line("a"), line("b")], system: null }).map((i) => i.key),
    ).toEqual(["a", "b"]);
  });
  test("a new version adds a line that opens Updates", () => {
    const items = attentionItems({ needs: [line("a")], system: system("behind", 0) });
    expect(items.map((i) => [i.key, i.title, i.href])).toEqual([
      ["a", "a", "/admin"],
      ["updates", "A new version is ready", "/admin/tools/updates"],
    ]);
  });
  test("plug-in updates are counted", () => {
    expect(attentionItems({ needs: [], system: system("current", 1) })[0]?.title).toBe(
      "1 plug-in update is ready",
    );
    expect(attentionItems({ needs: [], system: system("current", 3) })[0]?.title).toBe(
      "3 plug-in updates are ready",
    );
  });
  test("no second line when Site health already says it, and none when nothing is behind", () => {
    expect(
      attentionItems({ needs: [line("health:updates-waiting")], system: system("behind", 2) }),
    ).toHaveLength(1);
    expect(attentionItems({ needs: [], system: system("current", 0) })).toEqual([]);
  });
  test("people who do not manage the site get no update line", () => {
    expect(attentionItems({ needs: [], system: null })).toEqual([]);
  });
});
