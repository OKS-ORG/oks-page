// The lines of the dashboard's "Needs attention" card, made from what the site knows. Pure code: no database, so every line
// and who sees it is tested on its own.
import type { HealthResult } from "@oks-page/core";

export type NeedKind = "info" | "warn" | "err";
export type NeedIcon = "mail" | "shield" | "refresh" | "comments" | "clock" | "warn";

export interface NeedItem {
  key: string;
  kind: NeedKind;
  icon: NeedIcon;
  title: string;
  text: string;
  /** A time the browser writes after the text ("yesterday"), because only it knows the reader's own clock. */
  since?: string;
  action: string;
  href: string;
}

export interface NeedFacts {
  canManageSettings: boolean;
  emailWorks: boolean;
  /** Set when emails keep failing. */
  emailProblem: string | null;
  /** Hosts whose stylesheets a browser refused on a public page. */
  blockedStyles: string[];
  /** What Site health found and nobody has hidden. */
  health: HealthResult[];
  /** Comments waiting, for a person who decides on them. */
  comments: { count: number; oldest: string | null } | null;
  /** Entries waiting for review, for a person who may publish them. */
  waiting: { count: number; href: string } | null;
  /** The longest untouched draft this person may open, when it is a week old or more. */
  oldDraft: { title: string; days: number; by: string; href: string } | null;
}

/** The dashboard writes its own lines for email, so Site health's are left out. */
const OWN_LINES = new Set(["email-setup", "email-sending"]);

const iconOf = (r: HealthResult): NeedIcon =>
  r.area === "Security" ? "shield" : r.area === "Updates" ? "refresh" : "warn";

export function needsList(f: NeedFacts): NeedItem[] {
  const out: NeedItem[] = [];
  const bad = (level: "red" | "amber") =>
    f.canManageSettings
      ? f.health
          .filter((r) => r.level === level && !OWN_LINES.has(r.key))
          .map((r): NeedItem => ({
            key: `health:${r.key}`,
            kind: level === "red" ? "err" : "warn",
            icon: iconOf(r),
            title: r.title,
            text: r.text,
            action: r.fix?.label ?? "Open",
            href: r.fix?.href ?? "/admin/tools/health",
          }))
      : [];
  // What is broken comes first, then what is missing, then the day's work.
  out.push(...bad("red"));
  if (f.canManageSettings && f.emailProblem)
    out.push({
      key: "email-problem",
      kind: "err",
      icon: "mail",
      title: "Emails are not going out",
      text: f.emailProblem,
      action: "Open the email settings",
      href: "/admin/settings/email",
    });
  if (f.canManageSettings && f.blockedStyles.length > 0) {
    const hosts = f.blockedStyles.slice(0, 3).join(", ");
    const more = f.blockedStyles.length > 3 ? ` and ${f.blockedStyles.length - 3} more` : "";
    const them = f.blockedStyles.length === 1 ? "that host" : "those hosts";
    out.push({
      key: "styles",
      kind: "warn",
      icon: "warn",
      title: "A stylesheet was blocked on a public page",
      text: `Visitors' browsers refused to load styles from ${hosts}${more}. You can allow ${them} if you trust ${them}.`,
      action: "Open the security settings",
      href: "/admin/settings/security",
    });
  }
  if (f.canManageSettings && !f.emailWorks)
    out.push({
      key: "email",
      kind: "info",
      icon: "mail",
      title: "Email is not set up",
      text: "Password reset and invitations by email are off.",
      action: "Set up email",
      href: "/admin/settings/email",
    });
  out.push(...bad("amber"));
  if (f.comments && f.comments.count > 0)
    out.push({
      key: "comments",
      kind: "info",
      icon: "comments",
      title: `${f.comments.count} ${f.comments.count === 1 ? "comment" : "comments"} to review`,
      text: f.comments.oldest ? "The oldest is from" : "Waiting for a decision",
      ...(f.comments.oldest ? { since: f.comments.oldest } : {}),
      action: "Open",
      href: "/admin/comments",
    });
  if (f.waiting && f.waiting.count > 0)
    out.push({
      key: "waiting",
      kind: "info",
      icon: "clock",
      title: `${f.waiting.count} waiting for review`,
      text: "Written and waiting to be published.",
      action: "Open",
      href: f.waiting.href,
    });
  if (f.oldDraft)
    out.push({
      key: "draft",
      kind: "warn",
      icon: "clock",
      title: `${f.oldDraft.title || "(no title)"} draft is ${f.oldDraft.days} days old`,
      text: `Last edited by ${f.oldDraft.by}`,
      action: "Open",
      href: f.oldDraft.href,
    });
  return out;
}
