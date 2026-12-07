// The layout around every admin page: it loads the admin's own name, logo, help link and footer line (white-label, spec 11,
// section 5) once and gives them to the screens. A site that is not set up yet, or a database that cannot be read, simply gets
// the product's own look: the admin must always open.
import {
  adminBrand,
  agencyActive,
  appearanceCss,
  DEFAULT_APPEARANCE,
  fontFaceCss,
  listLicences,
  loadAppearance,
  loadGeneralSettings,
  loadWhiteLabel,
  LOOKS,
  logoOf,
  needsAppearanceCss,
  pendingCommentCount,
  type Appearance,
} from "@oks-page/core";
import { COLOR_MODE_SCRIPT } from "@oks-page/core/theme";
import { headers } from "next/headers";
import type { ReactNode } from "react";
// The parts' own styles: the public pages leave them out (layout.tsx).
import "oks-ui/components.css";
import "@oks-page/admin/shell.css";
import "@oks-page/admin/looks.css";
import "@oks-page/admin/base.css";
import { actorOf } from "./admin-actor";
import { AdminMenu } from "./admin-frame";
import { navFor, type NavItem } from "./admin-nav";
import { AdminLinks, AdminScreen } from "./admin-navigation";
import { AdminNotes } from "./admin-notes";
import { AdminAppearanceProvider, NO_HINTS, type MenuHints } from "./admin-appearance-context";
import { AdminBrandProvider, NO_BRAND, type AdminBrandValue } from "./admin-brand-context";
import { signedInMember } from "./admin-session";
import { getRunner, getSiteId } from "./db";
import { licencePublicKeys } from "./licence-keys";
import { siteAppearance } from "./site-appearance";
import { hasSiteAddress, saveSiteAddress } from "./site-address";
import { mediaContext } from "./uploads";
import { currentUpdateView } from "./updates-context";
import { UpdateBanner } from "./update-banner";

async function loadBrand(): Promise<AdminBrandValue> {
  try {
    const runner = getRunner();
    const siteId = await getSiteId();
    const wl = await loadWhiteLabel(runner, siteId);
    if (
      wl.name === "" &&
      wl.logoId === null &&
      wl.helpUrl === "" &&
      wl.footer === "" &&
      wl.color === ""
    )
      return NO_BRAND;
    const host = ((await headers()).get("host") ?? "").replace(/:\d+$/, "");
    const agency = agencyActive(
      await listLicences(runner, siteId, licencePublicKeys()),
      host,
      new Date(),
    );
    let logoUrl: string | null = null;
    if (agency && wl.logoId) {
      const logo = await logoOf(runner, siteId, wl.logoId);
      if (logo) logoUrl = mediaContext().storage.publicUrl(logo.key);
    }
    return adminBrand(wl, agency, logoUrl);
  } catch {
    return NO_BRAND;
  }
}

/** The name of the person's role on this site ("Administrator"). */
async function roleLabelOf(siteId: string, userId: string): Promise<string> {
  const rows = await getRunner().all(
    `select r."label" as label from "site_members" m join "roles" r on r."id" = m."role_id"
      where m."site_id" = ? and m."user_id" = ?`,
    [siteId, userId],
  );
  return rows[0] ? String(rows[0]["label"]) : "";
}

/**
 * How the admin looks for whoever is signed in (their own choice over the site's default over the product's), and what the
 * menu shows beside its items: the comments waiting for those who may decide on them, an update waiting for those who manage the
 * settings. A failure in any part leaves that part out: the admin must always open.
 */
async function loadPerson(): Promise<{
  appearance: Appearance;
  hints: MenuHints;
  menu: { user: { name: string; email: string }; nav: NavItem[] } | null;
}> {
  const plain = { appearance: DEFAULT_APPEARANCE, hints: NO_HINTS, menu: null };
  try {
    const member = await signedInMember({ allowSetup: true });
    if (!member) return plain;
    const runner = getRunner();
    const appearance = await loadAppearance(
      runner,
      member.siteId,
      member.user.id,
      await siteAppearance(member.siteId),
    );
    const host = (await headers()).get("host") ?? "";
    const general = await loadGeneralSettings(runner, member.siteId).catch(() => null);
    const hints: MenuHints = {
      ...NO_HINTS,
      roleLabel: await roleLabelOf(member.siteId, member.user.id).catch(() => ""),
      site: general?.siteName ? { name: general.siteName, address: host } : null,
    };
    // The menu for this person, drawn once around every screen (audit Q1); each screen still checks its own rule. Someone who
    // must still set up two-step sign-in gets it empty: only their own account is open to them.
    const menu: { user: { name: string; email: string }; nav: NavItem[] } = {
      user: { name: member.user.name, email: member.user.email },
      nav: [],
    };
    if (!member.mustSetUpTwoFactor) {
      const actor = await actorOf(member);
      menu.nav = navFor((c) => actor.can(c));
      if (actor.can("comments.moderate"))
        hints.commentsWaiting = await pendingCommentCount(runner, member.siteId).catch(() => 0);
      if (actor.can("settings.manage")) {
        // A site set up before its address was saved: the address a signed-in administrator uses becomes it (site-address.ts).
        if (!hasSiteAddress()) {
          const proto = (await headers()).get("x-forwarded-proto") ?? "http";
          await saveSiteAddress(`${proto}://${host}`, member.siteId).catch(() => undefined);
        }
        const view = await currentUpdateView(runner, member.siteId).catch(() => null);
        const behind = view?.comparison?.items.filter((i) => i.behind) ?? [];
        hints.updateWaiting = Boolean(view?.comparison?.core.behind) || behind.length > 0;
        hints.pluginUpdates = behind.filter((i) => i.kind === "plugin").length;
      }
    }
    return { appearance, hints, menu };
  } catch {
    return plain;
  }
}

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const [brand, person] = await Promise.all([loadBrand(), loadPerson()]);
  const { appearance, hints, menu } = person;
  const look = LOOKS[appearance.look];
  const custom = needsAppearanceCss(appearance);
  return (
    <AdminBrandProvider brand={brand}>
      <AdminAppearanceProvider appearance={appearance} hints={hints}>
        <style
          dangerouslySetInnerHTML={{
            __html: fontFaceCss([...new Set([look.fonts.heading, look.fonts.text])]),
          }}
        />
        {/* Only colours and sizes made by the core from checked choices (a look, a mode, "#rrggbb"): nothing typed is written. */}
        {custom ? <style dangerouslySetInnerHTML={{ __html: appearanceCss(appearance) }} /> : null}
        {/* oks-ui draws its parts dark only when `data-theme` on <html> says so: the small fixed script of the public pages
            sets it from the person's own mode, before the page is painted. */}
        <script
          data-mode={appearance.mode}
          data-switch="0"
          dangerouslySetInnerHTML={{ __html: COLOR_MODE_SCRIPT }}
        />
        <div
          className="oks-admin"
          data-look={look.key}
          data-mode={appearance.mode}
          {...(custom ? { "data-appearance": "custom" } : {})}
          data-branded={brand.name || brand.logoUrl ? "true" : "false"}
        >
          <AdminLinks />
          <AdminNotes />
          <UpdateBanner />
          {menu ? (
            <AdminMenu
              user={menu.user}
              nav={menu.nav}
              product={process.env["OKS_PRODUCT"] ?? ""}
              version={process.env["OKS_VERSION"] ?? ""}
            >
              <AdminScreen>{children}</AdminScreen>
            </AdminMenu>
          ) : (
            <AdminScreen>{children}</AdminScreen>
          )}
        </div>
      </AdminAppearanceProvider>
    </AdminBrandProvider>
  );
}
