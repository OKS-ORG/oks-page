// /api/admin/dashboard-layout: the signed-in person's own dashboard (dashboard-edit.html, approved 11 Dec 2026).
//   GET     the person's layout (empty when they never changed it).
//   PUT     { order, hidden, span } saves the whole layout.
//   DELETE  Reset to default: the person's layout goes and every card is back in its own place.
// Anyone signed in may change their own; nobody can change another person's.
import { loadDashboardLayout, resetDashboardLayout, saveDashboardLayout } from "@oks-page/core";
import { NextResponse } from "next/server";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getRunner } from "./db";

export async function GET() {
  const who = await signedInMember();
  if (!who) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  return NextResponse.json({
    layout: await loadDashboardLayout(getRunner(), who.siteId, who.user.id),
  });
}

export async function PUT(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const who = await signedInMember();
  if (!who) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  const saved = await saveDashboardLayout(getRunner(), who.siteId, who.user.id, input);
  if (!saved.ok) return reply({ code: "invalid", message: saved.message }, 400);
  return NextResponse.json({ layout: saved.layout });
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const who = await signedInMember();
  if (!who) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  await resetDashboardLayout(getRunner(), who.siteId, who.user.id);
  return NextResponse.json({ ok: true });
}
