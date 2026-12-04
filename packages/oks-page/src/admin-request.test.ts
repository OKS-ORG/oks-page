import { afterEach, describe, expect, test, vi } from "vitest";
import { failure, OFFLINE, request, requestOrThrow } from "./admin-request";

const answer = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe("asking the server from the admin (audit Q6)", () => {
  test("JSON is sent with its type, and the method is POST unless another is given", async () => {
    const seen = vi.fn(async () => answer(200, { id: "a1" }));
    vi.stubGlobal("fetch", seen);
    const got = await request<{ id: string }>("/api/admin/x", { json: { name: "Bakery" } });
    expect(got).toEqual({ ok: true, status: 200, body: { id: "a1" }, message: "" });
    expect(seen).toHaveBeenCalledWith("/api/admin/x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"name":"Bakery"}',
    });
    await request("/api/admin/x", { method: "PUT", json: {} });
    expect(seen.mock.calls[1]?.[1]).toMatchObject({ method: "PUT" });
  });

  test("nothing sent is a GET with no body; a form is sent as it is", async () => {
    const seen = vi.fn(async () => answer(204));
    vi.stubGlobal("fetch", seen);
    expect(await request("/api/admin/x")).toEqual({
      ok: true,
      status: 204,
      body: null,
      message: "",
    });
    expect(seen).toHaveBeenCalledWith("/api/admin/x", { method: "GET" });
    const form = new FormData();
    await request("/api/admin/x", { body: form });
    expect(seen.mock.calls[1]?.[1]).toEqual({ method: "POST", body: form });
  });

  test("a refusal gives the server's words, or the screen's own when it gives none", async () => {
    vi.stubGlobal("fetch", async () =>
      answer(409, { error: { message: "That address is taken." } }),
    );
    expect(await request("/x", { json: {}, fallback: "It could not be added." })).toMatchObject({
      ok: false,
      status: 409,
      message: "That address is taken.",
    });
    vi.stubGlobal("fetch", async () => new Response("<html>", { status: 500 }));
    expect(await request("/x", { fallback: "It could not be added." })).toMatchObject({
      ok: false,
      status: 500,
      body: null,
      message: "It could not be added.",
    });
  });

  test("a site that cannot be reached is said plainly, and nothing is thrown", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await request("/x", { json: {} })).toEqual({
      ok: false,
      status: 0,
      body: null,
      message: OFFLINE,
    });
  });

  test("a request cancelled on purpose still rejects, so the asker can ignore it", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new DOMException("stopped", "AbortError");
    });
    await expect(request("/x")).rejects.toThrow("stopped");
  });

  test("keepalive is passed on only when asked, for a request sent while the page closes", async () => {
    const seen = vi.fn(async () => answer(204));
    vi.stubGlobal("fetch", seen);
    await request("/x", { method: "DELETE", keepalive: true });
    expect(seen.mock.calls[0]?.[1]).toEqual({ method: "DELETE", keepalive: true });
    await request("/x", { method: "DELETE" });
    expect(seen.mock.calls[1]?.[1]).toEqual({ method: "DELETE" });
  });

  test("requestOrThrow gives the answer, or throws the words to show", async () => {
    vi.stubGlobal("fetch", async () => answer(200, { savedAt: "now" }));
    expect(await requestOrThrow("/x", { json: {} })).toEqual({ savedAt: "now" });
    vi.stubGlobal("fetch", async () => answer(403, { error: { message: "Not yours." } }));
    await expect(requestOrThrow("/x", { json: {} })).rejects.toThrow("Not yours.");
  });

  test("failure reads both shapes of refusal and ignores empty or odd words", () => {
    expect(failure({ error: { message: "No." } }, "x")).toBe("No.");
    expect(failure({ message: "Wrong code." }, "x")).toBe("Wrong code.");
    expect(failure({ error: { message: " " } }, "x")).toBe("x");
    expect(failure({ error: { message: 42 } }, "x")).toBe("x");
    expect(failure(null, "x")).toBe("x");
  });
});
