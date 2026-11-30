// The roles and their capabilities (spec 02, section 6; the Client role is spec 11, section 4): the built-in ones, and the
// roles a site makes for itself. Nobody gives away a right they do not have themselves.
import { newId, type SqlRunner } from "@oks-page/db";
import type { Actor } from "./content.js";

const CONTENT_OWN = ["content.create", "content.edit_own", "content.delete_own"];
const EDITOR = [
  ...CONTENT_OWN,
  "content.edit_any",
  "content.publish_own",
  "content.publish_any",
  "content.delete_any",
  "content.read_private",
  "content.read_members",
  "media.upload",
  "media.edit_own",
  "media.edit_any",
  "media.delete_any",
  "media.upload_svg",
  "comments.moderate",
  "menus.manage",
];

export interface DefaultRole {
  key: string;
  label: string;
  capabilities: string[];
}

export const DEFAULT_ROLES: DefaultRole[] = [
  {
    key: "administrator",
    label: "Administrator",
    // The Administrator also has every capability that a plugin adds later (the code treats the role as having all).
    capabilities: [
      ...EDITOR,
      "themes.manage",
      "plugins.manage",
      "settings.manage",
      "users.manage",
      "content_types.manage",
      "import",
      "export",
      "api_keys.manage",
    ],
  },
  { key: "editor", label: "Editor", capabilities: EDITOR },
  {
    key: "author",
    label: "Author",
    capabilities: [
      ...CONTENT_OWN,
      "content.publish_own",
      "content.read_members",
      "media.upload",
      "media.edit_own",
    ],
  },
  {
    key: "contributor",
    label: "Contributor",
    capabilities: [...CONTENT_OWN, "content.read_members"],
  },
  { key: "subscriber", label: "Subscriber", capabilities: ["content.read_members"] },
  // The person a site is handed to (spec 11, section 4): writes and edits all content and the library, but cannot publish
  // other people's work, change the design, plugins, settings or users, or delete what others wrote. A change to a page that
  // is already live goes live at once (D60); a new page waits for review.
  {
    key: "client",
    label: "Client",
    capabilities: [
      ...CONTENT_OWN,
      "content.edit_any",
      // May save a page that is already live and keep it live, without the right to publish or unpublish (D60).
      "content.edit_live",
      "content.read_members",
      "media.upload",
      "media.edit_own",
      "media.edit_any",
    ],
  },
];

/** The default roles that were added after the first sites were made. Only these are added to a site that lacks them. */
export const LATER_ROLES = ["client"];

/** Capabilities that came after a later role was made: a site's own system role of that name is given them (and nothing else). */
const ADDED_CAPABILITIES: Record<string, string[]> = { client: ["content.edit_live"] };

/**
 * Adds the default roles that came after a site was made (today: Client). It never changes a role that is there, and it never
 * brings back one of the original roles that was taken away. Safe to call any number of times; returns how many it added.
 */
export async function ensureDefaultRoles(runner: SqlRunner, siteId: string): Promise<number> {
  const have = new Set(
    (await runner.all(`select "key" from "roles" where "site_id" = ?`, [siteId])).map((r) =>
      String(r["key"]),
    ),
  );
  let added = 0;
  for (const role of DEFAULT_ROLES) {
    if (have.has(role.key) || !LATER_ROLES.includes(role.key)) continue;
    const id = newId();
    await runner.all(
      `insert into "roles" ("id", "site_id", "key", "label", "is_system", "created_at") values (?, ?, ?, ?, ?, ?)`,
      [id, siteId, role.key, role.label, true, new Date()],
    );
    for (const capability of role.capabilities)
      await runner.all(
        `insert into "role_capabilities" ("id", "role_id", "capability", "scope_type_key") values (?, ?, ?, ?)`,
        [newId(), id, capability, ""],
      );
    added += 1;
  }
  // A Client role made before it could edit live pages gets that one capability. Nothing else on a role is ever touched.
  for (const [key, capabilities] of Object.entries(ADDED_CAPABILITIES)) {
    const role = (
      await runner.all(
        `select "id" from "roles" where "site_id" = ? and "key" = ? and "is_system" = ?`,
        [siteId, key, true],
      )
    )[0];
    if (!role) continue;
    const roleId = String(role["id"]);
    const have = new Set(
      (
        await runner.all(`select "capability" from "role_capabilities" where "role_id" = ?`, [
          roleId,
        ])
      ).map((r) => String(r["capability"])),
    );
    // Only a role that still has the rest of the Client's rights is topped up: one an owner trimmed is left alone.
    const base = DEFAULT_ROLES.find((r) => r.key === key)!.capabilities.filter(
      (c) => !capabilities.includes(c),
    );
    if (!base.every((c) => have.has(c))) continue;
    for (const capability of capabilities)
      if (!have.has(capability))
        await runner.all(
          `insert into "role_capabilities" ("id", "role_id", "capability", "scope_type_key") values (?, ?, ?, ?)`,
          [newId(), roleId, capability, ""],
        );
  }
  return added;
}

