// Tools > Site health (spec 07, section 16): one list of plain checks. Administrators only (people who manage the settings).
import { healthLine, isSetupDone, listBackups } from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { backupContext } from "./backup-context";
import { getRunner } from "./db";
import { SettingsFrame } from "./settings-links";
import { currentHealth } from "./health-context";
import { HealthScreen } from "./health-screen";

export const metadata: Metadata = { title: "Site health", robots: { index: false } };

export default async function ToolsHealthPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  const report = await currentHealth(getRunner(), member.siteId);
  const newest = (await listBackups(backupContext(), actor).catch(() => [])).reduce(
    (a, b) => Math.max(a, b.createdAt),
    0,
  );
  const home = {
    version: process.env["OKS_VERSION"] ?? "",
    database: getRunner().dialect === "postgres" ? "PostgreSQL" : "SQLite",
    lastBackup: newest
      ? new Date(newest).toISOString().replace("T", " ").slice(0, 16) + " UTC"
      : "None yet",
  };
  return (
    <SettingsFrame current="health">
      <HealthScreen
        report={report}
        line={healthLine(report.summary)}
        home={home}
        product={process.env["OKS_PRODUCT"] || "the system"}
      />
    </SettingsFrame>
  );
}
