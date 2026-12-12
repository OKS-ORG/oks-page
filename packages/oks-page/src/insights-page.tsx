// /admin/insights: who visits the site and what they read (insights.html and its tabs), from the counts kept without
// cookies (spec 18, section 3). For a signed-in member who manages the site's settings.
import { INSIGHT_RANGES, isSetupDone, loadInsights, statisticsEnabled } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { InsightsScreen, type InsightsView } from "./insights-screen";

export const metadata: Metadata = { title: "Insights", robots: { index: false } };

const VIEWS: InsightsView[] = ["overview", "pages", "search"];

export default async function InsightsPage({
  searchParams,
}: {
  /** `days`: 7, 30 or 90 (30 when not given); `view`: the tab ("pages" or "search"; the overview when not given). */
  searchParams: Promise<{ days?: string; view?: string }>;
}) {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  const query = await searchParams;
  const asked = Number(query.days);
  const days = (INSIGHT_RANGES as readonly number[]).includes(asked) ? asked : 30;
  const view = VIEWS.find((v) => v === query.view) ?? "overview";
  const [data, counting] = await Promise.all([
    loadInsights(getRunner(), member.siteId, days),
    statisticsEnabled(getRunner(), member.siteId),
  ]);
  return (
    <AdminFrame ownHead title="Insights" breadcrumbs={[{ label: "Insights" }]}>
      <InsightsScreen key={view} data={data} view={view} counting={counting} />
    </AdminFrame>
  );
}
