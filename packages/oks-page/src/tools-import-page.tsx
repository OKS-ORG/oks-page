// Tools > Import and export, for a signed-in member who may manage the site. It has no route file of its
// own: sites installed before it answer it through their catch-all admin page (admin-missing-page), so an update needs
// no new file.
import { isSetupDone } from "@oks-page/core";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { navFor } from "./admin-nav";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { ImportExportScreen } from "./import-export-screen";

export async function ImportExportPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  // As the other tools: for those who manage the site. (Pages and posts can also be imported from their lists.)
  if (!actor.can("settings.manage")) redirect("/admin");
  const mayExport = actor.can("export");
  const mayReplace = actor.can("import");
  const mayAdd = actor.can("content.create", "page") || actor.can("content.create", "post");
  return (
    <AdminFrame
      nav={navFor((c) => actor.can(c))}
      user={member.user}
      product={process.env["OKS_PRODUCT"] ?? ""}
      version={process.env["OKS_VERSION"] ?? ""}
      selectedKey="import"
      title="Import and export"
      subtitle="Bring content in from another site, or take a full copy of this one."
      breadcrumbs={[{ label: "Tools" }, { label: "Import and export" }]}
    >
      <title>Import and export</title>
      <ImportExportScreen mayExport={mayExport} mayReplace={mayReplace} mayAdd={mayAdd} />
    </AdminFrame>
  );
}
