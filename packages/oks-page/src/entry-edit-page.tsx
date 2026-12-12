// /admin/pages/[id] and /admin/posts/[id]: the edit screen. Anyone who may not edit this entry is sent back to the list.
import { pluginBlockTypes } from "./plugin-blocks";
import {
  insertableSections,
  isSetupDone,
  listContentTypes,
  loadForEdit,
  loadGeneralSettings,
  loadMenu,
  loadScreenSizes,
  MENU_PLACES,
  type MenuItem,
  loadWritingSettings,
} from "@oks-page/core";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { EntryEditScreen, type EntryEditScreenProps } from "./entry-edit-screen";

export const metadata: Metadata = { title: "Edit", robots: { index: false } };

/** The host of the site's address ("mysite.com"), or "" when none is set. */
function siteHost(): string {
  try {
    return new URL(process.env["OKS_SITE_URL"] ?? "").host;
  } catch {
    return "";
  }
}

export default async function EntryEditPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  const { id } = await params;
  const loaded = await loadForEdit(getRunner(), actor, member.siteId, id);
  if (!loaded.ok) {
    if (loaded.code === "not_found") notFound();
    redirect("/admin");
  }
  const { entry } = loaded;
  const { timeZone, siteName } = await loadGeneralSettings(getRunner(), member.siteId);
  const authorRows = await getRunner().all(`select "name" from "users" where "id" = ?`, [
    entry.authorId,
  ]);
  const author = authorRows[0] ? String(authorRows[0]["name"] ?? "") : "";
  const savedSections = await insertableSections(getRunner(), member.siteId);
  const screens = await loadScreenSizes(getRunner(), member.siteId);
  const pluginBlocks = (await pluginBlockTypes(getRunner(), member.siteId)).map(
    ({ type, label, fields, presets }) => ({ type, label, fields, presets }),
  );
  const typeInfo = (await listContentTypes(getRunner(), member.siteId)).find(
    (t) => t.key === entry.type,
  );
  const custom = entry.type !== "post" && entry.type !== "page";
  const segment = entry.type === "post" ? "posts" : custom ? `content/${entry.type}` : "pages";
  const listLabel =
    entry.type === "post" ? "Posts" : custom ? (typeInfo?.label ?? entry.type) : "Pages";
  // The menus that link to this page, for the panel's read-only Menus line (menus are changed in Menus).
  const linksHere = (items: MenuItem[]): boolean =>
    items.some((i) => (i.kind === "entry" && i.entryId === entry.id) || linksHere(i.children));
  const menus: string[] = [];
  for (const place of MENU_PLACES) {
    const menu = await loadMenu(getRunner(), member.siteId, place.key);
    if (linksHere(menu.items)) menus.push(menu.label);
  }
  const canPublish =
    actor.can("content.publish_any", entry.type) ||
    (actor.can("content.publish_own", entry.type) && entry.authorId === actor.userId);
  return (
    <AdminFrame
      title={`Edit: ${entry.title}`}
      breadcrumbs={[{ label: listLabel, href: `/admin/${segment}` }, { label: entry.title }]}
      rail
      ownBar
    >
      <EntryEditScreen
        id={entry.id}
        title={entry.title}
        slugPart={entry.slugPart}
        prefix={entry.prefix}
        status={entry.status}
        scheduledAt={entry.scheduledAt}
        publishedAt={entry.publishedAt}
        menus={menus}
        revision={entry.revision}
        updatedAt={entry.updatedAt}
        listLabel={listLabel}
        siteHost={siteHost()}
        siteName={siteName}
        author={author || null}
        checkAccessibility={
          (await loadWritingSettings(getRunner(), member.siteId)).checkAccessibility
        }
        me={member.user.name}
        // The stored blocks passed the block checks; oks-ui's own type is stricter than the checks' type.
        blocks={entry.blocks as unknown as EntryEditScreenProps["blocks"]}
        savedSections={savedSections}
        canPublish={canPublish}
        liveEdit={
          !canPublish && entry.status === "published" && actor.can("content.edit_live", entry.type)
        }
        canTrash={
          actor.can("content.delete_any", entry.type) ||
          (actor.can("content.delete_own", entry.type) && entry.authorId === actor.userId)
        }
        showTerms={entry.type === "post"}
        editor={entry.editor}
        canLock={actor.can("themes.manage")}
        screens={screens}
        pluginBlocks={pluginBlocks}
        timeZone={timeZone}
        listHref={`/admin/${segment}`}
        fieldDefs={entry.fieldDefs}
        fieldValues={entry.fieldValues}
      />
    </AdminFrame>
  );
}
