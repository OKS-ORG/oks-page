import { describe, expect, test } from "vitest";
import { clock, nextPage } from "./last-admin-page";

describe("sign in again (step 297)", () => {
  test("goes back to the admin page that was open, only after a session ended on its own", () => {
    expect(nextPage(true, "/admin/pages")).toBe("/admin/pages");
    expect(nextPage(true, "/admin/posts?status=draft")).toBe("/admin/posts?status=draft");
    expect(nextPage(false, "/admin/pages")).toBe("/admin");
    expect(nextPage(true, null)).toBe("/admin");
  });

  test("never leaves the admin, and never goes back to a sign-in screen", () => {
    for (const stored of [
      "https://evil.example/admin",
      "//evil.example/admin",
      "/administrator",
      "/admin//evil.example",
      "/blog",
      "/admin/login",
      "/admin/setup",
      "/admin/reset-password?token=abc",
      "javascript:alert(1)",
    ])
      expect(nextPage(true, stored), stored).toBe("/admin");
  });

  test("the wait reads as minutes and seconds", () => {
    expect(clock(272)).toBe("4:32");
    expect(clock(60)).toBe("1:00");
    expect(clock(5)).toBe("0:05");
  });
});
