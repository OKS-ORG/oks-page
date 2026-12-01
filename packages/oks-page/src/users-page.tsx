// /admin/users: the people of the site, their roles and the waiting invitations, for a signed-in member who may manage users.
import {
  emailWorks,
  isSetupDone,
  listInvitations,
  listMemberEntries,
  listContentTypes,
  listMembers,
  listRoles,
  listRoleViews,
  loadGeneralSettings,
  ROLE_RIGHTS,
} from "@oks-page/core";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { AdminFrame } from "./admin-frame";
import { navFor } from "./admin-nav";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { PersonScreen } from "./person-screen";
import { RoleForm } from "./role-form";
import { RolesScreen } from "./roles-screen";
import { UsersScreen } from "./users-screen";

export const metadata: Metadata = { title: "People", robots: { index: false } };

export default async function UsersPage({
  searchParams,
}: {
  /**
   * `person` opens one person's own page, `view=roles` the roles, and with it `role` one role's page ("new" for a new one,
   * `from` the role it starts from). All are parts of this screen, so installed sites need no new route.
   */
  searchParams?: Promise<{ person?: string; view?: string; role?: string; from?: string }>;
}) {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("users.manage")) redirect("/admin");
  const runner = getRunner();
  const [members, roles, invitations, general] = await Promise.all([
    listMembers(runner, member.siteId),
    listRoles(runner, member.siteId),
    listInvitations(runner, member.siteId),
    loadGeneralSettings(runner, member.siteId),
  ]);
  const query = (await searchParams) ?? {};
  const wanted = query.person;
  const person = wanted ? members.find((m) => m.userId === wanted) : undefined;
  if (wanted && !person) redirect("/admin/users");
  const frame = {
    nav: navFor((c) => actor.can(c)),
    user: member.user,
    product: process.env["OKS_PRODUCT"] ?? "",
    version: process.env["OKS_VERSION"] ?? "",
    selectedKey: "users",
    ownHead: true,
  };
  if (query.view === "roles") {
    const views = await listRoleViews(runner, member.siteId);
    const types = [
      { key: "page", label: "Pages" },
      { key: "post", label: "Posts" },
      ...(await listContentTypes(runner, member.siteId))
        .filter((t) => t.key !== "page" && t.key !== "post")
        .map((t) => ({ key: t.key, label: t.label })),
    ];
    const editing = views.find((r) => r.key === query.role && !r.system);
    if (query.role && query.role !== "new" && !editing) redirect("/admin/users?view=roles");
    const name = editing ? editing.label : "New role";
    return (
      <AdminFrame
        {...frame}
        title={query.role ? name : "Roles"}
        breadcrumbs={[
          { label: "People", href: "/admin/users" },
          ...(query.role
            ? [{ label: "Roles", href: "/admin/users?view=roles" }, { label: name }]
            : [{ label: "Roles" }]),
        ]}
      >
        {query.role ? (
          <RoleForm
            key={query.role + (query.from ?? "")}
            rights={ROLE_RIGHTS}
            roles={views}
            types={types}
            {...(editing ? { editing } : {})}
            copied={views.some((r) => r.key === query.from) ? String(query.from) : ""}
          />
        ) : (
          <RolesScreen rights={ROLE_RIGHTS} roles={views} types={types} />
        )}
      </AdminFrame>
    );
  }
  if (person)
    return (
      <AdminFrame
        {...frame}
        title={person.name}
        breadcrumbs={[{ label: "People", href: "/admin/users" }, { label: person.name }]}
      >
        <PersonScreen
          key={person.userId}
          you={person.userId === member.user.id}
          person={person}
          roles={roles}
          entries={await listMemberEntries(runner, member.siteId, person.userId)}
          timeZone={general.timeZone}
        />
      </AdminFrame>
    );
  return (
    <AdminFrame {...frame} title="People" breadcrumbs={[{ label: "People" }]}>
      <UsersScreen
        you={member.user.id}
        members={members}
        roles={roles}
        invitations={invitations}
        timeZone={general.timeZone}
        emailWorks={await emailWorks(getRunner(), member.siteId)}
      />
    </AdminFrame>
  );
}
