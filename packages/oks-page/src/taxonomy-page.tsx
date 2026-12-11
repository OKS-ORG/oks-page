// Categories or Tags, for a signed-in member who may edit all content.
import { ensureDefaultTaxonomies, isSetupDone, loadTaxonomy } from "@oks-page/core";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { TaxonomyScreen } from "./taxonomy-screen";

export async function TaxonomyPage({ taxonomyKey }: { taxonomyKey: "category" | "tag" }) {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("content.edit_any")) redirect("/admin");
  await ensureDefaultTaxonomies(getRunner(), member.siteId);
  const taxonomy = await loadTaxonomy(getRunner(), member.siteId, taxonomyKey);
  if (!taxonomy) notFound();
  // The other list too, for the count on its tab.
  const other = await loadTaxonomy(
    getRunner(),
    member.siteId,
    taxonomyKey === "category" ? "tag" : "category",
  );
  const sizes = {
    [taxonomyKey]: taxonomy.terms.length,
    [other?.key ?? "x"]: other?.terms.length ?? 0,
  };
  return (
    <AdminFrame
      title="Categories and tags"
      breadcrumbs={[{ label: "Posts", href: "/admin/posts" }, { label: "Categories and tags" }]}
      ownHead
    >
      <TaxonomyScreen
        taxonomy={taxonomy}
        counts={{ category: sizes["category"] ?? 0, tag: sizes["tag"] ?? 0 }}
      />
    </AdminFrame>
  );
}