// ---- what each role may do, and the site's own roles -----------------------------------------------------------------

/** One line of the Roles screen: a right in plain words, and the capabilities it stands for. */
export interface RoleRight {
  id: string;
  label: string;
  capabilities: string[];
  /** The right can be limited to one kind of content. */
  typed: boolean;
}

export const ROLE_RIGHTS: RoleRight[] = [
  {
    id: "write",
    label: "Write pages and posts",
    capabilities: ["content.create", "content.edit_own", "content.delete_own"],
    typed: true,
  },
  {
    id: "edit_any",
    label: "Edit anyone's pages and posts",
    capabilities: ["content.edit_any"],
    typed: true,
  },
  {
    id: "publish_own",
    label: "Publish their own",
    capabilities: ["content.publish_own"],
    typed: true,
  },
  {
    id: "publish_any",
    label: "Publish anyone's",
    capabilities: ["content.publish_any"],
    typed: true,
  },
  { id: "delete_any", label: "Delete anyone's", capabilities: ["content.delete_any"], typed: true },
  {
    id: "read_private",
    label: "Read private pages",
    capabilities: ["content.read_private"],
    typed: true,
  },
  {
    id: "upload",
    label: "Upload images and files",
    capabilities: ["media.upload", "media.edit_own"],
    typed: false,
  },
  { id: "comments", label: "Review comments", capabilities: ["comments.moderate"], typed: false },
  { id: "menus", label: "Edit menus", capabilities: ["menus.manage"], typed: false },
  {
    id: "manage",
    label: "Change themes, plugins, settings and users",
    capabilities: [
      "themes.manage",
      "plugins.manage",
      "settings.manage",
      "users.manage",
      "content_types.manage",
    ],
    typed: false,
  },
  {
    id: "data",
    label: "Import, export and API keys",
    capabilities: ["import", "export", "api_keys.manage"],
    typed: false,
  },
];

const ADMINISTRATOR_KEY = "administrator";
/** The order the built-in roles are shown in. */
const SHOWN_ORDER = ["administrator", "editor", "author", "contributor", "subscriber", "client"];

/** Whether a person holds a capability, for a kind of content or for all. Publishing covers editing a live page. */
const holds = (actor: Actor, capability: string, scope: string): boolean => {
  const type = scope === "" ? undefined : scope;
  return (
    actor.can(capability, type) ||
    (capability === "content.edit_live" && actor.can("content.publish_any", type))
  );
};

/** Whether this person holds every right of a role: nobody gives away, or takes away, what is beyond their own rights. */
export async function mayHandleRole(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  key: string,
): Promise<boolean> {
  const rows = await runner.all(
    `select c."capability", c."scope_type_key" from "roles" r join "role_capabilities" c on c."role_id" = r."id"
      where r."site_id" = ? and r."key" = ?`,
    [siteId, key],
  );
  return rows.every((r) =>
    holds(actor, String(r["capability"]), String(r["scope_type_key"] ?? "")),
  );
}

export interface RoleCell {
  /** Has it, has a part of it, or does not. */
  state: "yes" | "part" | "no";
  /** The kinds of content it is limited to; empty when it is not. */
  types: string[];
}

export interface RoleView {
  key: string;
  label: string;
  /** Built in: it can be copied, not changed or deleted. */
  system: boolean;
  /** The people who have it now. */
  people: number;
  /** One cell for each of `ROLE_RIGHTS`, by its id. */
  cells: Record<string, RoleCell>;
}

