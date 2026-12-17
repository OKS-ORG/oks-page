// /api/admin/plugin-block: POST {"type", "props"} draws one plugin block for the page builder (step 345), so a form or
// the opening hours show at once while the page is made, as visitors will see them. Signed-in people of the site only.
import { NextResponse } from "next/server";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { drawOnePluginBlock } from "./plugin-blocks";

const TYPE = /^[a-z0-9][a-z0-9-]{0,63}-[a-z0-9][a-z0-9-]{0,63}$/;

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  let input: Record<string, unknown>;
  try {
    input = (await request.json()) as Record<string, unknown>;
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  const type = typeof input["type"] === "string" ? input["type"] : "";
  const props =
    input["props"] && typeof input["props"] === "object" && !Array.isArray(input["props"])
      ? (input["props"] as Record<string, unknown>)
      : {};
  if (!TYPE.test(type) || JSON.stringify(props).length > 50_000)
    return reply({ code: "invalid", message: "That block cannot be drawn." }, 400);
  const html = await drawOnePluginBlock(type, props);
  return NextResponse.json({ html }, { headers: { "cache-control": "private, no-store" } });
}
