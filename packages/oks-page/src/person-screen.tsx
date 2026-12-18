"use client";
// One person's own page (user-person.html), opened from the Users list: who they are; their role, saved at once with Undo;
// their profile (name, email, photo, bio) with its own Save; what they did lately; how they sign in, with a password reset
// email and Sign out everywhere; and, last, Block and Remove (with who gets their pages and posts). The server decides every
// change again: nobody acts on themself here, and the last administrator can be neither demoted, blocked nor removed.
import { Modal } from "@oks-page/admin";
import type { Member, MemberActivity, MemberSignIn, RoleChoice } from "@oks-page/core";
import {
  Alert,
  Avatar,
  Button,
  Card,
  Chip,
  Dropdown,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  RadioGroupField,
  SelectField,
  TextAreaField,
  TextField,
} from "oks-ui";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { adminMove } from "./admin-navigation";
import { request } from "./admin-request";
import { loadFile } from "./media-client";
import { MediaPicker } from "./media-picker";
import { lastSignedIn, personColour, roleColour, roleShort } from "./people-words";
import { useInBrowser } from "./time-format";

const ORDER = ["administrator", "editor", "author", "contributor", "client", "subscriber"];
const place = (key: string) => ORDER.indexOf(key) + 1 || ORDER.length + 1;
const BIO_MAX = 300;
const nowMs = () => Date.now();

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="oks-l-svg" focusable="false" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICONS = {
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  joined: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  posts: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5",
  edited: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  published:
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  replied: "M4 5h16v11H9l-5 4z",
  uploaded: "M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4",
  upload: "M12 16V4M7 9l5-5 5 5M5 20h14",
  role: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z",
  tick: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12l3 3 5-6",
  shield: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
  signOut: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
};
const dots = (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
    {[5, 12, 19].map((at) => (
      <circle key={at} cx={at} cy={12} r="1.75" />
    ))}
  </svg>
);

/** "Today, 09:40", "Yesterday, 16:05", "Mon, 7 Dec" (and the year when it is not this one), in the site's time zone. */
function shortWhen(ms: number, now: number, timeZone: string | null): string {
  const zone = timeZone ? { timeZone } : {};
  const day = (t: number) => new Date(t).toLocaleDateString("en-CA", zone);
  const time = new Date(ms).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    ...zone,
  });
  if (day(ms) === day(now)) return `Today, ${time}`;
  if (day(ms) === day(now - 86_400_000)) return `Yesterday, ${time}`;
  const sameYear = day(ms).slice(0, 4) === day(now).slice(0, 4);
  return new Date(ms).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    ...zone,
  });
}

export interface PersonProfile {
  /** The id of their photo in the library, or "". */
  photo: string;
  bio: string;
}

