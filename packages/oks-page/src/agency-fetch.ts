// The agency dashboard's calls to its client sites (audit, smaller gaps: "it accepts addresses inside the owner's
// network"). A client site's address is checked as text when it is added, but a name can point anywhere, and can point
// somewhere else a second later. So each call goes through the plugins' safe fetch: the name is looked up once, an
// address inside a private network, this machine or the cloud's metadata service is refused, and the connection goes to
// the address that was checked. Redirects are not followed.
import { FetchRefused, safeFetch, type SafeFetchOptions } from "@oks-page/sandbox";

/** A client site's answer is cut to this size; the dashboard reads only a short status or report. */
const MAX_BYTES = 512 * 1024;
/** The caller's own time limit (an abort signal) decides; this only ends a call that has gone quiet for a long time. */
const IDLE_MS = 10 * 60 * 1000;
/** Answers that may not carry a body. */
const EMPTY = new Set([101, 204, 205, 304]);

/** On a site's own machine while developing, and in the tests, a client site may be on this machine. */
export const agencyAllowsPrivate = (): boolean =>
  process.env["OKS_TEST"] === "1" || process.env["NODE_ENV"] !== "production";

/** `fetch`, for the agency's signed calls (GET and POST with a text body). */
export function agencyFetch(
  options: { allowPrivate?: boolean; resolve?: SafeFetchOptions["resolve"] } = {},
): typeof fetch {
  const allowPrivate = options.allowPrivate ?? agencyAllowsPrivate();
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    try {
      const answer = await safeFetch(url, {
        allowPrivateForTests: allowPrivate,
        method: init?.method === "POST" ? "POST" : "GET",
        headers,
        ...(typeof init?.body === "string" ? { body: init.body } : {}),
        ...(init?.signal ? { signal: init.signal } : {}),
        timeoutMs: IDLE_MS,
        maxBytes: MAX_BYTES,
        ...(options.resolve ? { resolve: options.resolve } : {}),
      });
      return new Response(EMPTY.has(answer.status) ? null : answer.text, {
        status: answer.status,
      });
    } catch (error) {
      // The caller says the site sent it elsewhere, as it did when redirects were refused by fetch itself.
      if (error instanceof FetchRefused && error.code === "redirect")
        return new Response(null, { status: 307 });
      throw error;
    }
  }) as typeof fetch;
}
