// /api/admin/activity (Settings › Activity log): GET one page of the log with ?who, kind, days, find and page, or the
// whole filtered log as a CSV file with format=csv. Only people who manage the settings.
import { activityCsv, listActivity } from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { reply } from "./api-entries";
import { getRunner } from "./db";

export async function GET(request: Request) {
  const member = await signedInMember();
  if (!member) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  const actor = await actorOf(member);
  const q = new URL(request.url).searchParams;
  const csv = q.get("format") === "csv";
  const query = {
    who: q.get("who") ?? "",
    kind: q.get("kind") ?? "",
    days: Number(q.get("days") ?? 30),
    find: (q.get("find") ?? "").slice(0, 200),
    page: Number(q.get("page") ?? 1) || 1,
    ...(csv ? { page: 1, perPage: 200_000 } : {}),
  };
  const page = await listActivity(getRunner(), actor, member.siteId, query);
  if (!page)
    return reply({ code: "forbidden", message: "You may not read the activity log." }, 403);
  if (!csv) return NextResponse.json(page, { headers: { "cache-control": "no-store" } });
  return new Response(activityCsv(page.lines), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="activity-log-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