/** Every role of the site with what it may do, built-in ones first. */
export async function listRoleViews(runner: SqlRunner, siteId: string): Promise<RoleView[]> {
  await ensureDefaultRoles(runner, siteId);
  const roles = await runner.all(
    `select r."id", r."key", r."label", r."is_system", r."created_at",
            (select count(*) from "site_members" m where m."role_id" = r."id") as "people"
       from "roles" r where r."site_id" = ?`,
    [siteId],
  );
  const rights = await runner.all(
    `select c."role_id", c."capability", c."scope_type_key" from "role_capabilities" c
       join "roles" r on r."id" = c."role_id" where r."site_id" = ?`,
    [siteId],
  );
  const place = (key: string) => {
    const at = SHOWN_ORDER.indexOf(key);
    return at < 0 ? SHOWN_ORDER.length : at;
  };
  return roles
    .map((role) => {
      const key = String(role["key"]);
      const mine = new Map<string, string[]>();
      for (const r of rights)
        if (r["role_id"] === role["id"]) {
          const capability = String(r["capability"]);
          mine.set(capability, [
            ...(mine.get(capability) ?? []),
            String(r["scope_type_key"] ?? ""),
          ]);
        }
      const cells: Record<string, RoleCell> = {};
      for (const right of ROLE_RIGHTS) {
        const had =
          key === ADMINISTRATOR_KEY
            ? right.capabilities
            : right.capabilities.filter((c) => mine.has(c));
        const scopes = had.flatMap((c) => mine.get(c) ?? []);
        const everywhere = key === ADMINISTRATOR_KEY || scopes.includes("");
        cells[right.id] = {
          state:
            had.length === 0 ? "no" : had.length === right.capabilities.length ? "yes" : "part",
          types: everywhere ? [] : [...new Set(scopes)].sort(),
        };
      }
      return {
        key,
        label: String(role["label"]),
        system: role["is_system"] === true || Number(role["is_system"]) === 1,
        people: Number(role["people"]),
        cells,
        made: Number(
          role["created_at"] instanceof Date ? role["created_at"].getTime() : role["created_at"],
        ),
      };
    })
    .sort((a, b) => place(a.key) - place(b.key) || a.made - b.made || a.key.localeCompare(b.key))
    .map(({ made, ...view }) => {
      void made;
      return view;
    });
}

export const ROLE_NAME_MAX = 60;

export interface RoleInput {
  name?: unknown;
  /** Ids of `ROLE_RIGHTS`. */
  rights?: unknown;
  /** The one kind of content the content rights are limited to, or "" for all. */
  typeKey?: unknown;
}

export type RoleResult<T> =
  | ({ ok: true } & T)
  | {
      ok: false;
      code: "forbidden" | "invalid" | "not_found" | "conflict";
      message: string;
      field?: string;
    };

const refuse = (
  code: "forbidden" | "invalid" | "not_found" | "conflict",
  message: string,
  field?: string,
) => ({ ok: false, code, message, ...(field ? { field } : {}) }) as const;

/** What a role is to hold, checked against what the person making it holds. */
async function wanted(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  input: RoleInput,
  self: string,
): Promise<RoleResult<{ name: string; rows: [string, string][] }>> {
  const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  if (!name) return refuse("invalid", "Give the role a name.", "name");
  if (Array.from(name).length > ROLE_NAME_MAX)
    return refuse("invalid", `The name can be at most ${ROLE_NAME_MAX} characters.`, "name");
  const taken = await runner.all(
    `select 1 as "found" from "roles" where "site_id" = ? and lower("label") = lower(?) and "key" <> ?`,
    [siteId, name, self],
  );
  if (taken.length > 0)
    return refuse("conflict", "A role with this name is there already.", "name");
  const ids = Array.isArray(input.rights) ? [...new Set(input.rights)] : null;
  const chosen = ids?.map((id) => ROLE_RIGHTS.find((r) => r.id === id));
  if (!chosen || chosen.some((r) => !r))
    return refuse("invalid", "Choose what the role may do from the list.", "rights");
  const typeKey = typeof input.typeKey === "string" ? input.typeKey : "";
  if (typeKey && typeKey !== "page" && typeKey !== "post") {
    const known = await runner.all(
      `select 1 as "found" from "content_types" where "site_id" = ? and "key" = ?`,
      [siteId, typeKey],
    );
    if (known.length === 0) return refuse("invalid", "Choose a kind of content.", "typeKey");
  }
  // Every role can read what is for members.
  const rows: [string, string][] = [["content.read_members", ""]];
  for (const right of chosen as RoleRight[])
    for (const capability of right.capabilities)
      rows.push([capability, right.typed ? typeKey : ""]);
  if (rows.some(([capability, scope]) => !holds(actor, capability, scope)))
    return refuse("forbidden", "You cannot give a right you do not have yourself.", "rights");
  return { ok: true, name, rows };
}

