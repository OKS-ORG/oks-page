"use client";
// The page of one role of the site's own: its name, what it may do and for which content. "New role" opens it empty, or
// filled from a role to copy. The server checks everything again, and nobody gives a right they do not have.
import { Modal, ScreenHead } from "@oks-page/admin";
import type { RoleRight, RoleView } from "@oks-page/core";
import { Alert, Button, Card, Checkbox, SelectField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { kindName } from "./role-words";

/** What a role has, as the form ticks it: the rights it has in full, and the one kind of content they are limited to. */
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
  const [name, setName] = useState(editing?.label ?? (start ? `Copy of ${start.label}` : ""));
  const [base, setBase] = useState(copied);
  const [chosen, setChosen] = useState(from(start).rights);
  const [typeKey, setTypeKey] = useState(from(start).typeKey);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function send(body: unknown): Promise<boolean> {
    setProblem(null);
    setBusy(true);
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.ok) return true;
      const answer = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setProblem(answer?.error?.message ?? "It did not work. Try again.");
    } catch {
      setProblem("The site could not be reached. Check your connection and try again.");
    }
    setBusy(false);
    return false;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const role = { ...(editing ? { key: editing.key } : {}), name, rights: chosen, typeKey };
    if (await send({ role })) window.location.assign("/admin/users?view=roles");
  }

  function startFrom(key: string) {
    setBase(key);
    const next = from(roles.find((r) => r.key === key));
    setChosen(next.rights);
    setTypeKey(next.typeKey);
  }

  const content = rights.filter((r) => r.typed);
  const rest = rights.filter((r) => !r.typed);
  const tick = (right: RoleRight) => (
    <Checkbox
      key={right.id}
      label={right.label}
      checked={chosen.includes(right.id)}
      onChange={(on) =>
        setChosen(on ? [...chosen, right.id] : chosen.filter((id) => id !== right.id))
      }
    />
  );

  return (
    <div className="oks-people">
      <ScreenHead
        title={editing ? editing.label : "New role"}
        subtitle={
          editing
            ? "A role of your own. Its people have the new rights from their next request."
            : "A role of your own: a name, what it may do, and for which content."
        }
        actions={
          <Button variant="bordered" href="/admin/users?view=roles">
            Back to Roles
          </Button>
        }
      />
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      <form
        className="oks-person-page"
        aria-label="The role"
        onSubmit={(event) => void save(event)}
      >
        <Card as="section" aria-label="Name" className="oks-person-card">
          <TextField label="Name of the role" required value={name} onChange={setName} />
          {editing ? null : (
            <SelectField
              native
              placeholderOption={null}
              label="Start from"
              value={base}
              onChange={(value) => startFrom(String(value))}
              options={[
                { value: "", label: "Nothing ticked" },
                ...roles.map((r) => ({ value: r.key, label: r.label })),
              ]}
            />
          )}
        </Card>
        <Card as="section" aria-label="Pages, posts and other content" className="oks-person-card">
          <h2>Pages, posts and other content</h2>
          <SelectField
            native
            placeholderOption={null}
            label="These rights are for"
            value={typeKey}
            onChange={(value) => setTypeKey(String(value))}
            options={[
              { value: "", label: "All content" },
              ...types.map((t) => ({ value: t.key, label: `${kindName(t.key, types)} only` })),
            ]}
          />
          {content.map(tick)}
        </Card>
        <Card as="section" aria-label="The rest of the site" className="oks-person-card">
          <h2>The rest of the site</h2>
          {rest.map(tick)}
        </Card>
        <div className="oks-moderate-actions">
          <Button type="submit" color="primary" isDisabled={busy}>
            {editing ? "Save changes" : "Make the role"}
          </Button>
          {editing ? (
            <Button variant="bordered" color="danger" onPress={() => setDeleting(true)}>
              Delete this role
            </Button>
          ) : null}
        </div>
      </form>
      <Modal
        isOpen={deleting}
        onClose={() => setDeleting(false)}
        role="alertdialog"
        title="Delete this role?"
        actions={
          <>
            <Button onPress={() => setDeleting(false)}>Keep</Button>
            <Button
              color="danger"
              onPress={() =>
                void send({ deleteRole: editing?.key }).then((gone) => {
                  setDeleting(false);
                  if (gone) window.location.assign("/admin/users?view=roles");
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
