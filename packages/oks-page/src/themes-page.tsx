// Settings > Themes, for a signed-in member who may change the design: upload a theme file and read its report, use a
// theme, go back to the version before, remove one, or go back to the built-in design.
import {
  directionOf,
  isSetupDone,
  listThemes,
  loadGeneralSettings,
  loadSiteLanguage,
  loadThemeStyles,
} from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { ThemesScreen } from "./themes-screen";

export const metadata: Metadata = { title: "Themes", robots: { index: false } };

export default async function ThemesSettingsPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("themes.manage")) redirect("/admin");
  const themes = await listThemes(getRunner(), member.siteId);
  const rtlSite = directionOf(await loadSiteLanguage(getRunner(), member.siteId)) === "rtl";
  const { siteName, tagline } = await loadGeneralSettings(getRunner(), member.siteId);
  const styles = await loadThemeStyles(getRunner(), member.siteId);
  return (
    <AdminFrame title="Themes" breadcrumbs={[{ label: "Design" }, { label: "Themes" }]} ownHead>
      <ThemesScreen
        initial={themes}
        rtlSite={rtlSite}
        siteName={siteName || "Your site"}
        product={process.env["OKS_PRODUCT"] || "the system"}
        tagline={tagline}
        owner={{
          mainColor: styles.mainColor,
          headingFont: styles.headingFont,
          bodyFont: styles.bodyFont,
        }}
      />
    </AdminFrame>
  );
}
