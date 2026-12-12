// /admin/menus: Themes › Menus as the approved board (themes-menus.html): every menu as a chip, the chosen one with
// its items, and what can be added to it. ?menu=<key> chooses the menu (?place= is the older name of the same).
import {
  isSetupDone,
  listMenus,
  listThemes,
  loadGeneralSettings,
  loadMenu,
  loadMenuChoices,
  MENU_PLACES,
} from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { MenusScreen } from "./menus-screen";

export const metadata: Metadata = { title: "Menus", robots: { index: false } };

export default async function MenusPage({
  searchParams,
}: {
  searchParams: Promise<{ menu?: string; place?: string }>;
}) {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("menus.manage")) redirect("/admin");
  const asked = await searchParams;
  const runner = getRunner();
  const menus = await listMenus(runner, member.siteId);
  const key = menus.find((m) => m.key === (asked.menu ?? asked.place))?.key ?? menus[0]?.key;
  const menu = key ? await loadMenu(runner, member.siteId, key) : null;
  const choices = await loadMenuChoices(runner, member.siteId);
  const theme = (await listThemes(runner, member.siteId)).find((t) => t.isActive);
  const { siteName } = await loadGeneralSettings(runner, member.siteId);
  return (
    <AdminFrame title="Menus" breadcrumbs={[{ label: "Themes" }, { label: "Menus" }]} ownHead>
      <MenusScreen
        key={key ?? "none"}
        menus={menus}
        menu={menu}
        choices={choices}
        places={MENU_PLACES.map((p) => ({ key: p.key, where: p.where, shows: p.shows }))}
        themeName={theme?.name ?? "the built-in theme"}
        siteName={siteName || "Your site"}
      />
    </AdminFrame>
  );
}
