// "Your account" as the approved boards lay it out (account-profile.html, account-security.html, account-appearance.html):
// the person at the top with the three parts of their account as tabs, the chosen part's cards, and on wide screens a card
// with their place on this site.
import type { ReactNode } from "react";
import { AdminFrame } from "./admin-frame";

export interface AccountPerson {
  name: string;
  email: string;
  photo: string | null;
  roleLabel: string;
  joinedAt: number | null;
  lastSignedInAt: number | null;
  entries: number;
}

const ICON = {
  profile: "M12 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8M5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1",
  account:
    "M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM8 11V7a4 4 0 0 1 8 0v4",
  appearance:
    "M12 21a9 9 0 0 1 0-18c4.97 0 9 3.58 9 8c0 1.06-.47 2.08-1.31 2.83c-.84.75-1.98 1.17-3.16 1.17H14a2 2 0 0 0-1 3.75A1.3 1.3 0 0 1 12 21M7.5 10.5h.01M12 7.5h.01M16.5 10.5h.01",
};

const PARTS = [
  { key: "profile", label: "Profile", href: "/admin/account/profile" },
  { key: "account", label: "Sign-in and security", href: "/admin/account" },
  { key: "appearance", label: "Appearance", href: "/admin/account/appearance" },
] as const;

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

function lastSeen(at: number | null): string {
  if (at === null) return "Not yet";
  const day = new Date(at).toDateString();
  return day === new Date().toDateString()
    ? `Today, ${TIME.format(at)}`
    : `${DAY.format(at)}, ${TIME.format(at)}`;
}

export function AccountFace({
  name,
  photo,
  size,
}: {
  name: string;
  photo: string | null;
  size: 52 | 56;
}) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join("") || "?";
  return photo ? (
    <img src={photo} alt="" width={size} height={size} className="oks-you-face" />
  ) : (
    <span className="oks-you-face" data-size={size} aria-hidden="true">
      {initials}
    </span>
  );
}

export function AccountLayout({
  current,
  line,
  person,
  children,
}: {
  current: "profile" | "account" | "appearance";
  /** The sentence under the title: what this part of the account is for. */
  line: string;
  person: AccountPerson;
  children: ReactNode;
}) {
  return (
    <AdminFrame title="Your account" subtitle={line}>
      <div className="oks-you">
        <section className="oks-you-head" aria-label="You">
          <div className="oks-you-who">
            <AccountFace name={person.name} photo={person.photo} size={52} />
            <div>
              <b>{person.name}</b>
              <span>{`${person.roleLabel || "Member"} · ${person.email}`}</span>
            </div>
          </div>
          <nav aria-label="Your account" className="oks-you-tabs">
            {PARTS.map((part) => (
              <a
                key={part.key}
                href={part.href}
                {...(part.key === current ? { "aria-current": "page" as const } : {})}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={ICON[part.key]} />
                </svg>
                {part.label}
              </a>
            ))}
          </nav>
        </section>
        <div className="oks-you-body">
          <div className="oks-set-form oks-you-main">{children}</div>
          <aside className="oks-set-card oks-you-side" aria-labelledby="account-place">
            <h2 id="account-place">Your place on this site</h2>
            <dl>
              <div>
                <dt>Role</dt>
                <dd>
                  <span className="oks-you-role">{person.roleLabel || "Member"}</span>
                </dd>
              </div>
              <div>
                <dt>Member since</dt>
                <dd>{person.joinedAt === null ? "Not known" : DAY.format(person.joinedAt)}</dd>
              </div>
              <div>
                <dt>Last signed in</dt>
                <dd>{lastSeen(person.lastSignedInAt)}</dd>
              </div>
              <div>
                <dt>Entries written</dt>
                <dd>{person.entries}</dd>
              </div>
            </dl>
            <p>Only an administrator can change a role, in Users.</p>
          </aside>
        </div>
      </div>
    </AdminFrame>
  );
}
