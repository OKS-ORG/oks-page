// The layout around every admin page: it loads the admin's own name, logo, help link and footer line (white-label, spec 11,
// section 5) once and gives them to the screens. A site that is not set up yet, or a database that cannot be read, simply gets
// the product's own look: the admin must always open.
import {
  listContentTypes,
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
  readAppearance,
  type Appearance,
  loadHiddenMenus,
  loadSecuritySettings,
  loadSignUpSettings,
} from "@oks-page/core";
import { COLOR_MODE_SCRIPT } from "@oks-page/core/theme";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import type { ReactNode } from "react";
// The parts' own styles: the public pages leave them out (layout.tsx).
import "oks-ui/components.css";
// The admin design system's tokens (scripts/design-tokens.mjs): after oks-ui's, and they win over its defaults.
import "@oks-page/admin/tokens.css";
// The frame of the approved design (side menu, header, footer); each screen brings its own styles.
import "@oks-page/admin/frame.css";
import "@oks-page/admin/dashboard.css";
import "@oks-page/admin/lists.css";
import "@oks-page/admin/media.css";
import "@oks-page/admin/editor.css";
import "@oks-page/admin/website.css";
import { actorOf } from "./admin-actor";
import { AdminMenu } from "./admin-frame";
import { navFor, type NavItem } from "./admin-nav";
import { AdminLinks, AdminScreen } from "./admin-navigation";
import { AdminNotes } from "./admin-notes";
import {
  AdminAppearanceProvider,
  NO_HINTS,
  RememberLook,
  type MenuHints,
} from "./admin-appearance-context";
import { LOOK_COOKIE } from "./admin-look-cookie";
import { AdminBrandProvider, NO_BRAND, type AdminBrandValue } from "./admin-brand-context";
import { signedInMember } from "./admin-session";
import { passkeyOptions } from "./passkey-options";
import { siteBase } from "./site-base";
import { getRunner, getSiteId } from "./db";
import { photoOf, siteIconUrl, teamPhotos } from "./person-photo";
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
 * How the admin looks for nobody signed in (the sign-in page): the look last used in this browser (step 293), over the
 * site's default, over the product's. Every value is checked again; anything else in the cookie is ignored.
 */
async function lookOnThisDevice(): Promise<Appearance> {
  let base = DEFAULT_APPEARANCE;
  try {
    base = await siteAppearance(await getSiteId());
  } catch {
    // A site not set up yet has no default of its own.
  }
  const kept = (await cookies()).get(LOOK_COOKIE)?.value;
  if (!kept) return base;
  let raw: string;
  try {
    raw = decodeURIComponent(kept);
  } catch {
    return base;
  }
  return { ...readAppearance(raw, base), menuCollapsed: base.menuCollapsed };
}

/**
 * How the admin looks for whoever is signed in (their own choice over the site's default over the product's), and what the
 * menu shows beside its items: the comments waiting for those who may decide on them, an update waiting for those who manage the
 * settings. A failure in any part leaves that part out: the admin must always open.
 */
async function loadPerson(): Promise<{
  appearance: Appearance;
  hints: MenuHints;
  menu: { user: { name: string; email: string; photo: string | null }; nav: NavItem[] } | null;
}> {
  const plain = { appearance: DEFAULT_APPEARANCE, hints: NO_HINTS, menu: null };
  try {
    const member = await signedInMember({ allowSetup: true });
    if (!member) return { ...plain, appearance: await lookOnThisDevice() };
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
      site: general?.siteName
        ? {
            name: general.siteName,
            address: host,
            ...(await siteIconUrl(member.siteId)),
          }
        : null,
      passkeys:
        passkeyOptions(await siteBase()) !== null &&
        (await loadSignUpSettings(runner, member.siteId).catch(() => ({ passkeys: true })))
          .passkeys,
      lockAfterMinutes: await loadSecuritySettings(runner, member.siteId)
        .then((s) => (s.lockWhenAway ? s.lockMinutes : null))
        .catch(() => null),
      photos: await teamPhotos(member.siteId).catch(() => ({})),
    };
    // The menu for this person, drawn once around every screen (audit Q1); each screen still checks its own rule. Someone who
    // must still set up two-step sign-in gets it empty: only their own account is open to them.
    const menu: { user: { name: string; email: string; photo: string | null }; nav: NavItem[] } = {
      user: {
        name: member.user.name,
        email: member.user.email,
        photo: await photoOf(member.siteId, member.user.id).catch(() => null),
      },
      nav: [],
    };
    if (!member.mustSetUpTwoFactor) {
      const actor = await actorOf(member);
      // The Agency dashboard has its own heading only on a site with an active Agency key.
      const agency = await listLicences(runner, member.siteId, licencePublicKeys())
        .then((l) => agencyActive(l, host.replace(/:\d+$/, ""), new Date()))
        .catch(() => false);
      // The types the site made get their own lines (content-cakes.html).
      const types = await listContentTypes(runner, member.siteId)
        .then((all) => all.filter((t) => !t.builtIn).map((t) => ({ key: t.key, label: t.label })))
        .catch(() => []);
      // Menus the owner hid in Settings › Turn features on or off.
      const hidden = await loadHiddenMenus(runner, member.siteId).catch(() => []);
      menu.nav = navFor((c) => actor.can(c), { agency, types, hidden });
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
  // Every admin page is made per request. Said first, so the database lookups below (which make ids at random) are never
  // run while Next.js prerenders, which it reports in development as an error on the sign-in and setup pages.
  await connection();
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
          data-accent="blue"
          data-font="geist"
          data-mode={appearance.mode}
          {...(custom ? { "data-appearance": "custom" } : {})}
          data-branded={brand.name || brand.logoUrl ? "true" : "false"}
        >
          <AdminLinks />
          {menu ? (
            <RememberLook
              look={appearance.look}
              mode={appearance.mode}
              accent={appearance.accent}
            />
          ) : null}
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
