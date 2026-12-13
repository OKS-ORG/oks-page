// Settings › Site search, as the approved board (settings-site-search.html; spec 08, section 16.3): popular searches and
// searches with no results for the last 90 days. Only the words, the day and the counts are kept, so nothing here points
// to a person.
import { SEARCH_STATS_DAYS, isSetupDone, loadSearchStats } from "@oks-page/core";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { SettingsFrame } from "./settings-links";
import { SiteSearchScreen } from "./site-search-screen";

export const metadata: Metadata = { title: "Site search", robots: { index: false } };

export default async function SiteSearchToolPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  const stats = await loadSearchStats(getRunner(), member.siteId);
  return (
    <SettingsFrame current="search">
      <SiteSearchScreen
        stats={stats}
        days={SEARCH_STATS_DAYS}
        host={(await headers()).get("host") ?? ""}
      />
    </SettingsFrame>
  );
}
