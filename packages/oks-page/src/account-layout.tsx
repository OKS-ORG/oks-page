// "Your account" as the boards lay it out: the sentence under the title, the parts of your own account as tabs, and the chosen
// part's cards under them.
import type { ReactNode } from "react";

const PARTS = [
  { key: "profile", label: "Profile", href: "/admin/account/profile" },
  { key: "account", label: "Sign-in and security", href: "/admin/account" },
  { key: "appearance", label: "Appearance", href: "/admin/account/appearance" },
];

export function AccountLayout({
  current,
  line,
  children,
}: {
  current: "profile" | "account" | "appearance";
  /** The sentence under the title: what this part of the account is for. */
  line: string;
  children: ReactNode;
}) {
  return (
    <div className="oks-me-main">
      <p className="oks-list-summary">{line}</p>
      <nav aria-label="Your account" className="oks-link-tabs oks-account-tabs">
        {PARTS.map((part) => (
          <a
            key={part.key}
            href={part.href}
            {...(part.key === current ? { "aria-current": "page" as const } : {})}
          >
            {part.label}
          </a>
        ))}
      </nav>
      {children}
    </div>
  );
}
