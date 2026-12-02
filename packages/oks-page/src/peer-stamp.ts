// Two guards on every request, before Next.js sees it (installed once from instrumentation, so `next start` and the Docker
// image both have them):
//   1. The address of the connection is written into `x-oks-peer`, over anything the sender wrote there. Next.js does not
//      give a route the socket's address, and the `X-Forwarded-For` it passes on is whatever the visitor sent, so this is
//      the only address a visitor cannot make up (see visitor.ts).
//   2. A request to /api/ with a body larger than its address allows is refused at once, before it is read (413). The
//      addresses that take files have their own, larger limits, checked by their routes. A body of unknown length (chunked)
//      is refused on the others (411), so the limit cannot be passed by leaving the length out.
// Nothing here imports other files of the package: instrumentation loads it before anything else.
import type { IncomingMessage, ServerResponse } from "node:http";

export const PEER_HEADER = "x-oks-peer";

/** Bodies up to this size for the JSON addresses: far more than any form or page sends. */
export const JSON_BODY_MAX_BYTES = 2 * 1024 * 1024;

/** The addresses that take files (uploads, imports, packages, backups): their routes check the size themselves. */
const FILE_ADDRESSES = [
  "/api/admin/media",
  "/api/admin/bundle",
  "/api/admin/import",
  "/api/admin/themes",
  "/api/admin/plugins",
  "/api/admin/fonts",
  "/api/admin/restore",
  "/api/collect",
  "/api/oks/",
  "/api/plugins/",
];

const WITH_BODY = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Whether a request may go on: null, or the status and message to refuse it with. */
export function bodyRefusal(
  method: string,
  url: string,
  headers: Record<string, string | string[] | undefined>,
): { status: 411 | 413; message: string } | null {
  if (!WITH_BODY.has(method.toUpperCase())) return null;
  const path = url.split("?")[0] ?? "";
  if (!path.startsWith("/api/")) return null;
  if (FILE_ADDRESSES.some((p) => path === p || path.startsWith(p.endsWith("/") ? p : `${p}/`)))
    return null;
  const length = headers["content-length"];
  if (typeof length === "string" && length !== "") {
    return Number(length) > JSON_BODY_MAX_BYTES
      ? { status: 413, message: "The request is too large." }
      : null;
  }
  const chunked = String(headers["transfer-encoding"] ?? "")
    .toLowerCase()
    .includes("chunked");
  return chunked ? { status: 411, message: "The request must say how long it is." } : null;
}

/** "::ffff:10.0.0.1" and "10.0.0.1" are one address. */
const plain = (address: string | undefined): string => {
  const a = (address ?? "").trim();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(a);
  return mapped ? mapped[1]! : a.toLowerCase();
};

type Emit = (this: unknown, event: string | symbol, ...args: unknown[]) => boolean;

function guard(original: Emit): Emit {
  return function (this: unknown, event, ...args) {
    if (event === "request") {
      const req = args[0] as IncomingMessage;
      const res = args[1] as ServerResponse;
      req.headers[PEER_HEADER] = plain(req.socket?.remoteAddress);
      const refusal = bodyRefusal(req.method ?? "GET", req.url ?? "/", req.headers);
      if (refusal) {
        res.writeHead(refusal.status, {
          "content-type": "application/json",
          "cache-control": "private, no-store",
          connection: "close",
        });
        res.end(JSON.stringify({ error: { code: "too_large", message: refusal.message } }));
        req.resume();
        return true;
      }
    }
    return original.call(this, event, ...args);
  };
}

/** Installs the guards on every HTTP and HTTPS server of this process (once). */
export async function stampPeers(): Promise<void> {
  const shared = globalThis as typeof globalThis & { __oksPeerStamp?: boolean };
  if (shared.__oksPeerStamp) return;
  shared.__oksPeerStamp = true;
  const [http, https] = await Promise.all([import("node:http"), import("node:https")]);
  for (const Server of [http.Server, https.Server]) {
    const proto = Server.prototype as unknown as { emit: Emit };
    proto.emit = guard(proto.emit);
  }
}
