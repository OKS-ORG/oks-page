// The server side of the list screens: only a signed-in member who may edit this kind of content sees them.
import {
  isSetupDone,
  listEntries,
  listTrash,
  loadGeneralSettings,
  pendingCommentCount,
} from "@oks-page/core";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { navFor } from "./admin-nav";
import { signedInMember } from "./admin-session";
import { ContentList } from "./content-list";
import { libraryPictures } from "./data/entries";
import { getRunner } from "./db";

export interface ContentKind {
  type: string;
  segment: string;
  singular: string;
  title: string;
}

export async function ContentListPage({
  kind,
  searchParams,
}: {
  kind: ContentKind;
  searchParams?: Promise<{ view?: string }>;
}) {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  const entries = await listEntries(getRunner(), actor, member.siteId, kind.type);
  const trashed = await listTrash(getRunner(), actor, member.siteId, kind.type);
  const view = (await searchParams)?.view === "trash" ? "trash" : "all";
  const { timeZone } = await loadGeneralSettings(getRunner(), member.siteId);
  const found = await libraryPictures(entries.map((e) => e.picture));
  const pictures = Object.fromEntries([...found].map(([id, picture]) => [id, picture.url]));
  // Comments are on posts: the posts' own screen says how many wait, to those who may decide on them.
  const waiting =
    kind.type === "post" && actor.can("comments.moderate")
      ? await pendingCommentCount(getRunner(), member.siteId)
      : 0;
  return (
    <AdminFrame
      nav={navFor((c) => actor.can(c))}
      user={member.user}
      product={process.env["OKS_PRODUCT"] ?? ""}
      version={process.env["OKS_VERSION"] ?? ""}
      selectedKey={kind.segment.startsWith("content/") ? "content" : kind.segment}
      title={kind.title}
      ownHead
      breadcrumbs={[{ label: kind.title }]}
    >
      <ContentList
        title={kind.title}
        type={kind.type}
        segment={kind.segment}
        singular={kind.singular}
        entries={entries}
        trashed={trashed}
        view={view}
        canAdd={actor.can("content.create", kind.type)}
        timeZone={timeZone}
        pictures={pictures}
        waiting={waiting}
        canManageTerms={kind.type === "post" && actor.can("content.publish_any")}
      />
    </AdminFrame>
  );
}
