"use client";
// New role, and a role of the site's own being changed (users-new-role.html): its name and the role it starts from; what it
// can do as switches in three groups (the content rights for all content or for one kind); and beside it the role as it
// will be, what it can and cannot do. The server checks everything again, and nobody gives a right they do not have.
import { Modal, ScreenHead } from "@oks-page/admin";
import type { RoleRight, RoleView } from "@oks-page/core";
import {
  Alert,
  Button,
  Card,
  Chip,
  SegmentedControl,
  SelectField,
  SwitchField,
  TextField,
} from "oks-ui";
import { useState, type FormEvent } from "react";
import { adminMove } from "./admin-navigation";
import { request } from "./admin-request";
import {
  kindName,
  peopleLine,
  RIGHT_GROUPS,
  rightWords,
  startLine,
  type RightGroup,
} from "./role-words";

const ICONS: Record<RightGroup | "check" | "info" | "yes" | "no", string> = {
  content: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5",
  media: "M4 5h16v14H4zM4 15l4-4 5 5 3-3 4 4M15 9h.01",
  website:
    "M12 21a9 9 0 1 1 0-18c5 0 9 3.6 9 8 0 2.5-2 4-4.5 4H15a2 2 0 0 0-1.5 3.3A1.8 1.8 0 0 1 12 21zM7.5 11h.01M10 7.5h.01M14 7.5h.01",
  check: "M5 12l5 5 9-10",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01",
  yes: "M5 12l5 5 9-10",
  no: "M7 12h10",
};

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="oks-l-svg" focusable="false" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** The built-in roles a new one may start from, as the board offers them. */
const STARTS = ["author", "editor", "client"];

/** What a role has, as the form turns it on: the rights it has in full, and the one kind of content they are limited to. */
const from = (role: RoleView | undefined) => ({
  rights: role
    ? Object.entries(role.cells)
        .filter(([, cell]) => cell.state === "yes")
        .map(([id]) => id)
    : [],
  typeKey: role ? (Object.values(role.cells).flatMap((c) => c.types)[0] ?? "") : "",
});

