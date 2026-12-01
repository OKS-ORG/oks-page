"use client";
// The Users screen (its board): the people of the site as a list, each row opening the person's own page; a window to
// invite someone (it makes a link to pass on); and the invitations that are waiting. The server decides every change again.
import { ListTable, Modal, ScreenHead } from "@oks-page/admin";
import type { Invitation, Member, RoleChoice } from "@oks-page/core";
import { Alert, Avatar, Button, Checkbox, Chip, SelectField, Tab, Tabs, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { lastSignedIn, roleLine } from "./people-words";
import { useInBrowser, useWhen } from "./time-format";

const failure = (body: unknown, fallback: string): string =>
  (body as { error?: { message?: string } } | null)?.error?.message ?? fallback;

const DAYS = [1, 7, 14, 30];
/** The order of the pills, as the board draws them; a role of the site's own comes after. */
const ORDER = ["administrator", "editor", "author", "contributor", "subscriber", "client"];
const place = (key: string) => ORDER.indexOf(key) + 1 || ORDER.length + 1;

async function send(
  url: string,
  method: string,
  body?: unknown,
): Promise<{ ok: boolean; body: unknown }> {
  try {
    const response = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { ok: response.ok, body: await response.json().catch(() => null) };
  } catch {
    return {
      ok: false,
      body: {
        error: { message: "The site could not be reached. Check your connection and try again." },
      },
    };
  }
}

interface MemberRow extends Record<string, unknown> {
  id: string;
  name: string;
  email: string;
  member: Member;
}
interface InviteRow extends Record<string, unknown> {
  id: string;
  name: string;
  email: string;
  invitation: Invitation;
}

export function UsersScreen({
  you,
  members,
  roles,
  invitations,
  timeZone,
  emailWorks = false,
}: {
  you: string;
  members: Member[];
  roles: RoleChoice[];
  invitations: Invitation[];
  timeZone: string | null;
  /** When email works, the invitation can also go out by email (spec 13). */
  emailWorks?: boolean;
}) {
  const label = (key: string) => roles.find((r) => r.key === key)?.label ?? key;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleKey, setRoleKey] = useState(
    roles.find((r) => r.key === "editor")?.key ?? roles[0]?.key ?? "",
  );
  const [days, setDays] = useState("7");
  const [byEmail, setByEmail] = useState(emailWorks);
  const [inviteProblem, setInviteProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{
    link: string;
    invitation: Invitation;
    emailed?: boolean;
  } | null>(null);
  const [waiting, setWaiting] = useState<Invitation[]>(invitations);
  const [copied, setCopied] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [cancelling, setCancelling] = useState<Invitation | null>(null);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");

  const inBrowser = useInBrowser();
  const written = useWhen(timeZone);
  const when = (ms: number) => written(new Date(ms).toISOString());
  const roleCounts = new Map<string, number>();
  for (const m of members) roleCounts.set(m.roleKey, (roleCounts.get(m.roleKey) ?? 0) + 1);

  async function invite(event: FormEvent) {
    event.preventDefault();
    setInviteProblem(null);
    setMade(null);
    setCopied("");
    setBusy(true);
    const result = await send("/api/admin/users", "POST", {
      name,
      email,
      roleKey,
      days: Number(days),
      sendEmail: emailWorks && byEmail,
    });
    setBusy(false);
    if (!result.ok)
      return setInviteProblem(failure(result.body, "The invitation could not be made."));
    const body = result.body as { link: string; invitation: Invitation; emailed?: boolean };
    setMade(body);
    setWaiting((now) => [...now, body.invitation]);
    setName("");
    setEmail("");
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("Copied.");
    } catch {
      setCopied("It could not be copied. Select the link and copy it by hand.");
    }
  }

  async function cancel() {
    if (!cancelling) return;
    const result = await send(`/api/admin/invitations/${cancelling.id}`, "DELETE");
    if (!result.ok) {
      setProblem(failure(result.body, "The invitation could not be cancelled."));
    } else {
      setWaiting((now) => now.filter((i) => i.id !== cancelling.id));
      if (made?.invitation.id === cancelling.id) setMade(null);
      setNote(`The invitation for ${cancelling.name} is cancelled. Its link no longer works.`);
    }
    setCancelling(null);
  }

  const words = search.trim().toLowerCase();
  const memberRows: MemberRow[] = members
    .filter(
      (m) =>
        (filter === "all" || m.roleKey === filter) &&
        (words === "" ||
          m.name.toLowerCase().includes(words) ||
          m.email.toLowerCase().includes(words)),
    )
    .map((m) => ({
      id: m.userId,
      name: m.name,
      email: m.email,
      member: m,
    }));
  const inviteRows: InviteRow[] = waiting.map((i) => ({
    id: i.id,
    name: i.name,
    email: i.email,
    invitation: i,
  }));
  const views = [
    { key: "all", label: "All", count: members.length },
    ...roles
      .filter((r) => roleCounts.has(r.key))
      .sort((a, b) => place(a.key) - place(b.key))
      .map((r) => ({ key: r.key, label: `${r.label}s`, count: roleCounts.get(r.key)! })),
  ];

  const people = (
    <ListTable
      label="People of the site"
      rows={memberRows}
      getRowKey={(row) => row.id}
      selectable={false}
      columns={[
        {
          key: "name",
          header: "Person",
          sortable: true,
          render: (row) => (
            <span className="oks-person">
              {/* The name beside it says who: the picture is not read out. */}
              <span aria-hidden="true">
                <Avatar size="sm" color="primary" name={row.name || "?"} />
              </span>
              <span>
                <a className="oks-list-title" href={`/admin/users?person=${row.id}`}>
                  {row.member.userId === you ? `${row.name} (you)` : row.name}
                </a>
                <span className="oks-list-path">{row.email}</span>
              </span>
            </span>
          ),
        },
        {
          key: "role",
          header: "Role",
          sortable: true,
          sortValue: (row) => row.member.roleLabel,
          render: (row) => row.member.roleLabel,
        },
        {
          key: "twoFactor",
          header: "Two-factor",
          render: (row) => (
            <Chip
              size="sm"
              variant="soft"
              color={
                !row.member.usesAdmin ? "default" : row.member.twoFactor ? "success" : "warning"
              }
            >
              {!row.member.usesAdmin ? "Not used" : row.member.twoFactor ? "On" : "Off"}
            </Chip>
          ),
        },
        {
          key: "seen",
          header: "Last signed in",
          sortable: true,
          sortValue: (row) => row.member.lastSignedInAt ?? 0,
          render: (row) =>
            inBrowser
              ? lastSignedIn(
                  row.member.lastSignedInAt,
                  Date.now(),
                  timeZone ?? undefined,
                  row.member.userId === you,
                )
              : "",
        },
        {
          key: "written",
          header: "Pages and posts",
          align: "end",
          sortable: true,
          sortValue: (row) => row.member.entries,
          render: (row) =>
            row.member.writes || row.member.entries > 0 ? (
              `${row.member.entries}`
            ) : (
              <>
                <span aria-hidden="true">–</span>
                <span className="oks-sr-only">None</span>
              </>
            ),
        },
        {
          key: "open",
          header: "",
          ariaLabel: "Open",
          align: "end",
          render: (row) => (
            <a
              className="oks-chevron"
              href={`/admin/users?person=${row.id}`}
              aria-label={`Open ${row.name}`}
            >
              <span aria-hidden="true">›</span>
            </a>
          ),
        },
      ]}
    />
  );

  return (
    <div className="oks-people">
      <ScreenHead
        title="People"
        subtitle="People who can sign in to this site, and what each of them may do."
        actions={
          <>
            <Button variant="bordered" href="/admin/users?view=roles">
              Roles
            </Button>
            <Button
              color="primary"
              onPress={() => {
                setMade(null);
                setInviteProblem(null);
                setAdding(true);
              }}
            >
              Add a person
            </Button>
          </>
        }
      />
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <p className="oks-status-line" role="status">
        {note}
      </p>

      <div className="oks-list-filter" data-kind="people">
        <Tabs
          aria-label="Roles"
          variant="underlined"
          color="primary"
          keyboardActivation="manual"
          shouldSelectOnPressUp
          selectedKey={filter}
          onSelectionChange={(key) => setFilter(String(key))}
        >
          {views.map((v) => (
            <Tab
              key={v.key}
              titleValue={`${v.label} ${v.count}`}
              title={
                <span className="oks-tab-name">
                  {v.label}
                  <Chip size="sm" variant="soft" color={filter === v.key ? "primary" : "default"}>
                    {v.count}
                  </Chip>
                </span>
              }
            >
              {filter === v.key ? people : null}
            </Tab>
          ))}
        </Tabs>
        <div className="oks-list-find">
          <TextField
            type="search"
            aria-label="Search people"
            placeholder="Search by name or email"
            value={search}
            onChange={setSearch}
          />
        </div>
      </div>

      <Modal isOpen={adding} onClose={() => setAdding(false)} title="Add a person">
        <form
          className="oks-add-person"
          onSubmit={(event) => void invite(event)}
          aria-label="Invite someone"
        >
          {inviteProblem ? (
            <Alert color="danger" title="Not invited" description={inviteProblem} />
          ) : null}
          <div className="oks-add-pair">
            <TextField name="name" label="Name" required value={name} onChange={setName} />
            <TextField
              name="email"
              label="Email"
              type="email"
              required
              value={email}
              onChange={setEmail}
            />
          </div>
          <SelectField
            native
            placeholderOption={null}
            label="Role"
            {...(roleLine(roleKey) ? { description: roleLine(roleKey) } : {})}
            value={roleKey}
            onChange={(value) => setRoleKey(String(value))}
            options={roles.map((r) => ({ value: r.key, label: r.label }))}
          />
          <SelectField
            native
            placeholderOption={null}
            label="Link works for"
            value={days}
            onChange={(value) => setDays(String(value))}
            options={DAYS.map((d) => ({
              value: String(d),
              label: d === 1 ? "1 day" : `${d} days`,
            }))}
          />
          {emailWorks ? (
            <Checkbox
              label="Send the invitation by email"
              checked={byEmail}
              onChange={setByEmail}
            />
          ) : null}
          <Alert
            color="primary"
            variant="soft"
            title="They choose their own password"
            description={
              <>
                You get a link to send to the person
                {emailWorks ? ", and the site can email it to them" : ""}. They open it and choose
                their own password, so you never know it. The link works once.
                {emailWorks ? null : (
                  <>
                    {" "}
                    The site cannot send email yet, so you send the link yourself.{" "}
                    <a href="/admin/settings/email">Set up email</a>
                  </>
                )}
              </>
            }
          />
          <div className="oks-add-foot">
            <Button variant="bordered" onPress={() => setAdding(false)}>
              Cancel
            </Button>
            <Button type="submit" color="primary" isDisabled={busy}>
              {emailWorks && byEmail ? "Invite and send the email" : "Make an invitation link"}
            </Button>
          </div>
        </form>
        {made ? (
          <div role="group" aria-label="The invitation link" className="oks-imports">
            <p>
              The invitation for <strong>{made.invitation.name}</strong> as{" "}
              <strong>{label(made.invitation.roleKey)}</strong> is ready.{" "}
              {made.emailed
                ? `It is on its way to ${made.invitation.email} by email. You can also send them this link yourself; it is shown only now.`
                : "Send them this link; it is shown only now."}
            </p>
            <TextField
              id="invite-link"
              label="Invitation link"
              readOnly
              value={made.link}
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button onPress={() => void copy(made.link)}>Copy</Button>
            <p role="status">{copied}</p>
            <p>It stops working on {when(made.invitation.expiresAt)}.</p>
          </div>
        ) : null}
      </Modal>

      <section className="oks-section-card" aria-labelledby="waiting-heading">
        <h2 id="waiting-heading">Invitations waiting</h2>
        {inviteRows.length === 0 ? (
          <p>No invitations are waiting.</p>
        ) : (
          <ListTable
            label="Invitations waiting"
            rows={inviteRows}
            getRowKey={(row) => row.id}
            selectable={false}
            columns={[
              { key: "name", header: "Name", sortable: true },
              { key: "email", header: "Email", sortable: true },
              { key: "role", header: "Role", render: (row) => label(row.invitation.roleKey) },
              {
                key: "expires",
                header: "Stops working",
                sortValue: (row) => row.invitation.expiresAt,
                sortable: true,
                render: (row) => when(row.invitation.expiresAt),
              },
              {
                key: "actions",
                header: "Actions",
                render: (row) => (
                  <Button
                    size="sm"
                    variant="bordered"
                    color="danger"
                    aria-label={`Cancel the invitation for ${row.name}`}
                    onPress={() => setCancelling(row.invitation)}
                  >
                    Cancel
                  </Button>
                ),
              },
            ]}
          />
        )}
      </section>

      <Modal
        isOpen={cancelling !== null}
        onClose={() => setCancelling(null)}
        role="alertdialog"
        title="Cancel this invitation?"
        actions={
          <>
            <Button onPress={() => setCancelling(null)}>Keep</Button>
            <Button color="danger" onPress={() => void cancel()}>
              Cancel the invitation
            </Button>
          </>
        }
      >
        <p>The link for {cancelling?.name} stops working at once.</p>
      </Modal>
    </div>
  );
}
