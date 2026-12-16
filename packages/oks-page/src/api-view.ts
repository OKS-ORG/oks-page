// /api/view: a page of the website shown without loading the whole page again (the website moves like one page,
// site-links.tsx) is counted here, the same way the proxy counts a page load (spec 18, section 3): no cookie, nothing
// that points to a person, and do-not-track, robots and signed-in people are left out by the same rules (stats-collect).
import { NextResponse } from "next/server";
import { isSameOrigin } from "./api-entries";
import { visitorOf } from "./headers";
import { trackView } from "./stats-collect";
import { tooOften } from "./visitor-limit";
import { visitorAddress } from "./visitor";

const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
/** A page's own address: "/about", "/blog/page/2"; never the admin, the API or a query. */
const PATH = /^\/[^?#\s]{0,199}$/;
const NOT_A_PAGE = /^\/(admin|api|_next)(\/|$)/;

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return new NextResponse(null, { status: 403, headers });
  if (tooOften(`view\n${visitorAddress(request.headers)}`, 600, 60 * 60 * 1000))
    return new NextResponse(null, { status: 429, headers });
  let path = "";
  try {
    const input = (await request.json()) as { path?: unknown };
    if (typeof input.path === "string") path = input.path;
  } catch {
    // Not understood: refused below.
  }
  if (!PATH.test(path) || NOT_A_PAGE.test(path))
    return new NextResponse(null, { status: 400, headers });
  const cookies = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((c) => c.split("=")[0]!.trim())
    .filter(Boolean);
  // The proxy writes the home page as "" and every other page as "/about".
  await trackView(
    { method: "GET", headers: request.headers },
    path === "/" ? "" : path.replace(/\/+$/, ""),
    visitorOf(cookies),
    Date.now(),
    true,
  );
  return new NextResponse(null, { status: 204, headers });
}