export function RoleForm({
  rights,
  roles,
  types,
  editing,
  copied,
}: {
  rights: RoleRight[];
  roles: RoleView[];
  /** Every kind of content, pages and posts included. */
  types: { key: string; label: string }[];
  /** The role being changed; left out for a new one. */
  editing?: RoleView;
  /** The key of the role a new one starts from, or "". */
  copied: string;
}) {
  const start = editing ?? roles.find((r) => r.key === copied);
  const [name, setName] = useState(editing?.label ?? "");
  const [base, setBase] = useState(copied);
  const [chosen, setChosen] = useState(from(start).rights);
  const [typeKey, setTypeKey] = useState(from(start).typeKey);
  const [problem, setProblem] = useState<string | null>(null);
  const [nameProblem, setNameProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function send(body: unknown): Promise<boolean> {
    setProblem(null);
    setNameProblem(null);
    setBusy(true);
    const answer = await request("/api/admin/users", {
      json: body,
      fallback: "It did not work. Try again.",
    });
    if (answer.ok) return true;
    const field = (answer.body as { error?: { field?: unknown } } | null)?.error?.field;
    if (field === "name") setNameProblem(answer.message);
    else setProblem(answer.message);
    setBusy(false);
    return false;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const role = { ...(editing ? { key: editing.key } : {}), name, rights: chosen, typeKey };
    if (await send({ role })) adminMove("/admin/users?view=roles");
  }

  function startFrom(key: string) {
    setBase(key);
    const next = from(roles.find((r) => r.key === key));
    setChosen(next.rights);
    setTypeKey(next.typeKey);
  }

  const baseRole = roles.find((r) => r.key === base);
  const baseRights = from(baseRole).rights;
  const added = chosen.filter((id) => !baseRights.includes(id)).length;
  const removed = baseRights.filter((id) => !chosen.includes(id)).length;
  const starts = [
    ...STARTS.flatMap((key) => roles.filter((r) => r.system && r.key === key)),
    // A role to copy that the board does not offer (one of the site's own, say) is offered too.
    ...(copied && !STARTS.includes(copied) && baseRole && base === copied ? [baseRole] : []),
  ];

  const ordered = [...rights].sort((a, b) => rightWords(a).order - rightWords(b).order);
  const on = ordered.filter((r) => chosen.includes(r.id));
  const off = ordered.filter((r) => !chosen.includes(r.id));
  const onlyPagesAndPosts = types.every((t) => t.key === "page" || t.key === "post");
  const shownName = name.trim() || (editing ? editing.label : "New role");

  return (
    <div className="oks-people oks-rf">
      <ScreenHead
        title={editing ? editing.label : "New role"}
        subtitle={
          editing
            ? "A role of your own. Its people have the new rights from their next click."
            : "Choose what people with this role may do. You can change it later."
        }
        actions={
          <>
            <Button variant="bordered" href="/admin/users?view=roles" className="oks-rf-cancel">
              Cancel
            </Button>
            <Button
              type="submit"
              form="oks-role-form"
              color="primary"
              startContent={<Icon d={ICONS.check} />}
              isDisabled={busy}
            >
              {editing ? "Save changes" : "Create role"}
            </Button>
          </>
        }
      />
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <div className="oks-rf-body">
        <form
          id="oks-role-form"
          className="oks-rf-main"
          aria-label="The role"
          onSubmit={(event) => void save(event)}
        >
          <Card as="section" aria-labelledby="rf-name" className="oks-rf-card">
            <h2 id="rf-name">Name</h2>
            <div className="oks-rf-pair">
              <TextField
                label="Role name"
                required
                value={name}
                onChange={setName}
                description="People see it on their profile and in Users."
                {...(nameProblem ? { error: nameProblem } : {})}
              />
              {editing ? null : (
                <div className="oks-rf-start" role="group" aria-labelledby="rf-start">
                  <span id="rf-start" className="oks-rf-label">
                    Start from
                  </span>
                  <SegmentedControl
                    aria-label="Start from"
                    className="oks-rf-starts"
                    options={[
                      { value: "", label: "Nothing" },
                      ...starts.map((r) => ({ value: r.key, label: r.label })),
                    ]}
                    value={base}
                    onChange={(value) => startFrom(String(value))}
                  />
                  <p className="oks-rf-help">
                    {startLine(baseRole ? baseRole.label : null, added, removed)}
                  </p>
                </div>
              )}
            </div>
          </Card>
          <Card as="section" aria-labelledby="rf-can" className="oks-rf-card">
            <div className="oks-rf-can-head">
              <h2 id="rf-can">What this role can do</h2>
              <Chip size="sm" variant="soft">
                {`${on.length} of ${ordered.length} on`}
              </Chip>
            </div>
            {RIGHT_GROUPS.map((group) => {
              const mine = ordered.filter((r) => rightWords(r).group === group.key);
              if (mine.length === 0) return null;
              return (
                <section
                  key={group.key}
                  className="oks-rf-group"
                  aria-labelledby={`rf-group-${group.key}`}
                >
                  <div className="oks-rf-group-head">
                    <Icon d={ICONS[group.key]} />
                    <h3 id={`rf-group-${group.key}`}>{group.label}</h3>
                    {group.key === "content" ? (
                      <SelectField
                        native
                        className="oks-rf-for"
                        label="For"
                        labelPlacement="left"
                        placeholderOption={null}
                        value={typeKey}
                        onChange={(value) => setTypeKey(String(value))}
                        options={[
                          {
                            value: "",
                            label: onlyPagesAndPosts ? "All pages and posts" : "All content",
                          },
                          ...types.map((t) => ({
                            value: t.key,
                            label: `${kindName(t.key, types)} only`,
                          })),
                        ]}
                      />
                    ) : null}
                  </div>
                  {mine.map((right) => {
                    const words = rightWords(right);
                    return (
                      <div key={right.id} className="oks-rf-row">
                        <SwitchField
                          label={
                            <span className="oks-rf-right">
                              {words.label}
                              {words.big ? (
                                <Chip size="sm" variant="soft" color="warning">
                                  Big
                                </Chip>
                              ) : null}
                            </span>
                          }
                          {...(words.hint ? { description: words.hint } : {})}
                          checked={chosen.includes(right.id)}
                          onChange={(next) =>
                            setChosen(
                              next ? [...chosen, right.id] : chosen.filter((id) => id !== right.id),
                            )
                          }
                        />
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </Card>
        </form>
        <aside className="oks-rf-side" aria-label="The role as it will be">
          <Card className="oks-rf-card">
            <div className="oks-rf-side-head">
              <h2>{shownName}</h2>
              <Chip size="sm" variant="soft">
                {editing ? peopleLine(editing.people) : "0 people"}
              </Chip>
            </div>
            {on.length > 0 ? (
              <>
                <h3>Can</h3>
                <ul className="oks-rf-list" data-has="yes">
                  {on.map((r) => (
                    <li key={r.id}>
                      <Icon d={ICONS.yes} />
                      {rightWords(r).label}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {off.length > 0 ? (
              <>
                <h3>Can&apos;t</h3>
                <ul className="oks-rf-list" data-has="no">
                  {off.map((r) => (
                    <li key={r.id}>
                      <Icon d={ICONS.no} />
                      {rightWords(r).label}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            <p className="oks-rf-note">
              <Icon d={ICONS.info} />
              <span>
                You can only give rights you have yourself. Give the role to someone in{" "}
                <a href="/admin/users">Add a person</a> or on their own page.
              </span>
            </p>
            {editing ? (
              <Button
                variant="bordered"
                color="danger"
                className="oks-rf-delete"
                onPress={() => setDeleting(true)}
              >
                Delete this role
              </Button>
            ) : null}
          </Card>
        </aside>
      </div>
      <Modal
        isOpen={deleting}
        onClose={() => setDeleting(false)}
        role="alertdialog"
        title="Delete this role?"
        actions={
          <>
            <Button variant="bordered" onPress={() => setDeleting(false)}>
              Keep
            </Button>
            <Button
              color="danger"
              onPress={() =>
                void send({ deleteRole: editing?.key }).then((gone) => {
                  setDeleting(false);
                  if (gone) adminMove("/admin/users?view=roles");
                })
              }
            >
              Delete
            </Button>
          </>
        }
      >
        <p>{editing?.label} will be removed. Nobody may have it when it goes.</p>
      </Modal>
    </div>
  );
}
