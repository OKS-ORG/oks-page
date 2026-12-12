// Themes › Customise, for a signed-in member who may change the look: the main colour, light or dark, the fonts, the logo
// and the developer's CSS, beside the real site (themes-customise.html, approved 10 December 2026). Settings › Look comes
// here too.
import {
  isSetupDone,
  listThemes,
  loadActiveThemeVersion,
  loadOwnerFonts,
  loadThemeStyles,
} from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { signedInMember } from "./admin-session";
import { CustomiseScreen, type LogoPreview, type ShownPage } from "./look-form";
import { getRunner } from "./db";
import { mediaContext } from "./uploads";

export const metadata: Metadata = { title: "Customise", robots: { index: false } };

export default async function ThemesCustomisePage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  const runner = getRunner();
  const styles = await loadThemeStyles(runner, member.siteId);
  const activeVersion = await loadActiveThemeVersion(runner, member.siteId);
  const activeTheme = (await listThemes(runner, member.siteId)).find((t) => t.isActive);
  const ownerFonts = (await loadOwnerFonts(runner, member.siteId)).map(
    ({ key, name, kind, weight, bytes }) => ({ key, name, kind, weight, bytes }),
  );
  let logo: LogoPreview | null = null;
  if (styles.logoMediaId) {
    const found = await runner.all(
      `select "storage_key", "alt" from "media" where "site_id" = ? and "id" = ?`,
      [member.siteId, styles.logoMediaId],
    );
    if (found[0])
      logo = {
        url: mediaContext().storage.publicUrl(String(found[0]["storage_key"])),
        alt: String(found[0]["alt"]),
      };
  }
  // The pages the preview can show: the home page, the blog, and the newest published post and page.
  const pages: ShownPage[] = [
    { label: "Home", path: "/" },
    { label: "Blog", path: "/blog" },
  ];
  for (const [type, label] of [
    ["post", "Newest post"],
    ["page", "A page"],
  ] as const) {
    const rows = await runner.all(
      `select "slug" from "entries" where "site_id" = ? and "type_key" = ? and "status" = 'published' and "slug" <> '' and "slug" <> 'home' order by "published_at" desc limit 1`,
      [member.siteId, type],
    );
    const slug = rows[0]?.["slug"];
    if (typeof slug === "string") pages.push({ label, path: `/${slug.replace(/^\/+/, "")}` });
  }
  return (
    <AdminFrame
      title={activeTheme ? `Customise ${activeTheme.name}` : "Customise"}
      breadcrumbs={[{ label: "Themes", href: "/admin/themes" }, { label: "Customise" }]}
      rail
      ownBar
    >
      <CustomiseScreen
        initial={styles}
        logo={logo}
        themeTokens={activeVersion?.tokens ?? null}
        ownerFonts={ownerFonts}
        presets={activeTheme?.presets ?? []}
        themeName={activeTheme?.name ?? ""}
        themeVersion={activeTheme?.version ?? ""}
        hasLayouts={(activeTheme?.layouts ?? 0) + (activeTheme?.parts ?? 0) > 0}
        pages={pages}
      />
    </AdminFrame>
  );
}
