"use client";
// The setup wizard (Batch 9 of the approved boards, "Installer and setup wizard"): five steps. 1 Your site (name, tagline,
// language, what it is for); 2 Account (name, email, password, and two-factor offered there: its scan and its backup codes
// follow as 2b and 2c); 3 Look (how the admin looks: a look, a colour, the logo, with a preview); 4 Content (sample pages or
// an empty site); 5 Done. The site and the account are made when step 2 is sent, because two-factor sign-in, the admin's
// look and the logo belong to the account and the site; sample pages are added at step 4 by their own route.
import type { SiteLanguageChoice } from "@oks-page/core";
import { Alert, Button, PasswordField, SelectField, SwitchField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { adminMove } from "./admin-navigation";
import { ChoiceCard } from "./choice-card";
import type { InstallerAnswers } from "./installer-answers";
import { PasswordStrength } from "./password-strength";
import { BackupStep, TwoFactorStep, WizardFoot, WizardFrame } from "./wizard-parts";
import { LookStep } from "./wizard-look";

const PURPOSES: { label: string; note: string; value: string; d: string; soon?: boolean }[] = [
  {
    label: "Blog",
    note: "Posts and news",
    value: "blog",
    d: "M5 4h14v16H5z M8 9h8 M8 13h8 M8 17h5",
  },
  {
    label: "Business",
    note: "Your services",
    value: "business",
    d: "M4 8h16v11H4z M9 8V5h6v3 M4 13h16",
  },
  {
    label: "Portfolio",
    note: "Show your work",
    value: "portfolio",
    d: "M4 5h16v14H4z M4 17l5-5 4 4 3-3 4 4",
  },
  {
    label: "Shop",
    note: "Coming later",
    value: "shop",
    d: "M5 8h14l-1 12H6z M9 8a3 3 0 0 1 6 0",
    soon: true,
  },
];

const SITE_FIELDS = ["siteName", "tagline", "purpose", "language"];
const ACCOUNT_FIELDS = ["name", "email", "password"];

type Phase = "site" | "account" | "scan" | "codes" | "look" | "content" | "done";

/** The number of the board's step each screen belongs to. */
const STEP_OF: Record<Phase, number> = {
  site: 1,
  account: 2,
  scan: 2,
  codes: 2,
  look: 3,
  content: 4,
  done: 5,
};

interface ApiError {
  code: string;
  field?: string;
  message: string;
}

function Icon({ d }: { d: string }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

/** The browser's language when the site offers it, else English. */
function browserLanguage(languages: SiteLanguageChoice[]): string {
  if (typeof navigator === "undefined") return "en";
  const asked = navigator.language;
  if (languages.some((l) => l.tag === asked)) return asked;
  const base = asked.split("-")[0]!;
  return languages.some((l) => l.tag === base) ? base : "en";
}

export function SetupWizard({
  languages,
  defaults = {},
}: {
  languages: SiteLanguageChoice[];
  /** What the installer was told (.oks/setup.json): the name, and whether to add the sample pages. */
  defaults?: InstallerAnswers;
}) {
  const [phase, setPhase] = useState<Phase>("site");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  // The answers are kept here: only the fields of the step on screen exist.
  const [answers, setAnswers] = useState(() => ({
    siteName: defaults.siteName ?? "",
    tagline: "",
    language: browserLanguage(languages),
    purpose: "blog",
    name: "",
    email: "",
    password: "",
    twoFactor: true,
    starter: defaults.samples === false ? "empty" : "sample",
  }));
  const set =
    <K extends keyof typeof answers>(key: K) =>
    (value: (typeof answers)[K]) =>
      setAnswers((current) => ({ ...current, [key]: value }));

  async function makeSite() {
    setProblem(null);
    setBusy(true);
    const answer = await request<{ error?: ApiError }>("/api/setup", {
      json: {
        siteName: answers.siteName,
        tagline: answers.tagline,
        purpose: answers.purpose,
        language: answers.language,
        starterContent: false,
        // The site starts in the time zone of this browser; the owner can change it in Settings, General.
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        admin: { name: answers.name, email: answers.email, password: answers.password },
      },
      fallback: "Setup did not finish. Try again.",
    });
    setBusy(false);
    if (answer.ok) {
      setPhase(answers.twoFactor ? "scan" : "look");
      return;
    }
    const error = answer.body?.error;
    setProblem(answer.message);
    // A wrong answer goes back to the step that asked the question.
    if (error?.field && SITE_FIELDS.includes(error.field)) setPhase("site");
    else if (error?.field && ACCOUNT_FIELDS.includes(error.field)) setPhase("account");
  }

  async function addContent() {
    if (answers.starter !== "sample") {
      setPhase("done");
      return;
    }
    setProblem(null);
    setBusy(true);
    const answer = await request("/api/admin/starter-content", {
      method: "POST",
      fallback: "The sample pages could not be added. Try again, or start empty.",
    });
    setBusy(false);
    if (answer.ok || answer.status === 409) setPhase("done");
    else setProblem(answer.message);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (phase === "site") setPhase("account");
    else if (phase === "account") void makeSite();
    else if (phase === "content") void addContent();
  }

  const step = STEP_OF[phase];
  const firstName = answers.name.trim().split(/\s+/)[0] ?? "";
  const alert = problem ? (
    <Alert color="danger" title="Setup did not finish" description={problem} />
  ) : null;

  if (phase === "scan")
    return (
      <WizardFrame
        step={step}
        title="Set up two-factor sign-in"
        line="Use any authenticator app, for example one from your phone’s app store."
        wide
      >
        <TwoFactorStep
          password={answers.password}
          onDone={(codes) => {
            setBackupCodes(codes);
            set("password")("");
            setPhase("codes");
          }}
          onSkip={() => {
            set("password")("");
            setPhase("look");
          }}
        />
      </WizardFrame>
    );

  if (phase === "codes")
    return (
      <WizardFrame
        step={step}
        title="Save your backup codes"
        line="If you lose your phone, each code lets you in once. Keep them somewhere safe."
      >
        <BackupStep codes={backupCodes} onDone={() => setPhase("look")} />
      </WizardFrame>
    );

  if (phase === "look")
    return (
      <WizardFrame
        step={step}
        title="Choose how it looks"
        line="Pick a look and a colour for your admin, and add your logo. The preview changes as you choose."
        wide
      >
        <LookStep onDone={() => setPhase("content")} />
      </WizardFrame>
    );

  if (phase === "done")
    return (
      <WizardFrame
        step={step}
        title="Your site is ready"
        line={
          backupCodes.length > 0
            ? `${firstName ? `${firstName}, your` : "Your"} account is set up and two-factor sign-in is on.`
            : `${firstName ? `${firstName}, your` : "Your"} account is set up. You can turn on two-factor sign-in any time under Your account.`
        }
      >
        <ul className="oks-next-rows">
          <li>
            <a href="/admin/posts/new">
              <Icon d="M4 20l4-1 11-11-3-3L5 16z" />
              <span>
                <span className="oks-next-title">Write your first post</span>
                <span className="oks-next-note">Open the editor</span>
              </span>
            </a>
          </li>
          <li>
            <a href="/admin/pages">
              <Icon d="M4 11l8-7 8 7v9H4z" />
              <span>
                <span className="oks-next-title">Edit your home page</span>
                <span className="oks-next-note">Change the words and pictures</span>
              </span>
            </a>
          </li>
          <li>
            <a href="/admin/users">
              <Icon d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6 M17 11a2.5 2.5 0 1 0 0-5 M17 14c2.5.3 4 2.3 4 5" />
              <span>
                <span className="oks-next-title">Add your team</span>
                <span className="oks-next-note">Add people and choose what they can do</span>
              </span>
            </a>
          </li>
        </ul>
        <p className="oks-wizard-privacy">
          Your data stays on your server. No tracking, and no cookies for visitors by default.
        </p>
        <WizardFoot>
          <span />
          <Button color="primary" onPress={() => adminMove("/admin")}>
            Open the dashboard
          </Button>
        </WizardFoot>
      </WizardFrame>
    );

  const titles = {
    site: ["Tell us about your site", "This picks sensible defaults. You can change them later."],
    account: ["Create your admin account", "You use this to sign in and look after your site."],
    content: [
      "Add some starter content?",
      "Sample pages help you see how your site looks. Delete them in one click.",
    ],
  } as const;
  const [title, line] = titles[phase];
  return (
    <WizardFrame step={step} title={title} line={line}>
      {alert}
      <form method="post" aria-label="Set up your site" onSubmit={onSubmit}>
        {phase === "site" ? (
          <>
            <TextField
              name="siteName"
              label="Site name"
              required
              autoFocus
              value={answers.siteName}
              onChange={set("siteName")}
            />
            <div className="oks-wizard-pair">
              <TextField
                name="tagline"
                label="Tagline"
                description="Optional. A short line about your site."
                value={answers.tagline}
                onChange={set("tagline")}
              />
              <SelectField
                native
                placeholderOption={null}
                id="site-language"
                label="Site language"
                description="The language of your content. Built-in words, such as Search, stay in English for now."
                value={answers.language}
                onChange={(value) => set("language")(String(value))}
                options={languages.map((l) => ({
                  value: l.tag,
                  label: l.native === l.name ? l.name : `${l.name} (${l.native})`,
                }))}
              />
            </div>
            <fieldset className="oks-choices">
              <legend>What is this site for?</legend>
              <div className="oks-choice-grid" data-columns="4">
                {PURPOSES.map((p) =>
                  p.soon ? (
                    <div key={p.value} className="oks-choice" data-disabled="true">
                      <Icon d={p.d} />
                      <span className="oks-choice-name">{p.label}</span>
                      <span className="oks-choice-note">{p.note}</span>
                    </div>
                  ) : (
                    <ChoiceCard
                      key={p.value}
                      name="purpose"
                      value={p.value}
                      checked={answers.purpose === p.value}
                      onChange={set("purpose")}
                    >
                      <Icon d={p.d} />
                      <span className="oks-choice-name">{p.label}</span>
                      <span className="oks-choice-note">{p.note}</span>
                    </ChoiceCard>
                  ),
                )}
              </div>
            </fieldset>
          </>
        ) : null}
        {phase === "account" ? (
          <>
            <div className="oks-wizard-pair">
              <TextField
                name="name"
                label="Your name"
                required
                autoFocus
                value={answers.name}
                onChange={set("name")}
              />
              <TextField
                name="email"
                label="Email"
                type="email"
                required
                description="For signing in and for resetting a lost password."
                value={answers.email}
                onChange={set("email")}
              />
            </div>
            <div>
              <PasswordField
                name="password"
                label="Password"
                description="At least 10 characters. A few random words work well."
                required
                value={answers.password}
                onChange={set("password")}
              />
              <PasswordStrength password={answers.password} />
            </div>
            <div className="oks-wizard-offer">
              <SwitchField
                id="wizard-two-factor"
                labelPlacement="left"
                label="Add two-factor sign-in"
                description="Recommended. About one minute. You can skip it."
                checked={answers.twoFactor}
                onChange={set("twoFactor")}
              />
            </div>
          </>
        ) : null}
        {phase === "content" ? (
          <fieldset className="oks-choices oks-choices-quiet">
            <legend>Add sample content?</legend>
            <div className="oks-choice-grid" data-columns="2">
              <ChoiceCard
                name="starter"
                value="sample"
                checked={answers.starter === "sample"}
                onChange={set("starter")}
              >
                <span className="oks-choice-name">Sample pages</span>
                <span className="oks-sr-only">Home, About, Contact and Blog.</span>
                <span className="oks-choice-chips" aria-hidden="true">
                  {["Home", "About", "Contact", "Blog"].map((p) => (
                    <span key={p}>{p}</span>
                  ))}
                </span>
                <span className="oks-choice-help">Good for learning. Delete them any time.</span>
              </ChoiceCard>
              <ChoiceCard
                name="starter"
                value="empty"
                checked={answers.starter === "empty"}
                onChange={set("starter")}
              >
                <span className="oks-choice-name">Start empty</span>
                <span className="oks-choice-note">A blank site</span>
                <span className="oks-choice-help">You add your own pages.</span>
              </ChoiceCard>
            </div>
          </fieldset>
        ) : null}
        <WizardFoot>
          {phase === "account" || phase === "content" ? (
            <Button variant="ghost" onPress={() => setPhase(phase === "account" ? "site" : "look")}>
              Back
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" color="primary" isDisabled={busy}>
            Continue
          </Button>
        </WizardFoot>
      </form>
    </WizardFrame>
  );
}
