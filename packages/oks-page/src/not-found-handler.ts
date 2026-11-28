// What the proxy answers for an address with no published entry: a real 404 that search engines are told to ignore.
//
// The proxy sends this answer itself (see `notFoundResponse`). It used to rewrite to this route, and Next.js then sent the request
// to its own server over HTTP whenever it thought its own address was another one (a server started with `-H 0.0.0.0`, as in
// Docker): one more hop, which can be reset under load and then showed a visitor an error instead of the page. The route is kept
// for anyone who asks for it directly. Only the known cache values are used for a header a visitor sends to it, so a visitor
// cannot make it say anything else.
import { NextResponse } from "next/server";
import { NOT_FOUND_CACHE_HEADER, PRIVATE_PAGE, PUBLIC_NOT_FOUND, PRIVATE } from "./headers";

const PAGE =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="robots" content="noindex"><title>Page not found</title></head>' +
  '<body style="margin:0;font-family:system-ui,sans-serif;line-height:1.6">' +
  '<main style="box-sizing:border-box;max-width:34rem;margin:0 auto;padding:18vh 1.25rem 3rem;text-align:center">' +
  '<h1 style="margin:0 0 0.5rem;font-size:2rem">Page not found</h1>' +
  '<p style="margin:0 0 1.5rem">The address may be wrong, or the page may have been moved or removed.</p>' +
  '<p style="margin:0"><a href="/" style="display:inline-block;min-height:24px;padding:0.5rem 1.25rem;border:1px solid currentColor;border-radius:0.5rem;font-weight:600;text-decoration:none">Go to the home page</a></p>' +
  "</main></body></html>";

/** The 404 page, with the cache header the caller chose. */
export function notFoundResponse(cacheControl: string): NextResponse {
  return new NextResponse(PAGE, {
    status: 404,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "x-robots-tag": "noindex",
      "cache-control": cacheControl,
    },
  });
}

export function GET(request: Request) {
  const wanted = request.headers.get(NOT_FOUND_CACHE_HEADER);
  return notFoundResponse(
    wanted === PUBLIC_NOT_FOUND || wanted === PRIVATE ? wanted : PRIVATE_PAGE,
  );
}
