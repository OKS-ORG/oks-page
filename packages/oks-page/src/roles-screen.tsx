"use client";
// The Roles screen (its board): a table of what each role may do. A role's name opens it: a built-in role to be copied,
// a role of the site's own to be changed.
import { ScreenHead } from "@oks-page/admin";
import type { RoleRight, RoleView } from "@oks-page/core";
import { Button, Card, Table, type TableColumn } from "oks-ui";
import { cellWords, peopleLine } from "./role-words";

type Row = RoleRight & Record<string, unknown>;

export const roleAddress = (role: RoleView): string =>
  role.system
    ? `/admin/users?view=roles&role=new&from=${encodeURIComponent(role.key)}`
    : `/admin/users?view=roles&role=${encodeURIComponent(role.key)}`;

export function RolesScreen({
  rights,
  roles,
  types,
}: {
  rights: RoleRight[];
  roles: RoleView[];
  types: { key: string; label: string }[];
}) {
  const columns: TableColumn<Row>[] = [
    { key: "label", header: "Can" },
    ...roles.map((role): TableColumn<Row> => ({
      key: role.key,
      align: "center",
      header: (
        <span className="oks-role-head">
          <a
            href={roleAddress(role)}
            aria-label={
              role.system ? `Copy the role ${role.label}` : `Change the role ${role.label}`
            }
          >
            {role.label}
          </a>
          <span>{peopleLine(role.people, role.system)}</span>
        </span>
      ),
      render: (row) => {
        const words = cellWords(role.cells[row.id]!, types);
        return words.shown === words.read ? (
          words.shown
        ) : (
          <>
            <span aria-hidden="true" data-has={role.cells[row.id]!.state}>
              {words.shown}
            </span>
            <span className="oks-sr-only">{words.read}</span>
          </>
        );
      },
    })),
  ];
  return (
    <div className="oks-people">
      <ScreenHead
        title="Roles"
        subtitle="What each role may do. Built-in roles can be copied but not deleted."
        actions={
          <>
            <Button variant="bordered" href="/admin/users">
              Back to Users
            </Button>
            <Button color="primary" href="/admin/users?view=roles&role=new">
              New role
            </Button>
          </>
        }
      />
      <Card className="oks-list oks-roles">
        <div className="oks-list-scroll">
          <Table
            aria-label="What each role may do"
            removeWrapper
            columns={columns}
            rows={rights as Row[]}
            getRowKey={(row) => row.id}
          />
        </div>
      </Card>
      <p className="oks-list-path">
        Press a role&apos;s name to copy it, or to change one of your own. The last administrator
        can never be removed or lose this role.
      </p>
    </div>
  );
}
