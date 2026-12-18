"use client";
// The Roles screen (users-roles.html): a card for each role (who has it, what it is for), a card to make a new one, and a
// table of what each role can do, grouped as the New role page groups the rights. Pressing a built-in role shows its
// column in the table (on a phone the table shows one role at a time); a role of the site's own opens to be changed.
import { ScreenHead, useFrame } from "@oks-page/admin";
import type { RoleRight, RoleView } from "@oks-page/core";
import { Button, Card, Chip, SelectField, Table, type TableColumn } from "oks-ui";
import { PersonAvatar } from "./person-face";
import { useState } from "react";
import { personColour, roleColour, roleShort } from "./people-words";
import {
  cellWords,
  ownRoleLine,
  peopleLine,
  RIGHT_GROUPS,
  rightWords,
  type RightGroup,
} from "./role-words";

const ICONS = {
  shield: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
  pencil: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  plus: "M12 5v14M5 12h14",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  yes: "M5 12l5 5 9-10",
  no: "M7 12h10",
};

function Icon({ d, className = "oks-l-svg" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} focusable="false" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Where a role of the site's own is changed. */
export const roleAddress = (role: RoleView): string =>
  `/admin/users?view=roles&role=${encodeURIComponent(role.key)}`;

/** The people shown on a role's card. */
export interface RolePerson {
  userId: string;
  name: string;
  roleKey: string;
}

type Row =
  | { kind: "group"; id: string; group: RightGroup; label: string }
  | { kind: "right"; id: string; right: RoleRight; label: string };

const FACES = 3;

export function RolesScreen({
  rights,
  roles,
  types,
  people,
}: {
  rights: RoleRight[];
  roles: RoleView[];
  types: { key: string; label: string }[];
  people: RolePerson[];
}) {
  const phone = Boolean(useFrame()?.phone);
  // The column shown on a phone and marked on a computer: the editor's, as the board, or the first role.
  const [chosen, setChosen] = useState(
    (roles.find((r) => r.key === "editor") ?? roles[0])?.key ?? "",
  );

  const yesLabels = (role: RoleView) =>
    rights.filter((r) => role.cells[r.id]?.state !== "no").map((r) => rightWords(r).label);
  const line = (role: RoleView) =>
    role.system ? roleShort(role.key) : ownRoleLine(yesLabels(role));

  // The table's rows: each group's name, then its rights in the boards' order.
  const ordered = [...rights].sort((a, b) => rightWords(a).order - rightWords(b).order);
  const rows: Row[] = RIGHT_GROUPS.flatMap((g) => {
    const mine = ordered.filter((r) => rightWords(r).group === g.key);
    return mine.length === 0
      ? []
      : [
          { kind: "group" as const, id: `group-${g.key}`, group: g.key, label: g.label },
          ...mine.map((right) => ({
            kind: "right" as const,
            id: right.id,
            right,
            label: rightWords(right).label,
          })),
        ];
  });

  const cell = (role: RoleView, row: Row) => {
    if (row.kind === "group") return null;
    const has = role.cells[row.right.id] ?? { state: "no" as const, types: [] };
    const words = cellWords(has, types);
    if (has.state === "no")
      return (
        <span className="oks-rl-cell" data-has="no">
          <Icon d={ICONS.no} />
          <span className="oks-sr-only">{words.read}</span>
        </span>
      );
    if (words.shown === "✓")
      return (
        <span className="oks-rl-cell" data-has="yes">
          <Icon d={ICONS.yes} />
          <span className="oks-sr-only">{words.read}</span>
        </span>
      );
    return (
      <Chip size="sm" variant="soft" color="primary" className="oks-rl-part">
        {words.shown}
      </Chip>
    );
  };

  const shownRoles = phone ? roles.filter((r) => r.key === chosen) : roles;
  const columns: TableColumn<Row>[] = [
    {
      key: "label",
      header: "",
      ariaLabel: "What they can do",
      render: (row) =>
        row.kind === "group" ? (
          <span className="oks-rl-group">{row.label}</span>
        ) : (
          <span className="oks-rl-right">{row.label}</span>
        ),
    },
    ...shownRoles.map((role): TableColumn<Row> => ({
      key: role.key,
      header: role.label,
      align: "center",
      ...(role.key === chosen ? { headerClassName: "oks-rl-on", cellClassName: "oks-rl-on" } : {}),
      render: (row) => cell(role, row),
    })),
  ];

  /** The table as a spreadsheet file (CSV), made in the browser. */
  function download() {
    const quote = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [
      ["", ...roles.map((r) => r.label)],
      ...rows
        .filter((row): row is Extract<Row, { kind: "right" }> => row.kind === "right")
        .map((row) => [
          row.label,
          ...roles.map((role) => {
            const has = role.cells[row.right.id] ?? { state: "no" as const, types: [] };
            return cellWords(has, types).read;
          }),
        ]),
    ].map((l) => l.map(quote).join(","));
    const url = URL.createObjectURL(new Blob([lines.join("\r\n") + "\r\n"], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "roles.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="oks-people oks-rl">
      <ScreenHead
        title="Roles"
        subtitle="A role decides what someone can see and change. Everyone has exactly one role."
        actions={
          <Button
            color="primary"
            href="/admin/users?view=roles&role=new"
            startContent={<Icon d={ICONS.plus} />}
          >
            New role
          </Button>
        }
      />
      <ul className="oks-rl-cards" aria-label="The roles">
        {roles.map((role) => {
          const theirs = people.filter((p) => p.roleKey === role.key);
          return (
            <li key={role.key}>
              <Card
                as="article"
                className="oks-rl-card"
                data-chosen={role.key === chosen ? "" : undefined}
                aria-labelledby={`rl-${role.key}`}
              >
                <div className="oks-rl-top">
                  <span
                    className="oks-rl-mark"
                    data-tone={role.system ? roleColour(role.key) : "secondary"}
                  >
                    <Icon d={ICONS.shield} />
                  </span>
                  <span className="oks-rl-who">
                    <h2 id={`rl-${role.key}`}>
                      {role.system ? (
                        <Button
                          variant="link"
                          className="oks-rl-press"
                          aria-pressed={role.key === chosen}
                          onPress={() => setChosen(role.key)}
                        >
                          {role.label}
                        </Button>
                      ) : (
                        <a
                          className="oks-rl-press"
                          href={roleAddress(role)}
                          aria-label={`Change the role ${role.label}`}
                        >
                          {role.label}
                        </a>
                      )}
                    </h2>
                    <span className="oks-rl-count">{peopleLine(role.people)}</span>
                  </span>
                  {role.system ? (
                    <Chip size="sm" variant="soft" startContent={<Icon d={ICONS.lock} />}>
                      Built in
                    </Chip>
                  ) : (
                    <Chip
                      size="sm"
                      variant="soft"
                      color="secondary"
                      startContent={<Icon d={ICONS.pencil} />}
                    >
                      Your role
                    </Chip>
                  )}
                </div>
                <p className="oks-rl-line">{line(role)}</p>
                {theirs.length > 0 ? (
                  <span className="oks-rl-faces" aria-label={theirs.map((p) => p.name).join(", ")}>
                    {theirs.slice(0, FACES).map((p) => (
                      <PersonAvatar
                        key={p.userId}
                        personId={p.userId}
                        size="sm"
                        color={personColour(p.name)}
                        colorDepth={100}
                        name={p.name || "?"}
                        aria-hidden="true"
                      />
                    ))}
                    {theirs.length > FACES ? (
                      <span className="oks-rl-more" aria-hidden="true">
                        +{theirs.length - FACES}
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </Card>
            </li>
          );
        })}
        <li>
          <a className="oks-rl-new" href="/admin/users?view=roles&role=new">
            <span className="oks-rl-new-mark" aria-hidden="true">
              <Icon d={ICONS.plus} />
            </span>
            <b>New role</b>
            <span>Pick exactly what someone can do</span>
          </a>
        </li>
      </ul>
      <Card as="section" aria-labelledby="rl-table" className="oks-rl-table-card">
        <div className="oks-rl-table-head">
          <div>
            <h2 id="rl-table">What each role can do</h2>
            <p>Built-in roles can&apos;t be changed. Make your own role for anything in between.</p>
          </div>
          {phone ? null : (
            <Button
              size="sm"
              variant="bordered"
              startContent={<Icon d={ICONS.download} />}
              onPress={download}
            >
              Download
            </Button>
          )}
        </div>
        {phone ? (
          <SelectField
            native
            className="oks-rl-showing"
            label="Showing"
            labelPlacement="left"
            placeholderOption={null}
            value={chosen}
            onChange={(value) => setChosen(String(value))}
            options={roles.map((r) => ({ value: r.key, label: r.label }))}
          />
        ) : null}
        <div className="oks-list-scroll oks-rl-scroll">
          <Table
            aria-label="What each role may do"
            removeWrapper
            columns={columns}
            rows={rows}
            getRowKey={(row) => row.id}
          />
        </div>
        <div className="oks-rl-key">
          <span>
            <span className="oks-rl-cell" data-has="yes">
              <Icon d={ICONS.yes} />
            </span>
            Can do it
          </span>
          <span>
            <Chip size="sm" variant="soft" color="primary" className="oks-rl-part">
              Posts only
            </Chip>
            Only some of it
          </span>
          <span>
            <span className="oks-rl-cell" data-has="no">
              <Icon d={ICONS.no} />
            </span>
            Can&apos;t
          </span>
        </div>
      </Card>
    </div>
  );
}
