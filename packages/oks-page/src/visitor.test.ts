// SEC-01 to SEC-04: the visitor's address cannot be made up, and an oversized request is refused before it is read.
import { describe, expect, test } from "vitest";
import { bodyRefusal, JSON_BODY_MAX_BYTES, PEER_HEADER } from "./peer-stamp";
import { DEFAULT_TRUSTED_PROXIES, trustedProxies, visitorAddress } from "./visitor";

const h = (entries: Record<string, string>) => new Headers(entries);

describe("the visitor's address", () => {
  test("SEC-01 a visitor straight on the internet: its own address, whatever it writes in X-Forwarded-For", () => {
    const forged = h({ [PEER_HEADER]: "203.0.113.7", "x-forwarded-for": "198.51.100.1" });
    expect(visitorAddress(forged, {})).toBe("203.0.113.7");
    expect(visitorAddress(h({ [PEER_HEADER]: "203.0.113.7" }), {})).toBe("203.0.113.7");
  });

  test("SEC-02 behind a proxy on the same machine or a private network, the forwarded address counts", () => {
    const viaLocal = h({ [PEER_HEADER]: "127.0.0.1", "x-forwarded-for": "198.51.100.1" });
    expect(visitorAddress(viaLocal, {})).toBe("198.51.100.1");
    // A made-up entry further left is ignored: the right-most address the trusted proxy saw is the visitor.
    const chain = h({ [PEER_HEADER]: "10.0.0.5", "x-forwarded-for": "1.2.3.4, 198.51.100.1" });
    expect(visitorAddress(chain, {})).toBe("198.51.100.1");
    // "none" trusts no proxy: the connection's address is used.
    expect(visitorAddress(viaLocal, { OKS_TRUSTED_PROXIES: "none" })).toBe("127.0.0.1");
  });

  test("SEC-03 OKS_TRUSTED_PROXIES replaces the list; wrong entries are left out", () => {
    expect(trustedProxies({})).toEqual(DEFAULT_TRUSTED_PROXIES);
    expect(
      trustedProxies({ OKS_TRUSTED_PROXIES: "203.0.113.0/24, nonsense, 10.0.0.1/99" }),
    ).toEqual(["203.0.113.0/24"]);
    const cdn = h({ [PEER_HEADER]: "203.0.113.9", "x-forwarded-for": "198.51.100.1" });
    expect(visitorAddress(cdn, { OKS_TRUSTED_PROXIES: "203.0.113.0/24" })).toBe("198.51.100.1");
    // Without the server's own record of the connection, nothing a visitor wrote is believed.
    expect(visitorAddress(h({ "x-forwarded-for": "198.51.100.1" }), {})).toBe("unknown");
  });
});

describe("the size of a request", () => {
  test("SEC-04 a large or length-less body to a JSON address is refused; file addresses and pages are not", () => {
    const big = String(JSON_BODY_MAX_BYTES + 1);
    expect(bodyRefusal("POST", "/api/invite/accept", { "content-length": big })?.status).toBe(413);
    expect(bodyRefusal("PUT", "/api/admin/entries/x?y=1", { "content-length": big })?.status).toBe(
      413,
    );
    expect(bodyRefusal("POST", "/api/comments", { "transfer-encoding": "chunked" })?.status).toBe(
      411,
    );
    expect(bodyRefusal("POST", "/api/comments", { "content-length": "300" })).toBeNull();
    expect(bodyRefusal("GET", "/api/admin/entries", {})).toBeNull();
    expect(bodyRefusal("POST", "/api/admin/media", { "content-length": big })).toBeNull();
    expect(bodyRefusal("POST", "/api/admin/media/abc", { "content-length": big })).toBeNull();
    expect(bodyRefusal("POST", "/api/admin/mediaX", { "content-length": big })?.status).toBe(413);
    expect(bodyRefusal("POST", "/admin/login", { "content-length": big })).toBeNull();
  });
});
