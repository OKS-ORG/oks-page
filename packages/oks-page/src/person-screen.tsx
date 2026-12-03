"use client";
// One person's own page (opened from the Users list): who they are, their role, what they wrote, and taking them out of
// the site. The server decides every change again; the last administrator cannot be demoted or removed.
import { Modal, ScreenHead } from "@oks-page/admin";
import type { Member, MemberEntry, RoleChoice } from "@oks-page/core";
import { Alert, Button, Card, Chip, SelectField } from "oks-ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { lastSignedIn, roleLine } from "./people-words";
import { useInBrowser, useWhen } from "./time-format";

const STATUS_WORDS: Record<string, string> = {
  published: "Published",
  draft: "Draft",
  scheduled: "Scheduled",
  pending: "Waiting for review",
  private: "Private",
};

const addressOf = (entry: MemberEntry) =>
  entry.type === "page" || entry.type === "post"
    ? `/admin/${entry.type}s/${entry.id}`
    : `/admin/content/${entry.type}/${entry.id}`;

export function PersonScreen({
  you,
  person,
  roles,
  entries,
  timeZone,
}: {
  /** The page is the person looking at it. */
  you: boolean;
  person: Member;
  roles: RoleChoice[];
  entries: MemberEntry[];
  timeZone: string | null;
}) {
  const router = useRouter();
  const inBrowser = useInBrowser();
  const written = useWhen(timeZone);
  const when = (ms: number) => written(new Date(ms).toISOString());
  const [role, setRole] = useState(person.roleKey);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [removing, setRemoving] = useState(false);

  async function send(method: "PATCH" | "DELETE", body?: unknown): Promise<boolean> {
    setProblem(null);
    setNote("");
    try {
      const response = await fetch(`/api/admin/users/${person.userId}`, {
        method,
        headers: { "content-type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (response.ok) return true;
      const answer = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setProblem(answer?.error?.message ?? "It did not work. Try again.");
    } catch {
      setProblem("The site could not be reached. Check your connection and try again.");
    }
    return false;
  }

  async function choose(next: string) {
    if (!(await send("PATCH", { role: next }))) return;
    setRole(next);
    setNote(`${person.name} is now: ${roles.find((r) => r.key === next)?.label ?? next}.`);
    router.refresh();
  }

  return (
    <>
      <ScreenHead
        title={person.name}
        subtitle={you ? `${person.email} (you)` : person.email}
        actions={
          <Button variant="bordered" href="/admin/users">
            Back to Users
          </Button>
        }
      />
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <p className="oks-status-line" role="status">
        {note}
      </p>
      <div className="oks-person-page">
        <Card as="section" aria-label="About" className="oks-person-card">
          <h2>About</h2>
          <dl className="oks-facts">
            <dt>Email</dt>
            <dd>{person.email}</dd>
            <dt>Joined</dt>
            <dd>{when(person.joinedAt)}</dd>
            <dt>Last signed in</dt>
            <dd>
              {inBrowser
                ? lastSignedIn(person.lastSignedInAt, Date.now(), timeZone ?? undefined, you)
                : ""}
            </dd>
            <dt>Two-factor sign-in</dt>
            <dd>
              <Chip
                size="sm"
                variant="soft"
                color={!person.usesAdmin ? "default" : person.twoFactor ? "success" : "warning"}
              >
                {!person.usesAdmin ? "Not used" : person.twoFactor ? "On" : "Off"}
              </Chip>
            </dd>
          </dl>
        </Card>
        <Card as="section" aria-label="Role" className="oks-person-card">
          <h2>Role</h2>
          <SelectField
            native
            placeholderOption={null}
            label={`Role of ${person.name}`}
            value={role}
            onChange={(next) => void choose(String(next))}
            options={roles.map((r) => ({ value: r.key, label: r.label }))}
          />
          {roleLine(role) ? <p className="oks-list-path">{roleLine(role)}</p> : null}
        </Card>
        <Card as="section" aria-label="Pages and posts" className="oks-person-card">
          <h2>Pages and posts</h2>
          {entries.length === 0 ? (
            <p>Nothing written yet.</p>
          ) : (
            <ul className="oks-written">
              {entries.map((entry) => (
                <li key={entry.id}>
                  <span>
                    <a className="oks-list-title" href={addressOf(entry)}>
                      {entry.title}
                    </a>
                    <span className="oks-list-path">
                      {entry.type === "page" ? "Page" : entry.type === "post" ? "Post" : entry.type}
                      {" · "}
                      {when(entry.updatedAt)}
                    </span>
                  </span>
                  <Chip
                    size="sm"
                    variant="soft"
                    color={
                      entry.status === "published"
                        ? "success"
                        : entry.status === "draft"
                          ? "warning"
                          : "primary"
                    }
                  >
                    {STATUS_WORDS[entry.status] ?? entry.status}
                  </Chip>
                </li>
              ))}
            </ul>
          )}
          {person.entries > entries.length ? (
            <p className="oks-list-path">
              {`The ${entries.length} changed last of ${person.entries}. `}
              <a href={`/admin/posts?author=${encodeURIComponent(person.name)}`}>
                {`All posts by ${person.name}`}
              </a>
            </p>
          ) : null}
        </Card>
        {you ? null : (
          <Card as="section" aria-label="Remove" className="oks-person-card">
            <h2>Remove from this site</h2>
            <p>
              {person.name} can no longer sign in to the admin of this site. Their account and
              everything they wrote stay.
            </p>
            <Button variant="bordered" color="danger" onPress={() => setRemoving(true)}>
              {`Remove ${person.name}`}
            </Button>
          </Card>
        )}
      </div>
      <Modal
        isOpen={removing}
        onClose={() => setRemoving(false)}
        role="alertdialog"
        title="Remove this person?"
        actions={
          <>
            <Button onPress={() => setRemoving(false)}>Keep</Button>
            <Button
              color="danger"
              onPress={() =>
                void send("DELETE").then((gone) => {
                  setRemoving(false);
                  if (gone) window.location.assign("/admin/users");
                })
              }
            >
              Remove
            </Button>
          </>
        }
      >
        <p>
          {person.name} can no longer sign in to the admin of this site. Their account and
          everything they wrote stay.
        </p>
      </Modal>
    </>
  );
}