async function record(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  action: string,
  key: string,
  detail: unknown,
) {
  await runner.all(
    `insert into "audit_log" ("id", "site_id", "actor_type", "actor_id", "action", "target_type", "target_id", "detail", "created_at")
     values (?, ?, 'user', ?, ?, 'role', ?, ?, ?)`,
    [newId(), siteId, actor.userId, action, key, JSON.stringify(detail), new Date()],
  );
}

const setRights = async (runner: SqlRunner, roleId: string, rows: [string, string][]) => {
  await runner.all(`delete from "role_capabilities" where "role_id" = ?`, [roleId]);
  for (const [capability, scope] of rows)
    await runner.all(
      `insert into "role_capabilities" ("id", "role_id", "capability", "scope_type_key") values (?, ?, ?, ?)`,
      [newId(), roleId, capability, scope],
    );
};

/** A role of the site's own. Only people who manage users, and only with rights they have. */
export async function createRole(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  input: RoleInput,
): Promise<RoleResult<{ key: string }>> {
  if (!actor.can("users.manage")) return refuse("forbidden", "You may not make roles.");
  const checked = await wanted(runner, actor, siteId, input, "");
  if (!checked.ok) return checked;
  const id = newId();
  const key = `custom-${id.slice(-10).toLowerCase()}`;
  await runner.transaction(async (tx) => {
    await tx.all(
      `insert into "roles" ("id", "site_id", "key", "label", "is_system", "created_at") values (?, ?, ?, ?, ?, ?)`,
      [id, siteId, key, checked.name, false, new Date()],
    );
    await setRights(tx, id, checked.rows);
    await record(tx, actor, siteId, "role.create", key, {
      name: checked.name,
      rights: checked.rows,
    });
  });
  return { ok: true, key };
}

async function ownRole(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  key: string,
): Promise<RoleResult<{ id: string }>> {
  if (!actor.can("users.manage")) return refuse("forbidden", "You may not change roles.");
  const role = (
    await runner.all(`select "id", "is_system" from "roles" where "site_id" = ? and "key" = ?`, [
      siteId,
      key,
    ])
  )[0];
  if (!role) return refuse("not_found", "This role does not exist.");
  if (role["is_system"] === true || Number(role["is_system"]) === 1)
    return refuse("conflict", "A built-in role cannot be changed. Make a copy of it.");
  if (!(await mayHandleRole(runner, actor, siteId, key)))
    return refuse("forbidden", "This role has rights you do not have yourself.");
  return { ok: true, id: String(role["id"]) };
}

/** Changes a role of the site's own: its people have the new rights from their next request. */
export async function updateRole(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  key: string,
  input: RoleInput,
): Promise<RoleResult<{ key: string }>> {
  const role = await ownRole(runner, actor, siteId, key);
  if (!role.ok) return role;
  const checked = await wanted(runner, actor, siteId, input, key);
  if (!checked.ok) return checked;
  await runner.transaction(async (tx) => {
    await tx.all(`update "roles" set "label" = ? where "id" = ?`, [checked.name, role.id]);
    await setRights(tx, role.id, checked.rows);
    await record(tx, actor, siteId, "role.update", key, {
      name: checked.name,
      rights: checked.rows,
    });
  });
  return { ok: true, key };
}

/** Deletes a role of the site's own that nobody has and no waiting invitation names. */
export async function deleteRole(
  runner: SqlRunner,
  actor: Actor,
  siteId: string,
  key: string,
  invited: string[] = [],
): Promise<RoleResult<Record<never, never>>> {
  const role = await ownRole(runner, actor, siteId, key);
  if (!role.ok) return role;
  const people = await runner.all(
    `select 1 as "found" from "site_members" where "role_id" = ? limit 1`,
    [role.id],
  );
  if (people.length > 0)
    return refuse("conflict", "Give the people who have it another role first.");
  if (invited.includes(key))
    return refuse("conflict", "An invitation is waiting for this role. Cancel it first.");
  await runner.transaction(async (tx) => {
    await tx.all(`delete from "role_capabilities" where "role_id" = ?`, [role.id]);
    await tx.all(`delete from "roles" where "id" = ?`, [role.id]);
    await record(tx, actor, siteId, "role.delete", key, {});
  });
  return { ok: true };
}
