"use client";
// Users (users-list.html, users-add.html, users-add-sent.html): everyone of the site in one list (the team, who open this
// admin, and the members, who only sign in on the website) with the invitations that wait; tabs, search, filters, a bar for
// ticked rows, and the row arrow to a person's own page. "Add a person" makes an invitation link (and emails it when email
// works); the person chooses their own password. The server decides every change again.
import { PersonAvatar } from "./person-face";
import { ListTable, Modal, ScreenHead, useFrame } from "@oks-page/admin";
import type { Invitation, Member, RoleChoice, SignUpRequest } from "@oks-page/core";
import {
  Alert,
  Button,
  Chip,
  RadioGroupField,
  SelectField,
  SwitchField,
  Tab,
  Tabs,
  TextField,
  type TableColumn,
} from "oks-ui";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { request } from "./admin-request";
import { ListFilter } from "./list-filter";
import { lastSignedIn, personColour, roleColour, roleShort } from "./people-words";
import { useInBrowser, useWhen } from "./time-format";

const DAYS = [1, 7, 14, 30];
/** The order of the roles, as the boards draw them; a role of the site's own comes after. */
const ORDER = ["administrator", "editor", "author", "contributor", "client", "subscriber"];
const place = (key: string) => ORDER.indexOf(key) + 1 || ORDER.length + 1;
const DAY = 24 * 60 * 60 * 1000;
const nowMs = () => Date.now();

type Status = "active" | "invited" | "blocked";
const STATUS_WORDS: Record<Status, string> = {
  active: "Active",
  invited: "Invited",
  blocked: "Blocked",
};
const STATUS_COLOURS = { active: "success", invited: "primary", blocked: "default" } as const;

interface Row extends Record<string, unknown> {
  id: string;
  name: string;
  email: string;
  roleKey: string;
  roleLabel: string;
  status: Status;
  joinedAt: number | null;
  entries: number | null;
  lastActive: number | null;
  you: boolean;
  member: Member | null;
  invitation: Invitation | null;
}

