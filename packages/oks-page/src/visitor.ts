// The visitor's address, for the limits on what anyone may send (sign-in, comments, forms, privacy requests) and for the
// statistics. It starts from the address of the connection (written by peer-stamp.ts, which a visitor cannot make up).
// `X-Forwarded-For` is believed only when that connection comes from a proxy the owner trusts: by default the same machine
// and private networks (a proxy in front of the site, such as nginx, Caddy or a Docker network). OKS_TRUSTED_PROXIES
// replaces that list ("203.0.113.0/24,2001:db8::/32" for a CDN's addresses), and "none" trusts no proxy at all.
import { clientAddress, UNKNOWN_CLIENT } from "@oks-page/auth";
import { BlockList, isIP } from "node:net";
import { PEER_HEADER } from "./peer-stamp";

export const DEFAULT_TRUSTED_PROXIES = [
  "127.0.0.0/8",
  "::1/128",
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "fc00::/7",
];

const valid = (entry: string): boolean => {
  const [address, prefix] = entry.split("/") as [string, string | undefined];
  const family = isIP(address);
  if (!family) return false;
  if (prefix === undefined) return true;
  const bits = Number(prefix);
  if (!Number.isInteger(bits) || bits < 0 || bits > (family === 4 ? 32 : 128)) return false;
  try {
    new BlockList().addSubnet(address, bits, family === 4 ? "ipv4" : "ipv6");
    return true;
  } catch {
    return false;
  }
};

let warned = false;

/** The proxies whose `X-Forwarded-For` is believed. A wrong entry is left out (and said once in the server log). */
export function trustedProxies(env: Record<string, string | undefined> = process.env): string[] {
  const set = env["OKS_TRUSTED_PROXIES"]?.trim();
  if (!set) return DEFAULT_TRUSTED_PROXIES;
  if (set.toLowerCase() === "none") return [];
  const entries = set
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const good = entries.filter(valid);
  if (good.length !== entries.length && !warned) {
    warned = true;
    console.error(
      `[oks] OKS_TRUSTED_PROXIES has entries that are not addresses or ranges; they are ignored: ${entries
        .filter((e) => !valid(e))
        .join(", ")}`,
    );
  }
  return good;
}

/** The visitor's address, or "unknown" when the server did not record the connection (then no limit can tell people apart). */
export function visitorAddress(
  headers: { get(name: string): string | null },
  env: Record<string, string | undefined> = process.env,
): string {
  const peer = headers.get(PEER_HEADER);
  if (!peer) return UNKNOWN_CLIENT;
  return clientAddress(headers.get("x-forwarded-for"), peer, trustedProxies(env)) || UNKNOWN_CLIENT;
}