export function PersonScreen({
  you,
  person,
  roles,
  profile,
  activity,
  signIn,
  heirs,
  emailWorks,
  timeZone,
}: {
  /** The page is the person looking at it. */
  you: boolean;
  person: Member;
  roles: RoleChoice[];
  profile: PersonProfile;
  activity: MemberActivity;
  signIn: MemberSignIn;
  /** The people who may get this person's pages and posts when they are removed. */
  heirs: { userId: string; name: string }[];
  emailWorks: boolean;
  timeZone: string | null;
}) {
  const router = useRouter();
  const inBrowser = useInBrowser();
  const first = person.name.split(" ")[0] || person.name;
  const sorted = [...roles].sort((a, b) => place(a.key) - place(b.key));

  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState("");
  // The role saves at once; Undo puts the one before back.
  const [role, setRole] = useState(person.roleKey);
  const [before, setBefore] = useState<string | null>(null);
  const [roleBusy, setRoleBusy] = useState(false);
  // The profile has its own Save.
  const saved = { name: person.name, email: person.email, photo: profile.photo, bio: profile.bio };
  const [kept, setKept] = useState(saved);
  const [form, setForm] = useState(saved);
  const [profileProblem, setProfileProblem] = useState<{ text: string; field?: string } | null>(
    null,
  );
  const [profileBusy, setProfileBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [loadedPhoto, setPhotoUrl] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(signIn.blockedAt !== null);
  const [sessions, setSessions] = useState(signIn.sessions);
  const [asking, setAsking] = useState<"block" | "remove" | "signOut" | null>(null);
  const [giveTo, setGiveTo] = useState("");
  const [busy, setBusy] = useState(false);

  // The chosen photo's address, asked for whenever the choice changes.
  useEffect(() => {
    let current = true;
    if (!form.photo) return;
    void loadFile(form.photo)
      .then(({ item }) => {
        if (current) setPhotoUrl(item.url);
      })
      .catch(() => {
        if (current) setPhotoUrl(null);
      });
    return () => {
      current = false;
    };
  }, [form.photo]);

  async function patch(json: unknown) {
    return request<Record<string, unknown>>(`/api/admin/users/${person.userId}`, {
      method: "PATCH",
      json,
      fallback: "It did not work. Try again.",
    });
  }

  async function chooseRole(next: string, undo = false) {
    if (next === role) return;
    const was = role;
    setProblem(null);
    // The choice shows at once; a refusal puts the old one back.
    setRole(next);
    setRoleBusy(true);
    const answer = await patch({ role: next });
    setRoleBusy(false);
    if (!answer.ok) {
      setRole(was);
      return setProblem(answer.message);
    }
    setBefore(undo ? null : was);
    router.refresh();
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setProfileProblem(null);
    setNote("");
    const changed = Object.fromEntries(
      (Object.keys(form) as (keyof typeof form)[])
        .filter((k) => form[k] !== kept[k])
        .map((k) => [k, form[k]]),
    );
    if (Object.keys(changed).length === 0) return;
    setProfileBusy(true);
    const answer = await patch({ profile: changed });
    setProfileBusy(false);
    if (!answer.ok) {
      const field = (answer.body as { error?: { field?: unknown } } | null)?.error?.field;
      return setProfileProblem({
        text: answer.message,
        ...(typeof field === "string" ? { field } : {}),
      });
    }
    setKept(form);
    setNote(
      "email" in changed
        ? `The profile is saved. ${first} now signs in with ${form.email}.${emailWorks ? ` The old address is told.` : ""}`
        : "The profile is saved.",
    );
    router.refresh();
  }

  async function act(what: "block" | "unblock" | "signOut" | "reset" | "remove") {
    setProblem(null);
    setNote("");
    setBusy(true);
    if (what === "remove") {
      const answer = await request(`/api/admin/users/${person.userId}`, {
        method: "DELETE",
        json: giveTo ? { giveTo } : {},
        fallback: "It did not work. Try again.",
      });
      setBusy(false);
      setAsking(null);
      if (!answer.ok) return setProblem(answer.message);
      adminMove("/admin/users");
      return;
    }
    const answer = await patch(
      what === "block" || what === "unblock"
        ? { blocked: what === "block" }
        : what === "signOut"
          ? { signOut: true }
          : { resetPassword: true },
    );
    setBusy(false);
    setAsking(null);
    if (!answer.ok) return setProblem(answer.message);
    if (what === "block") {
      setBlocked(true);
      setSessions(0);
      setNote(`${first} is blocked and signed out everywhere. Nothing is deleted.`);
    } else if (what === "unblock") {
      setBlocked(false);
      setNote(`${first} is unblocked and can sign in again.`);
    } else if (what === "signOut") {
      setSessions(0);
      setNote(`${first} is signed out on every device. They can sign in again.`);
    } else setNote(`A link to choose a new password is on its way to ${person.email}.`);
    router.refresh();
  }

  const status = blocked ? "Blocked" : "Active";
  const lastActive = inBrowser
    ? lastSignedIn(person.lastSignedInAt, nowMs(), timeZone ?? undefined, you)
    : "";
  // With no photo chosen, no address shows (the last one loaded may still be kept).
  const photoUrl = form.photo ? loadedPhoto : null;
  const changes = (Object.keys(form) as (keyof typeof form)[]).some((k) => form[k] !== kept[k]);
  const fieldProblem = (field: string) =>
    profileProblem?.field === field ? profileProblem.text : undefined;
  const activityWords = (item: MemberActivity["items"][number]) => {
    const link = (
      <a
        href={
          item.entryType === "page" || item.entryType === "post"
            ? `/admin/${item.entryType}s/${item.entryId}`
            : `/admin/content/${item.entryType}/${item.entryId}`
        }
      >
        {item.title || "(no title)"}
      </a>
    );
    if (item.kind === "published") return <>Published {link}</>;
    if (item.kind === "edited") return <>Edited {link}</>;
    if (item.kind === "replied")
      return <>{item.title ? `Replied to ${item.title}` : "Wrote a comment"}</>;
    return <>{`Uploaded ${item.count} ${item.count === 1 ? "file" : "files"}`}</>;
  };

  return (
    <div className="oks-person">
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <p className="oks-status-line" role="status">
        {note}
      </p>

      <Card as="section" aria-labelledby="person-name" className="oks-pp-head">
        <span aria-hidden="true">
          <Avatar
            size="lg"
            color={personColour(person.name)}
            colorDepth={100}
            name={kept.name || "?"}
            {...(photoUrl && kept.photo ? { src: photoUrl } : {})}
            className="oks-pp-face"
          />
        </span>
        <div className="oks-pp-who">
          <div className="oks-pp-title">
            <h1 id="person-name">{kept.name}</h1>
            <Chip size="sm" variant="soft" color={roleColour(role)}>
              {roles.find((r) => r.key === role)?.label ?? person.roleLabel}
            </Chip>
            <Chip
              size="sm"
              variant="soft"
              color={blocked ? "default" : "success"}
              startContent={<span className="oks-l-dot" aria-hidden="true" />}
            >
              {status}
            </Chip>
            {you ? (
              <Chip size="sm" variant="soft" color="primary">
                You
              </Chip>
            ) : null}
          </div>
          <ul className="oks-pp-facts">
            <li>
              <Icon d={ICONS.mail} />
              {kept.email}
            </li>
            <li>
              <Icon d={ICONS.joined} />
              {inBrowser
                ? `Joined ${new Date(person.joinedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", ...(timeZone ? { timeZone } : {}) })}`
                : ""}
            </li>
            <li>
              <Icon d={ICONS.clock} />
              {person.lastSignedInAt === null && !you
                ? "Never signed in"
                : `Last active ${lastActive.charAt(0).toLowerCase()}${lastActive.slice(1)}`}
            </li>
          </ul>
        </div>
        <div className="oks-pp-actions">
          {person.writes || person.entries > 0 ? (
            <Button
              variant="bordered"
              startContent={<Icon d={ICONS.posts} />}
              href={`/admin/posts?author=${encodeURIComponent(person.name)}`}
            >
              {`Posts by ${first}`}
            </Button>
          ) : null}
          {you ? null : (
            <Dropdown placement="bottom-end">
              <DropdownTrigger>
                <Button variant="bordered" isIconOnly aria-label={`More for ${person.name}`}>
                  {dots}
                </Button>
              </DropdownTrigger>
              <DropdownMenu aria-label={`More for ${person.name}`}>
                {[
                  ...(emailWorks && !blocked
                    ? [
                        <DropdownItem key="reset" onAction={() => void act("reset")}>
                          Send password reset email
                        </DropdownItem>,
                      ]
                    : []),
                  <DropdownItem key="signOut" onAction={() => setAsking("signOut")}>
                    Sign out everywhere
                  </DropdownItem>,
                  blocked ? (
                    <DropdownItem key="unblock" onAction={() => void act("unblock")}>
                      {`Unblock ${first}`}
                    </DropdownItem>
                  ) : (
                    <DropdownItem key="block" onAction={() => setAsking("block")}>
                      {`Block ${first}`}
                    </DropdownItem>
                  ),
                  <DropdownItem key="remove" onAction={() => setAsking("remove")}>
                    {`Remove ${first}…`}
                  </DropdownItem>,
                ]}
              </DropdownMenu>
            </Dropdown>
          )}
        </div>
      </Card>

      <div className="oks-pp-body">
        <div className="oks-pp-main">
          <Card as="section" aria-labelledby="pp-role" className="oks-pp-card">
            <div className="oks-pp-card-head">
              <div>
                <h2 id="pp-role">Role</h2>
                <p>{`What ${first} can see and change in this admin.`}</p>
              </div>
              <a href="/admin/users?view=roles">Compare roles</a>
            </div>
            <RadioGroupField
              label={`Role of ${person.name}`}
              name="role"
              className="oks-u-roles-pick"
              value={role}
              disabled={roleBusy || you}
              onChange={(next) => void chooseRole(next)}
              options={sorted.map((r) => ({
                value: r.key,
                label: (
                  <span className="oks-u-role">
                    <b>{r.label}</b>
                    <small>{roleShort(r.key)}</small>
                  </span>
                ),
              }))}
            />
            <div className="oks-pp-role-foot">
              <p>
                <Icon d={ICONS.role} />
                <span>
                  Need something in between?{" "}
                  <a href="/admin/users?view=roles&role=new">Make a new role</a>
                </span>
              </p>
              {you ? (
                <p className="oks-l-muted">Another administrator can change your role.</p>
              ) : before !== null ? (
                <p className="oks-pp-saved">
                  <Icon d={ICONS.tick} />
                  Role saved ·{" "}
                  <Button
                    variant="link"
                    size="sm"
                    isDisabled={roleBusy}
                    onPress={() => void chooseRole(before, true)}
                  >
                    Undo
                  </Button>
                </p>
              ) : null}
            </div>
          </Card>

          <Card as="section" aria-labelledby="pp-profile" className="oks-pp-card">
            <div className="oks-pp-card-head">
              <div>
                <h2 id="pp-profile">Profile</h2>
                <p>Their name, photo and a few words about them.</p>
              </div>
            </div>
            {you ? (
              <p>
                This is you. Change your profile in <a href="/admin/account">Your account</a>.
              </p>
            ) : (
              <form className="oks-pp-profile" onSubmit={(event) => void saveProfile(event)}>
                {profileProblem && !profileProblem.field ? (
                  <Alert color="danger" title="Not saved" description={profileProblem.text} />
                ) : null}
                <div className="oks-pp-photo">
                  <span aria-hidden="true">
                    <Avatar
                      size="md"
                      color={personColour(person.name)}
                      colorDepth={100}
                      name={form.name || "?"}
                      {...(photoUrl ? { src: photoUrl } : {})}
                    />
                  </span>
                  <Button
                    variant="bordered"
                    size="sm"
                    startContent={<Icon d={ICONS.upload} />}
                    onPress={() => setPicking(true)}
                  >
                    {form.photo ? "Change picture" : "Choose a picture"}
                  </Button>
                  {form.photo ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      color="danger"
                      onPress={() => setForm({ ...form, photo: "" })}
                    >
                      Remove picture
                    </Button>
                  ) : null}
                </div>
                <div className="oks-u-pair">
                  <TextField
                    label="Name"
                    required
                    value={form.name}
                    onChange={(name) => setForm({ ...form, name })}
                    {...(fieldProblem("name") ? { error: fieldProblem("name") } : {})}
                  />
                  <TextField
                    label="Email"
                    type="email"
                    required
                    value={form.email}
                    onChange={(email) => setForm({ ...form, email })}
                    description={`${first} signs in with it.`}
                    {...(fieldProblem("email") ? { error: fieldProblem("email") } : {})}
                  />
                </div>
                <TextAreaField
                  label={`About ${first}`}
                  description={`Optional, at most ${BIO_MAX} characters.`}
                  value={form.bio}
                  maxLength={BIO_MAX}
                  rows={3}
                  onChange={(bio: string) => setForm({ ...form, bio })}
                  {...(fieldProblem("bio") ? { error: fieldProblem("bio") } : {})}
                />
                <div className="oks-pp-form-foot">
                  <Button
                    variant="bordered"
                    isDisabled={!changes || profileBusy}
                    onPress={() => {
                      setForm(kept);
                      setProfileProblem(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" color="primary" isDisabled={!changes || profileBusy}>
                    Save profile
                  </Button>
                </div>
              </form>
            )}
          </Card>

          {you ? null : (
            <Card as="section" aria-labelledby="pp-remove" className="oks-pp-card oks-pp-last">
              <div className="oks-pp-card-head">
                <div>
                  <h2 id="pp-remove">Remove access</h2>
                  <p>Their pages and posts stay on your website.</p>
                </div>
              </div>
              <div className="oks-pp-danger">
                <div>
                  <b>{blocked ? `Unblock ${first}` : `Block ${first}`}</b>
                  <span>
                    {blocked
                      ? "They are blocked: they cannot sign in. Unblock them to let them in again."
                      : "They can't sign in until you unblock them. Nothing is deleted."}
                  </span>
                </div>
                <Button
                  variant="bordered"
                  isDisabled={busy}
                  onPress={() => (blocked ? void act("unblock") : setAsking("block"))}
                >
                  {blocked ? "Unblock" : "Block"}
                </Button>
              </div>
              <div className="oks-pp-danger">
                <div>
                  <b>{`Remove ${first}`}</b>
                  <span>
                    {person.entries > 0
                      ? `Takes them out of this site. You choose who gets their ${person.entries} ${person.entries === 1 ? "page or post" : "pages and posts"}.`
                      : "Takes them out of this site. Their account is kept."}
                  </span>
                </div>
                <Button variant="bordered" color="danger" onPress={() => setAsking("remove")}>
                  Remove…
                </Button>
              </div>
            </Card>
          )}
        </div>

        <div className="oks-pp-side">
          <Card as="section" aria-labelledby="pp-activity" className="oks-pp-card">
            <h2 id="pp-activity">Activity</h2>
            <dl className="oks-pp-counts">
              <div>
                <dt>Posts</dt>
                <dd>{activity.posts}</dd>
              </div>
              <div>
                <dt>Pages</dt>
                <dd>{activity.pages}</dd>
              </div>
              <div>
                <dt>Comment replies</dt>
                <dd>{activity.replies}</dd>
              </div>
            </dl>
            {activity.items.length === 0 ? (
              <p className="oks-l-muted">Nothing yet.</p>
            ) : (
              <ul className="oks-pp-activity">
                {activity.items.map((item, i) => (
                  <li key={i}>
                    <span className="oks-pp-activity-mark" aria-hidden="true">
                      <Icon d={ICONS[item.kind]} />
                    </span>
                    <span>
                      <span className="oks-pp-activity-what">{activityWords(item)}</span>
                      <time dateTime={new Date(item.at).toISOString()}>
                        {inBrowser ? shortWhen(item.at, nowMs(), timeZone) : ""}
                      </time>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {activity.posts + activity.pages > 0 ? (
              <a href={`/admin/posts?author=${encodeURIComponent(person.name)}`}>
                {`All posts by ${first}`}
              </a>
            ) : null}
          </Card>

          <Card as="section" aria-labelledby="pp-security" className="oks-pp-card">
            <h2 id="pp-security">Sign-in and security</h2>
            <dl className="oks-pp-rows">
              <div>
                <dt>Two-step sign-in</dt>
                <dd>
                  {!person.usesAdmin ? (
                    <span className="oks-l-muted">Not used</span>
                  ) : person.twoFactor ? (
                    <span className="oks-pp-on">
                      <Icon d={ICONS.shield} />
                      On
                    </span>
                  ) : (
                    <span className="oks-pp-off">Off</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Last sign-in</dt>
                <dd>
                  {signIn.lastSeenAt === null
                    ? "Never"
                    : `${inBrowser ? shortWhen(signIn.lastSeenAt, nowMs(), timeZone) : ""}${signIn.lastDevice ? ` · ${signIn.lastDevice}` : ""}`}
                </dd>
              </div>
              <div>
                <dt>Signed in on</dt>
                <dd>
                  {sessions === 0
                    ? "No device now"
                    : sessions === 1
                      ? "1 device"
                      : `${sessions} devices`}
                </dd>
              </div>
            </dl>
            {you ? null : (
              <div className="oks-pp-security-actions">
                {emailWorks ? (
                  <Button
                    variant="bordered"
                    size="sm"
                    startContent={<Icon d={ICONS.mail} />}
                    isDisabled={busy || blocked}
                    onPress={() => void act("reset")}
                  >
                    Send password reset email
                  </Button>
                ) : null}
                <Button
                  variant="bordered"
                  size="sm"
                  startContent={<Icon d={ICONS.signOut} />}
                  isDisabled={busy || sessions === 0}
                  onPress={() => setAsking("signOut")}
                >
                  Sign out everywhere
                </Button>
              </div>
            )}
            <p className="oks-pp-lock">
              <Icon d={ICONS.lock} />
              {you
                ? "Change your password and sign-in in Your account."
                : `You never see or set ${first}'s password. They choose it themselves.${emailWorks ? "" : " Set up email to send them a reset link."}`}
            </p>
          </Card>
        </div>
      </div>

      <MediaPicker
        isOpen={picking}
        onClose={() => setPicking(false)}
        title={`Choose a picture for ${first}`}
        pickLabel="Use this picture"
        onPick={(item) => {
          setPicking(false);
          setForm({ ...form, photo: item.id });
        }}
      />

      <Modal
        isOpen={asking === "block"}
        onClose={() => setAsking(null)}
        role="alertdialog"
        title={`Block ${person.name}?`}
        actions={
          <>
            <Button onPress={() => setAsking(null)}>Keep access</Button>
            <Button color="danger" isDisabled={busy} onPress={() => void act("block")}>
              Block
            </Button>
          </>
        }
      >
        <p>
          {`${first} is signed out on every device at once and cannot sign in until you unblock them. Nothing they made is deleted.`}
        </p>
      </Modal>

      <Modal
        isOpen={asking === "signOut"}
        onClose={() => setAsking(null)}
        role="alertdialog"
        title="Sign out everywhere?"
        actions={
          <>
            <Button variant="bordered" onPress={() => setAsking(null)}>
              Cancel
            </Button>
            <Button color="primary" isDisabled={busy} onPress={() => void act("signOut")}>
              Sign out everywhere
            </Button>
          </>
        }
      >
        <p>{`${first} is signed out on every device. They can sign in again with their password.`}</p>
      </Modal>

      <Modal
        isOpen={asking === "remove"}
        onClose={() => setAsking(null)}
        role="alertdialog"
        title={`Remove ${person.name}?`}
        actions={
          <>
            <Button variant="bordered" onPress={() => setAsking(null)}>
              Keep
            </Button>
            <Button color="danger" isDisabled={busy} onPress={() => void act("remove")}>
              Remove
            </Button>
          </>
        }
      >
        <p>{`${first} can no longer sign in to this site. Their account is kept.`}</p>
        {person.entries > 0 ? (
          <SelectField
            native
            placeholderOption={null}
            label={`Who gets ${first}'s ${person.entries} ${person.entries === 1 ? "page or post" : "pages and posts"}?`}
            value={giveTo}
            onChange={(value) => setGiveTo(String(value))}
            options={[
              { value: "", label: `Keep them under ${first}'s name` },
              ...heirs.map((h) => ({ value: h.userId, label: h.name })),
            ]}
          />
        ) : null}
      </Modal>
    </div>
  );
}