const SORTS = [
  { key: "active", label: "Last active" },
  { key: "name", label: "Name" },
  { key: "joined", label: "Joined" },
  { key: "posts", label: "Posts" },
];
const JOINED = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "365", label: "Last 12 months" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="oks-l-svg" focusable="false" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICONS = {
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  role: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z",
  status: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 8v4l3 2",
  joined: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  sort: "M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3",
  export: "M12 4v11M7 10l5 5 5-5M5 20h14",
  add: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 12-5M19 14v6M16 17h6",
  filters: "M4 6h16M7 12h10M10 18h4",
  team: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7M18 14a6 6 0 0 1 4 7",
  join: "M10 17l5-5-5-5M15 12H3M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5",
  sent: "M3 7l9 6 9-6M3 7v10h18V7M15 16l2 2 4-4",
  copy: "M8 8h12v12H8zM4 16V4h12",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
  people: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Mar 2026", or "Today" and "Yesterday" for the last two days. */
function joinedWords(at: number, now: number): string {
  const day = (ms: number) => new Date(ms).toDateString();
  if (day(at) === day(now)) return "Today";
  if (day(at) === day(now - DAY)) return "Yesterday";
  const d = new Date(at);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "2 days ago", "today": how long ago an invitation went out. */
function sentWords(at: number, now: number): string {
  const days = Math.floor((now - at) / DAY);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

export function UsersScreen({
  you,
  members,
  roles,
  invitations,
  timeZone,
  emailWorks = false,
  emailFrom = "",
  asking = [],
  inviteDays = 7,
}: {
  you: string;
  members: Member[];
  roles: RoleChoice[];
  invitations: Invitation[];
  timeZone: string | null;
  /** When email works, the invitation can also go out by email (spec 13). */
  emailWorks?: boolean;
  /** The address the site's emails come from, for the switch's line. */
  emailFrom?: string;
  /** People who asked to join and wait for a yes (Settings › Users and sign-up). */
  asking?: SignUpRequest[];
  /** How long a new invitation link works, from the settings. */
  inviteDays?: number;
}) {
  const router = useRouter();
  const phone = Boolean(useFrame()?.phone);
  const inBrowser = useInBrowser();
  const written = useWhen(timeZone);
  const when = (ms: number) => written(new Date(ms).toISOString());
  const labelOf = (key: string) => roles.find((r) => r.key === key)?.label ?? key;
  const sortedRoles = [...roles].sort((a, b) => place(a.key) - place(b.key));

  const [waiting, setWaiting] = useState<Invitation[]>(invitations);
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [joinedFilter, setJoinedFilter] = useState("");
  const [sortKey, setSortKey] = useState("active");
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [ticks, setTicks] = useState(0);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkRole, setBulkRole] = useState<string | null>(null);
  const [bulkRemoving, setBulkRemoving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [askers, setAskers] = useState<SignUpRequest[]>(asking);
  const [answering, setAnswering] = useState("");

  async function answer(asker: SignUpRequest, yes: boolean) {
    setAnswering(asker.id);
    setProblem(null);
    const reply = await request<{ requests?: SignUpRequest[]; emailed?: boolean }>(
      "/api/admin/settings/sign-up",
      { json: { id: asker.id, yes }, fallback: "The answer could not be saved." },
    );
    setAnswering("");
    if (!reply.ok) {
      setProblem(reply.message);
      return;
    }
    setAskers(reply.body?.requests ?? askers.filter((a) => a.id !== asker.id));
    setNote(
      yes
        ? reply.body?.emailed
          ? `${asker.name} can join. An email with a link went to ${asker.email}.`
          : `${asker.name} can join, but the email could not be sent. Add them again from Add a person.`
        : `${asker.name}'s request was refused.`,
    );
    if (yes) router.refresh();
  }
  const [cancelling, setCancelling] = useState<Invitation | null>(null);

  // ---- the Add a person window ----
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleKey, setRoleKey] = useState(
    roles.find((r) => r.key === "editor")?.key ?? roles[0]?.key ?? "",
  );
  const [days, setDays] = useState(String(inviteDays));
  const [byEmail, setByEmail] = useState(emailWorks);
  const [inviteProblem, setInviteProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{
    link: string;
    invitation: Invitation;
    emailed?: boolean;
  } | null>(null);
  const [copied, setCopied] = useState("");

  function openAdding() {
    setMade(null);
    setInviteProblem(null);
    setCopied("");
    setAdding(true);
  }

  async function invite(event: FormEvent) {
    event.preventDefault();
    setInviteProblem(null);
    setCopied("");
    setBusy(true);
    const result = await request<{ link: string; invitation: Invitation; emailed?: boolean }>(
      "/api/admin/users",
      {
        json: { name, email, roleKey, days: Number(days), sendEmail: emailWorks && byEmail },
        fallback: "The invitation could not be made.",
      },
    );
    setBusy(false);
    if (!result.ok || !result.body) return setInviteProblem(result.message);
    const body = result.body;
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

  async function cancelInvitation(invitation: Invitation): Promise<boolean> {
    const result = await request(`/api/admin/invitations/${invitation.id}`, {
      method: "DELETE",
      fallback: "The invitation could not be cancelled.",
    });
    if (!result.ok) {
      setProblem(result.message);
      return false;
    }
    setWaiting((now) => now.filter((i) => i.id !== invitation.id));
    return true;
  }

  // ---- the rows ----
  const now = inBrowser ? nowMs() : 0;
  const memberRows: Row[] = members.map((m) => ({
    id: m.userId,
    name: m.name,
    email: m.email,
    roleKey: m.roleKey,
    roleLabel: m.roleLabel,
    status: m.blockedAt !== null ? "blocked" : "active",
    joinedAt: m.joinedAt,
    entries: m.writes || m.entries > 0 ? m.entries : null,
    lastActive: m.userId === you ? now : m.lastSignedInAt,
    you: m.userId === you,
    member: m,
    invitation: null,
  }));
  const inviteRows: Row[] = waiting.map((i) => ({
    id: `invitation:${i.id}`,
    name: i.name,
    email: i.email,
    roleKey: i.roleKey,
    roleLabel: labelOf(i.roleKey),
    status: "invited",
    joinedAt: null,
    entries: null,
    lastActive: null,
    you: false,
    member: null,
    invitation: i,
  }));
  const everyone = [...memberRows, ...inviteRows];
  const team = memberRows.filter((r) => r.member?.usesAdmin);
  const websiteMembers = memberRows.filter((r) => !r.member?.usesAdmin);
  const tabs = [
    { key: "all", label: "All", rows: everyone },
    { key: "team", label: "Team", rows: team },
    { key: "members", label: "Members", rows: websiteMembers },
    { key: "invited", label: "Invited", rows: inviteRows },
  ];
  const words = search.trim().toLowerCase();
  const shown = (tabs.find((t) => t.key === tab)?.rows ?? everyone)
    .filter(
      (r) =>
        (words === "" ||
          r.name.toLowerCase().includes(words) ||
          r.email.toLowerCase().includes(words)) &&
        (roleFilter === "" || r.roleKey === roleFilter) &&
        (statusFilter === "" || r.status === statusFilter) &&
        (joinedFilter === "" ||
          (r.joinedAt !== null && now - r.joinedAt <= Number(joinedFilter) * DAY)),
    )
    .sort((a, b) => {
      if (sortKey === "name") return a.name.localeCompare(b.name);
      if (sortKey === "joined") return (b.joinedAt ?? 0) - (a.joinedAt ?? 0);
      if (sortKey === "posts") return (b.entries ?? -1) - (a.entries ?? -1);
      // Last active: you first, then the most recent; invitations last.
      return (b.lastActive ?? -1) - (a.lastActive ?? -1);
    });
  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const onPage = Math.min(page, pages);
  const rows = shown.slice((onPage - 1) * pageSize, onPage * pageSize);
  const chosen = everyone.filter((r) => ticked.has(r.id));
  const chosenMembers = chosen.filter((r) => r.member && !r.you);
  const chosenInvites = chosen.filter((r) => r.invitation);

  function clearTicks() {
    setTicked(new Set());
    setTicks((n) => n + 1);
  }

  /** The same change for each ticked person, one after the other, then one line that says what happened. */
  async function onTicked(what: "role" | "block" | "remove", role = "") {
    setProblem(null);
    setNote("");
    setBulkBusy(true);
    const failed: string[] = [];
    let done = 0;
    for (const row of what === "role" ? chosen.filter((r) => !r.you) : chosenMembers) {
      const answer = row.invitation
        ? null
        : what === "role"
          ? await request(`/api/admin/users/${row.id}`, {
              method: "PATCH",
              json: { role },
              fallback: "It did not work.",
            })
          : what === "block"
            ? await request(`/api/admin/users/${row.id}`, {
                method: "PATCH",
                json: { blocked: true },
                fallback: "It did not work.",
              })
            : await request(`/api/admin/users/${row.id}`, {
                method: "DELETE",
                fallback: "It did not work.",
              });
      if (answer === null) continue;
      if (answer.ok) done += 1;
      else failed.push(`${row.name}: ${answer.message}`);
    }
    if (what === "remove")
      for (const row of chosenInvites)
        if (row.invitation && (await cancelInvitation(row.invitation))) done += 1;
    const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
    const said =
      what === "role"
        ? `${people(done)} now: ${labelOf(role)}.`
        : what === "block"
          ? `${people(done)} blocked. They cannot sign in until you unblock them.`
          : `${people(done)} removed. Their pages and posts stay on your website.`;
    setBulkBusy(false);
    setBulkRole(null);
    setBulkRemoving(false);
    clearTicks();
    if (failed.length > 0) setProblem(`${done > 0 ? said + " " : ""}Not done: ${failed.join(" ")}`);
    else setNote(said);
    router.refresh();
  }

  /** Everyone in the list now, as a spreadsheet file (CSV), made in the browser. */
  function exportList() {
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [
      ["Name", "Email", "Role", "Status", "Joined", "Pages and posts", "Last active"],
      ...shown.map((r) => [
        r.name,
        r.email,
        r.roleLabel,
        STATUS_WORDS[r.status],
        r.joinedAt ? new Date(r.joinedAt).toISOString().slice(0, 10) : "",
        r.entries === null ? "" : String(r.entries),
        r.lastActive ? new Date(r.lastActive).toISOString().slice(0, 16).replace("T", " ") : "",
      ]),
    ].map((line) => line.map(cell).join(","));
    const url = URL.createObjectURL(new Blob([lines.join("\r\n") + "\r\n"], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "users.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const none = (
    <>
      <span aria-hidden="true">—</span>
      <span className="oks-sr-only">None</span>
    </>
  );
  const face = (row: Row) => (
    <span aria-hidden="true">
      <PersonAvatar
        personId={row.id}
        size="sm"
        color={row.status === "invited" ? "default" : personColour(row.name)}
        colorDepth={100}
        name={row.name || "?"}
        className="oks-u-face"
      />
    </span>
  );
  const nameWords = (row: Row) => (
    <span className="oks-u-words">
      <span className="oks-u-name">
        {row.member ? (
          <a className="oks-list-title" href={`/admin/users?person=${row.id}`}>
            {row.name}
          </a>
        ) : (
          <span className="oks-list-title">{row.name}</span>
        )}
        {row.you ? (
          <Chip size="sm" variant="soft" color="primary">
            You
          </Chip>
        ) : null}
      </span>
      <span className="oks-list-path">{row.email}</span>
    </span>
  );
  const roleChip = (row: Row) => (
    <Chip size="sm" variant="soft" color={roleColour(row.roleKey)}>
      {row.roleLabel}
    </Chip>
  );
  const statusChip = (row: Row) => (
    <Chip
      size="sm"
      variant="soft"
      color={STATUS_COLOURS[row.status]}
      startContent={<span className="oks-l-dot" aria-hidden="true" />}
    >
      {STATUS_WORDS[row.status]}
    </Chip>
  );
  const activeWords = (row: Row): ReactNode =>
    row.invitation ? (
      <span className="oks-l-muted">
        {inBrowser ? `Invitation sent ${sentWords(row.invitation.createdAt, now)}` : ""}
      </span>
    ) : row.member ? (
      inBrowser ? (
        row.you ? (
          "Now"
        ) : row.member.lastSignedInAt === null ? (
          <span className="oks-l-muted">Never</span>
        ) : (
          lastSignedIn(row.member.lastSignedInAt, now, timeZone ?? undefined, false)
        )
      ) : (
        ""
      )
    ) : (
      none
    );
  const rowEnd = (row: Row) =>
    row.invitation ? (
      <Button
        size="sm"
        variant="ghost"
        color="danger"
        aria-label={`Cancel the invitation for ${row.name}`}
        onPress={() => setCancelling(row.invitation)}
      >
        Cancel
      </Button>
    ) : (
      <span className="oks-row-end">
        <Button
          size="sm"
          variant="bordered"
          className="oks-l-hover"
          href={`/admin/users?person=${row.id}`}
          tabIndex={-1}
        >
          Open
        </Button>
        <a
          className="oks-chevron"
          href={`/admin/users?person=${row.id}`}
          aria-label={`Open ${row.name}`}
        >
          <span aria-hidden="true">›</span>
        </a>
      </span>
    );
  const columns: TableColumn<Row>[] = [
    {
      key: "name",
      header: "Name",
      render: (row) => (
        <span className="oks-u-person">
          {face(row)}
          {nameWords(row)}
        </span>
      ),
    },
    { key: "role", header: "Role", render: roleChip },
    { key: "status", header: "Status", render: statusChip },
    {
      key: "joined",
      header: "Joined",
      headerClassName: "oks-u-wide",
      cellClassName: "oks-u-wide",
      render: (row) =>
        row.joinedAt === null ? (
          none
        ) : (
          <time dateTime={new Date(row.joinedAt).toISOString()} title={when(row.joinedAt)}>
            {inBrowser ? joinedWords(row.joinedAt, now) : ""}
          </time>
        ),
    },
    {
      key: "posts",
      header: "Posts",
      align: "end",
      headerClassName: "oks-u-wide",
      cellClassName: "oks-u-wide",
      render: (row) => (row.entries === null ? none : <b>{row.entries}</b>),
    },
    {
      key: "active",
      header: "Last active",
      headerClassName: "oks-u-narrow",
      cellClassName: "oks-u-narrow",
      render: activeWords,
    },
    { key: "open", header: "", ariaLabel: "Open", align: "end", render: rowEnd },
  ];

  const list = (
    <>
      {ticked.size > 0 ? (
        <div className="oks-list-bulk" role="region" aria-label="Selected">
          <p>
            <span className="oks-l-tick" aria-hidden="true" />
            {`${ticked.size} ${ticked.size === 1 ? "person" : "people"} selected`}
          </p>
          <span className="oks-row-actions">
            <Button
              size="sm"
              variant="bordered"
              isDisabled={bulkBusy || chosen.every((r) => r.you || r.invitation)}
              startContent={<Icon d={ICONS.role} />}
              onPress={() => setBulkRole(roles.find((r) => r.key === "editor")?.key ?? "")}
            >
              Change role
            </Button>
            <Button
              size="sm"
              variant="bordered"
              isDisabled={bulkBusy || chosenMembers.length === 0}
              onPress={() => void onTicked("block")}
            >
              Block
            </Button>
            <Button
              size="sm"
              variant="bordered"
              color="danger"
              isDisabled={bulkBusy || chosenMembers.length + chosenInvites.length === 0}
              onPress={() => setBulkRemoving(true)}
            >
              Remove
            </Button>
          </span>
          <Button size="sm" variant="ghost" className="oks-l-clear" onPress={clearTicks}>
            Clear selection
          </Button>
        </div>
      ) : null}
      <ListTable
        key={ticks}
        label="People of the site"
        rows={rows}
        getRowKey={(row) => row.id}
        onSelectionChange={(keys) => setTicked(new Set([...keys].map(String)))}
        columns={columns}
        paged={{
          total: shown.length,
          page: onPage,
          onPageChange: setPage,
          pageSize,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(1);
          },
        }}
        unit={shown.length === 1 ? "person" : "people"}
        phoneCard={(row) => ({
          title: (
            <span className="oks-u-person" data-phone="">
              {face(row)}
              <span className="oks-u-phone-words">
                {nameWords(row)}
                {roleChip(row)}
                {row.status === "active" ? null : statusChip(row)}
                <span className="oks-l-small">{activeWords(row)}</span>
              </span>
            </span>
          ),
          end: row.invitation ? (
            rowEnd(row)
          ) : (
            <a
              className="oks-chevron"
              href={`/admin/users?person=${row.id}`}
              aria-label={`Open ${row.name}`}
            >
              <span aria-hidden="true">›</span>
            </a>
          ),
        })}
      />
      <p role="status" className={shown.length === 0 ? undefined : "oks-sr-only"}>
        {shown.length === 0 ? "Nobody matches that." : ""}
      </p>
    </>
  );

  const choosers = (
    <div className="oks-list-choosers">
      <ListFilter
        label="Role"
        icon={<Icon d={ICONS.role} />}
        all="All roles"
        choices={sortedRoles.map((r) => ({ value: r.key, label: r.label }))}
        value={roleFilter}
        onChange={(value) => {
          setRoleFilter(value);
          setPage(1);
        }}
      />
      <ListFilter
        label="Status"
        icon={<Icon d={ICONS.status} />}
        all="Any status"
        choices={(["active", "invited", "blocked"] as const).map((s) => ({
          value: s,
          label: STATUS_WORDS[s],
        }))}
        value={statusFilter}
        onChange={(value) => {
          setStatusFilter(value);
          setPage(1);
        }}
      />
      <ListFilter
        label="Joined"
        icon={<Icon d={ICONS.joined} />}
        all="Any time"
        choices={JOINED}
        value={joinedFilter}
        onChange={(value) => {
          setJoinedFilter(value);
          setPage(1);
        }}
      />
    </div>
  );

  const roleCards = sortedRoles.map((r) => ({
    value: r.key,
    label: (
      <span className="oks-u-role">
        <b>{r.label}</b>
        <small>{roleShort(r.key)}</small>
      </span>
    ),
  }));

  return (
    <div className="oks-users">
      <ScreenHead
        title="Users"
        subtitle="Your team, who can open this admin, and the members who sign in on your website."
        actions={
          <>
            <Button
              variant="bordered"
              className="oks-u-roles"
              href="/admin/users?view=roles"
              startContent={<Icon d={ICONS.role} />}
            >
              Roles
            </Button>
            <Button color="primary" startContent={<Icon d={ICONS.add} />} onPress={openAdding}>
              Add a person
            </Button>
          </>
        }
      />
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <p className="oks-status-line" role="status">
        {note}
      </p>

      {askers.length > 0 ? (
        <section className="oks-users-asking" aria-labelledby="users-asking">
          <h2 id="users-asking">
            {askers.length === 1 ? "1 person asks to join" : `${askers.length} people ask to join`}
          </h2>
          <ul aria-label="People asking to join">
            {askers.map((a) => (
              <li key={a.id}>
                <span className="oks-users-asking-words">
                  <b>{a.name}</b>
                  <span>
                    {a.email} · asked {when(a.createdAt)}
                  </span>
                </span>
                <span className="oks-users-asking-end">
                  <Button
                    variant="bordered"
                    size="sm"
                    aria-label={`Refuse ${a.name}`}
                    isDisabled={answering !== ""}
                    onPress={() => void answer(a, false)}
                  >
                    Refuse
                  </Button>
                  <Button
                    color="primary"
                    size="sm"
                    aria-label={`Approve ${a.name}`}
                    isDisabled={answering !== ""}
                    onPress={() => void answer(a, true)}
                  >
                    Approve
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="oks-list-filter" data-kind="people">
        <Tabs
          aria-label="Who to show"
          variant="underlined"
          color="primary"
          keyboardActivation="manual"
          shouldSelectOnPressUp
          selectedKey={tab}
          onSelectionChange={(key) => {
            setTab(String(key));
            setPage(1);
            clearTicks();
          }}
        >
          {tabs.map((t) => (
            <Tab
              key={t.key}
              titleValue={`${t.label} ${t.rows.length}`}
              title={
                <span className="oks-tab-name">
                  {t.label}
                  <Chip size="sm" variant="soft" color={tab === t.key ? "primary" : "default"}>
                    {t.rows.length}
                  </Chip>
                </span>
              }
            >
              {tab === t.key ? list : null}
            </Tab>
          ))}
        </Tabs>
        <div className="oks-list-find">
          <TextField
            type="search"
            className="oks-list-search"
            aria-label="Search people"
            placeholder={phone ? "Search people…" : "Search by name or email…"}
            startIcon={<Icon d={ICONS.search} />}
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
          />
          {phone ? (
            <Button
              variant="bordered"
              className="oks-u-filters"
              startContent={<Icon d={ICONS.filters} />}
              aria-expanded={showFilters}
              onPress={() => setShowFilters((open) => !open)}
            >
              Filters
            </Button>
          ) : (
            <div className="oks-list-sort">
              <ListFilter
                label="Sort"
                all={SORTS[0]!.label}
                sayAll
                end
                icon={<Icon d={ICONS.sort} />}
                choices={SORTS.slice(1).map((s) => ({ value: s.key, label: s.label }))}
                value={sortKey === "active" ? "" : sortKey}
                onChange={(value) => setSortKey(value || "active")}
              />
              <Button
                variant="bordered"
                isIconOnly
                aria-label="Export the list as a spreadsheet file (CSV)"
                onPress={exportList}
              >
                <Icon d={ICONS.export} />
              </Button>
            </div>
          )}
        </div>
        {!phone || showFilters ? choosers : null}
      </div>

      <ul className="oks-l-tips" aria-label="Good to know">
        <li>
          <span className="oks-l-tip-mark" aria-hidden="true">
            <Icon d={ICONS.team} />
          </span>
          <span>
            <b>Team and members</b>
            <span>
              Team can open this admin. Members only sign in on your website, for comments or
              members-only pages.
            </span>
          </span>
        </li>
        <li>
          <span className="oks-l-tip-mark" aria-hidden="true">
            <Icon d={ICONS.role} />
          </span>
          <span>
            <b>What each role can do</b>
            <span>
              See and change it in <a href="/admin/users?view=roles">Roles</a>. You can make your
              own roles too.
            </span>
          </span>
        </li>
        <li>
          <span className="oks-l-tip-mark" aria-hidden="true">
            <Icon d={ICONS.join} />
          </span>
          <span>
            <b>Who can join</b>
            <span>New people join by invitation: Add a person makes a link that works once.</span>
          </span>
        </li>
      </ul>

      <Modal
        isOpen={adding}
        onClose={() => setAdding(false)}
        title="Add a person"
        {...(made
          ? {}
          : { headers: { subtitle: "They get a link and choose their own password." } })}
        className="oks-u-add"
        actions={
          made ? (
            <>
              <Button variant="bordered" onPress={openAdding}>
                Add another person
              </Button>
              <Button color="primary" onPress={() => setAdding(false)}>
                Done
              </Button>
            </>
          ) : (
            <>
              <Button variant="bordered" onPress={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="submit" form="oks-add-person" color="primary" isDisabled={busy}>
                {emailWorks && byEmail ? "Send invitation" : "Make the invitation link"}
              </Button>
            </>
          )
        }
      >
        {made ? (
          <div role="group" aria-label="The invitation link" className="oks-u-sent">
            <span className="oks-u-sent-mark" aria-hidden="true">
              <Icon d={ICONS.sent} />
            </span>
            <h3>
              {made.emailed
                ? `Invitation sent to ${made.invitation.name.split(" ")[0]}`
                : `Invitation ready for ${made.invitation.name.split(" ")[0]}`}
            </h3>
            <p className="oks-u-sent-line">
              {made.emailed ? "Sent to " : "For "}
              <b>{made.invitation.email}</b>
              {` as ${labelOf(made.invitation.roleKey)}.`}
            </p>
            <div className="oks-u-link">
              <TextField
                id="invite-link"
                label={made.emailed ? "Or share the link yourself" : "Share this link with them"}
                readOnly
                value={made.link}
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button
                variant="bordered"
                startContent={<Icon d={ICONS.copy} />}
                onPress={() => void copy(made.link)}
              >
                Copy
              </Button>
            </div>
            <p role="status" className="oks-u-copied">
              {copied}
            </p>
            <ul className="oks-u-facts">
              <li>
                <Icon d={ICONS.clock} />
                {`Works once, until ${when(made.invitation.expiresAt)}. It is shown only now.`}
              </li>
              <li>
                <Icon d={ICONS.lock} />
                {`${made.invitation.name.split(" ")[0]} chooses a password. You never see it.`}
              </li>
              <li>
                <Icon d={ICONS.people} />
                {`${made.invitation.name.split(" ")[0]} shows under Users › Invited until joining.`}
              </li>
            </ul>
          </div>
        ) : (
          <form
            id="oks-add-person"
            className="oks-u-add-form"
            onSubmit={(event) => void invite(event)}
            aria-label="Invite someone"
          >
            {inviteProblem ? (
              <Alert color="danger" title="Not invited" description={inviteProblem} />
            ) : null}
            <div className="oks-u-pair">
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
            {phone ? (
              <SelectField
                native
                placeholderOption={null}
                label="Role"
                description={roleShort(roleKey)}
                value={roleKey}
                onChange={(value) => setRoleKey(String(value))}
                options={sortedRoles.map((r) => ({ value: r.key, label: r.label }))}
              />
            ) : (
              <RadioGroupField
                label="Role"
                name="role"
                className="oks-u-roles-pick"
                value={roleKey}
                onChange={setRoleKey}
                options={roleCards}
              />
            )}
            <p className="oks-u-see-roles">
              <a href="/admin/users?view=roles">See what each role can do</a>
            </p>
            {emailWorks ? (
              <div className="oks-u-switch">
                <SwitchField
                  label="Send the invitation by email"
                  description={`${emailFrom ? `From ${emailFrom}. ` : ""}You also get the link to share yourself.`}
                  checked={byEmail}
                  onChange={setByEmail}
                />
              </div>
            ) : (
              <Alert
                color="primary"
                variant="soft"
                title="You share the link yourself"
                description={
                  <>
                    The site cannot send email yet. <a href="/admin/settings/email">Set up email</a>
                  </>
                }
              />
            )}
            <div className="oks-u-days">
              <SelectField
                native
                placeholderOption={null}
                label="The link works for"
                labelPlacement="left"
                value={days}
                onChange={(value) => setDays(String(value))}
                options={DAYS.map((d) => ({
                  value: String(d),
                  label: d === 1 ? "1 day" : `${d} days`,
                }))}
              />
            </div>
          </form>
        )}
      </Modal>

      <Modal
        isOpen={bulkRole !== null}
        onClose={() => setBulkRole(null)}
        title="Change role"
        headers={{
          subtitle: `For the ${chosen.filter((r) => !r.you && !r.invitation).length} people selected. Invitations and you stay as they are.`,
        }}
        actions={
          <>
            <Button variant="bordered" onPress={() => setBulkRole(null)}>
              Cancel
            </Button>
            <Button
              color="primary"
              isDisabled={bulkBusy}
              onPress={() => void onTicked("role", bulkRole ?? "")}
            >
              Change role
            </Button>
          </>
        }
      >
        <SelectField
          native
          placeholderOption={null}
          label="New role"
          description={roleShort(bulkRole ?? "")}
          value={bulkRole ?? ""}
          onChange={(value) => setBulkRole(String(value))}
          options={sortedRoles.map((r) => ({ value: r.key, label: r.label }))}
        />
      </Modal>

      <Modal
        isOpen={bulkRemoving}
        onClose={() => setBulkRemoving(false)}
        role="alertdialog"
        title={`Remove ${chosenMembers.length + chosenInvites.length} ${chosenMembers.length + chosenInvites.length === 1 ? "person" : "people"}?`}
        actions={
          <>
            <Button onPress={() => setBulkRemoving(false)}>Keep them</Button>
            <Button color="danger" isDisabled={bulkBusy} onPress={() => void onTicked("remove")}>
              Remove
            </Button>
          </>
        }
      >
        <p>
          They can no longer sign in to this site, and their invitation links stop working. Their
          pages and posts stay on your website, under their names. To give someone&apos;s posts to
          another person, remove them from their own page.
        </p>
      </Modal>

      <Modal
        isOpen={cancelling !== null}
        onClose={() => setCancelling(null)}
        role="alertdialog"
        title="Cancel this invitation?"
        actions={
          <>
            <Button variant="bordered" onPress={() => setCancelling(null)}>
              Keep
            </Button>
            <Button
              color="danger"
              onPress={() => {
                const invitation = cancelling;
                setCancelling(null);
                if (invitation)
                  void cancelInvitation(invitation).then((ok) => {
                    if (ok)
                      setNote(
                        `The invitation for ${invitation.name} is cancelled. Its link no longer works.`,
                      );
                  });
              }}
            >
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
