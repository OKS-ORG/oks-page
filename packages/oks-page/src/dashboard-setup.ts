// "Finish setting up your site" on the dashboard (the approved design): five things a new site should have, each read from
// what the site knows. What is left of them stands in the same list as the rest that needs attention. Pure code.
import type { NeedItem } from "./dashboard-needs";

export interface SetupFacts {
  emailWorks: boolean;
  /** Every administrator signs in with two factors. */
  twoFactor: boolean;
  /** A backup that passed its check exists. */
  backup: boolean;
  privacyPage: boolean;
  /** The public address starts with https. */
  secure: boolean;
}

export interface SetupState {
  done: number;
  total: number;
}

/** For each step: the lines of the list that already say it, and the line to add when none does. */
const STEPS: { fact: keyof SetupFacts; said: string[]; line: NeedItem }[] = [
  {
    fact: "emailWorks",
    said: ["email", "email-problem"],
    line: {
      key: "email",
      kind: "info",
      icon: "mail",
      title: "Email is not set up",
      text: "Password reset and invitations by email are off.",
      action: "Set up email",
      href: "/admin/settings/email",
    },
  },
  {
    fact: "twoFactor",
    said: ["health:two-factor"],
    line: {
      key: "health:two-factor",
      kind: "warn",
      icon: "shield",
      title: "Turn on two-factor sign-in",
      text: "Protect the accounts that can change everything with a code from a phone.",
      action: "Your account",
      href: "/admin/account",
    },
  },
  {
    fact: "backup",
    said: ["health:backups"],
    line: {
      key: "health:backups",
      kind: "warn",
      icon: "warn",
      title: "No backup was ever made",
      text: "A backup is the way back if something goes wrong.",
      action: "Backups",
      href: "/admin/tools/backups",
    },
  },
  {
    fact: "privacyPage",
    said: [],
    line: {
      key: "privacy-page",
      kind: "info",
      icon: "shield",
      title: "Choose your privacy page",
      text: "It tells visitors what the site keeps about them. A draft can be written for you.",
      action: "Add it",
      href: "/admin/settings/privacy",
    },
  },
  {
    fact: "secure",
    said: ["health:https"],
    line: {
      key: "health:https",
      kind: "warn",
      icon: "shield",
      title: "Use a secure address",
      text: "Visitors and people who sign in are protected only over https.",
      action: "Domains",
      href: "/admin/settings/domains",
    },
  },
];

/** The setup that is left, or null when all of it is done. `needs` gains a line for each step it does not say yet. */
export function setupOf(
  needs: NeedItem[],
  facts: SetupFacts,
): { state: SetupState; needs: NeedItem[] } | null {
  const left = STEPS.filter((step) => !facts[step.fact]);
  if (left.length === 0) return null;
  const missing = left
    .filter((step) => !needs.some((n) => step.said.includes(n.key)))
    .map((step) => step.line);
  return {
    state: { done: STEPS.length - left.length, total: STEPS.length },
    needs: [...needs, ...missing],
  };
}
