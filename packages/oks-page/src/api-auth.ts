// The sign-in routes of Better Auth (sessions, sign-in, sign-out). Not part of an export.
import { getAuth, requestOrigin } from "./auth";
import { PEER_HEADER } from "./peer-stamp";

async function handle(request: Request) {
  // Next.js gives a request of its own kind. Node 24 and 26 refuse to copy such a request ("Cannot read private member
  // #state"), and the auth wrapper copies it, so it is rebuilt here as a plain standard request first.
  const plain = new Request(request.url, {
    method: request.method,
    headers: [...request.headers],
    body:
      request.method === "GET" || request.method === "HEAD" ? null : await request.arrayBuffer(),
  });
  // The connection's address (peer-stamp.ts); the wrapper believes forwarding headers only from trusted proxies.
  const peer = request.headers.get(PEER_HEADER);
  return getAuth(requestOrigin(request)).handler(plain, peer ? { remoteAddress: peer } : {});
}

export { handle as GET, handle as POST };
