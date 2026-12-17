"use client";
// The setup wizard (setup-site, setup-account, setup-look, setup-content and setup-done.html): five steps. 1 Your site
// (name, tagline, language, what it is for, with how the site shows in a browser and in search); 2 Your account (name, email,
// a password typed twice, and two-factor offered there: its scan and its backup codes follow as 2b and 2c); 3 Admin look
// (light or dark, the colour, the logo, with a small dashboard); 4 Content (sample pages or an empty site); 5 Done, with what
// was set up. The site and the account are made when step 2 is sent, because two-factor sign-in, the admin's
// look and the logo belong to the account and the site; sample pages are added at step 4 by their own route.
import type { SiteLanguageChoice } from "@oks-page/core";
import { Alert, Button, PasswordField, SelectField, SwitchField, TextField } from "oks-ui";
import { useState, type FormEvent, type ReactNode } from "react";
import { request } from "./admin-request";
import { adminMove } from "./admin-navigation";
import { ChoiceCard } from "./choice-card";
import type { InstallerAnswers } from "./installer-answers";
import { ConfirmPassword } from "./password-reset-forms";
import { PasswordStrength } from "./password-strength";
import {
  BackButton,
  BackupStep,
  Onward,
  TwoFactorStep,
  WizardFoot,
  WizardFrame,
} from "./wizard-parts";
import { lookSummary, LookStep } from "./wizard-look";

const PURPOSES: { label: string; note: string; value: string; d: string; soon?: boolean }[] = [
  {
    label: "Blog",
    note: "Posts and news",
    value: "blog",
    d: "M6 4h12v16H6z M9 4v16 M12 8h3 M12 12h3",
  },
  {
    label: "Business",
    note: "Your services",
    value: "business",
    d: "M4 9l1.5-5h13L20 9 M4 9h16 M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0 M5 11v9h14v-9 M10 20v-5h4v5",
  },
  {
    label: "Portfolio",
    note: "Show your work",
    value: "portfolio",
    d: "M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M15 9.5h.01",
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
/** The sample pages of each purpose, as setup adds them (core starterEntriesFor, step 346). */
const SAMPLE_CHIPS: Record<string, string[]> = {
  blog: ["Newest posts on Home", "About", "Contact", "A first post"],
  portfolio: ["Home", "Work", "About", "Contact"],
  business: ["Home", "About", "Contact", "A first post"],
};
const LOCK = "M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3";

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

function Icon({ d, size = 24 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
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

const START_LINES = {
  blog: "You can change all of this later in Settings › General.",
} as const;

/** The site as a visitor's browser and a search engine show it, from what was typed (setup-site.html). */
function SitePreview({ name, tagline, host }: { name: string; tagline: string; host: string }) {
  const shown = name.trim() || "Your site";
  const initial = shown[0]!.toUpperCase();
  return (
    <div className="oks-wz-card">
      <div className="oks-wz-card-head">
        <h2>Preview</h2>
        <span>Changes as you type</span>
      </div>
      <div className="oks-wz-browser" aria-hidden="true">
        <div className="oks-wz-browser-bar">
          <i />
          <i />
          <i />
          <span className="oks-wz-browser-tab">
            <b>{initial}</b>
            {shown}
          </span>
        </div>
        <span className="oks-wz-browser-address">{host}</span>
        <div className="oks-wz-browser-page">
          <span className="oks-wz-browser-nav">
            <b>{shown}</b>
            <span>Home</span>
            <span>About</span>
            <span>Contact</span>
          </span>
          <span className="oks-wz-browser-title">{shown}</span>
          {tagline.trim() ? <span className="oks-wz-browser-line">{tagline}</span> : null}
        </div>
      </div>
      <div className="oks-wz-search" aria-hidden="true">
        <span className="oks-wz-search-label">In search results</span>
        <span className="oks-wz-search-site">
          <b>{initial}</b>
          <span>
            {shown}
            <small>{host}</small>
          </span>
        </span>
        <span className="oks-wz-search-title">{shown}</span>
        {tagline.trim() ? <span className="oks-wz-search-line">{tagline}</span> : null}
      </div>
      <p className="oks-wz-note">
        <Icon size={16} d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 11v5 M12 8h.01" />
        Your website&apos;s look comes later, from Themes.
      </p>
    </div>
  );
}

/** How the owner will sign in, beside the account form (setup-account.html). */
function SignInHelp({ twoFactor, siteName }: { twoFactor: boolean; siteName: string }) {
  return (
    <div className="oks-wz-card">
      <div className="oks-wz-card-head">
        <h2>How you sign in</h2>
        <span>Every time</span>
      </div>
      <ol className="oks-wz-how">
        <li>
          <span className="oks-wz-num" aria-hidden="true">
            1
          </span>
          <span>
            <b>Email and password</b>
            <span>The ones you choose here.</span>
          </span>
        </li>
        {twoFactor ? (
          <li>
            <span className="oks-wz-num" aria-hidden="true">
              2
            </span>
            <span>
              <b>A code from your phone</b>
              <span>Six numbers from an authenticator app. The next screen shows how.</span>
            </span>
          </li>
        ) : null}
      </ol>
      {twoFactor ? (
        <>
          <div className="oks-wz-why">
            <span className="oks-wz-phone" aria-hidden="true">
              <small>{siteName.trim() || "Your site"}</small>
              <b>482 915</b>
              <i />
            </span>
            <span>
              <b>Why it helps</b>
              <span>
                Even if someone learns your password, they can&apos;t get in without your phone.
              </span>
            </span>
          </div>
          <p className="oks-wz-how-extra">
            <Icon size={18} d="M15 7a4 4 0 1 1-3.9 4.9L4 19v-3h3v-3h3 M16 7h.01" />
            <span>
              <b>Backup codes</b>
              <span>You also get one-time codes, in case you lose your phone.</span>
            </span>
          </p>
        </>
      ) : (
        <p className="oks-wz-how-extra">
          <Icon size={18} d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
          <span>
            <b>Two-factor sign-in is off</b>
            <span>You can turn it on any time under Your account.</span>
          </span>
        </p>
      )}
      <p className="oks-wz-note">
        <Icon size={16} d="M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
        Your password is stored scrambled, so nobody can read it.
      </p>
    </div>
  );
}

/** The website as it starts, with the sample pages or empty (setup-content.html). */
function ContentPreview({
  name,
  tagline,
  sample,
  purpose,
}: {
  name: string;
  tagline: string;
  sample: boolean;
  purpose: string;
}) {
  const shown = name.trim() || "Your site";
  // What the samples of each purpose make (step 346): a blog's home lists its posts, a portfolio shows its work.
  const look =
    purpose === "blog"
      ? {
          menu: ["Home", "About", "Contact"],
          line: "Your newest posts show here.",
          button: "Read the latest",
          note: "Your newest posts show on the home page.",
        }
      : purpose === "portfolio"
        ? {
            menu: ["Home", "Work", "About", "Contact"],
            line: "This is your home page.",
            button: "See my work",
            note: "Your projects show on the Work page.",
          }
        : {
            menu: ["Home", "About", "Blog", "Contact"],
            line: "This is your home page.",
            button: "Get in touch",
            note: "Your first post shows under Blog.",
          };
  return (
    <div className="oks-wz-card">
      <div className="oks-wz-card-head">
        <h2>Preview</h2>
        <span>{sample ? "Your website with sample pages" : "Your website, empty"}</span>
      </div>
      <div className="oks-wz-site" aria-hidden="true">
        <span className="oks-wz-site-nav">
          <b>{shown}</b>
          {sample
            ? look.menu.map((p, i) => (
                <span key={p} data-on={i === 0}>
                  {p}
                </span>
              ))
            : null}
        </span>
        {sample ? (
          <>
            <span className="oks-wz-site-hero">
              <b>{shown}</b>
              <span>{tagline.trim() || look.line}</span>
              <i>{look.button}</i>
            </span>
            <span className="oks-wz-site-cards">
              <i />
              <i />
              <i />
            </span>
          </>
        ) : (
          <span className="oks-wz-site-empty">An empty page, ready for your own words.</span>
        )}
      </div>
      <p className="oks-wz-note">
        <Icon size={16} d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 11v5 M12 8h.01" />
        {sample ? look.note : "You add pages and posts yourself."}
      </p>
    </div>
  );
}

/** One line of the last step's summary. */
function Said({ label, value, end }: { label: string; value: string; end?: ReactNode }) {
  return (
    <div className="oks-wz-said">
      <dt>{label}</dt>
      <dd>
        <span>{value}</span>
        {end ? <span className="oks-wz-said-end">{end}</span> : null}
      </dd>
    </div>
  );
}

export function SetupWizard({
  languages,
  host = "",
  defaults = {},
}: {
  languages: SiteLanguageChoice[];
  /** The address the wizard was opened at, as the browser and search previews show it. */
  host?: string;
  /** What the installer was told (.oks/setup.json): the name, and whether to add the sample pages. */
  defaults?: InstallerAnswers;
}) {
  const [phase, setPhase] = useState<Phase>("site");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [look, setLook] = useState(lookSummary({ mode: "system", accent: "" }));
  // The answers are kept here: only the fields of the step on screen exist.
  const [answers, setAnswers] = useState(() => ({
    siteName: defaults.siteName ?? "",
    tagline: "",
    language: browserLanguage(languages),
    purpose: "blog",
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    confirm: "",
    twoFactor: true,
    starter: defaults.samples === false ? "empty" : "sample",
  }));
  const set =
    <K extends keyof typeof answers>(key: K) =>
    (value: (typeof answers)[K]) =>
      setAnswers((current) => ({ ...current, [key]: value }));

  // One name for the account: first and last, as the person wrote them.
  const fullName = `${answers.firstName.trim()} ${answers.lastName.trim()}`.trim();

  async function makeSite() {
    setProblem(null);
    if (answers.password !== answers.confirm) {
      setProblem("The two passwords are not the same. Type it again in both boxes.");
      return;
    }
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
        admin: { name: fullName, email: answers.email, password: answers.password },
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
  const firstName = answers.firstName.trim();
  const purpose = PURPOSES.find((p) => p.value === answers.purpose)!;
  const sample = answers.starter === "sample";
  const answered = [
    answers.siteName.trim(),
    answers.email.trim(),
    look,
    sample ? "Sample pages" : "Start empty",
  ];
  const plugins = answers.purpose === "business" ? "Forms, Business" : "Forms";
  const alert = problem ? (
    <Alert color="danger" title="Setup did not finish" description={problem} />
  ) : null;

  if (phase === "scan")
    return (
      <WizardFrame
        step={step}
        answered={answered}
        title="Set up two-factor sign-in"
        line="Use any authenticator app, for example one from your phone’s app store."
      >
        <TwoFactorStep
          password={answers.password}
          onDone={(codes) => {
            setBackupCodes(codes);
            setAnswers((now) => ({ ...now, password: "", confirm: "" }));
            setPhase("codes");
          }}
          onSkip={() => {
            setAnswers((now) => ({ ...now, password: "", confirm: "" }));
            setPhase("look");
          }}
        />
      </WizardFrame>
    );

  if (phase === "codes")
    return (
      <WizardFrame
        step={step}
        answered={answered}
        title="Save your backup codes"
        line="If you lose your phone, each code lets you in once. Keep them somewhere safe."
      >
        <BackupStep codes={backupCodes} onDone={() => setPhase("look")} />
      </WizardFrame>
    );

  if (phase === "look")
    return (
      <LookStep
        answered={answered}
        siteName={answers.siteName}
        firstName={firstName}
        onDone={(chosen) => {
          setLook(chosen);
          setPhase("content");
        }}
      />
    );

  if (phase === "done")
    return (
      <WizardFrame
        step={step}
        answered={answered}
        top={
          <span className="oks-wz-ready" aria-hidden="true">
            <Icon d="M5 12.5l4.5 4.5L19 7.5" />
          </span>
        }
        title="Your site is ready"
        line={
          backupCodes.length > 0
            ? `${firstName ? `${firstName}, your` : "Your"} account is set up and two-factor sign-in is on.`
            : `${firstName ? `${firstName}, your` : "Your"} account is set up. You can turn on two-factor sign-in any time under Your account.`
        }
        asideLabel="What you set up"
        aside={
          <div className="oks-wz-card">
            <div className="oks-wz-card-head">
              <h2>What you set up</h2>
              <span>Change any of it later</span>
            </div>
            <dl className="oks-wz-said-list">
              <Said label="Site" value={answers.siteName.trim()} end={purpose.label} />
              <Said label="Address" value={host} />
              <Said label="Owner" value={fullName} end={answers.email.trim()} />
              <Said
                label="Sign-in"
                value={backupCodes.length > 0 ? "Password + code from phone" : "Password"}
                end={backupCodes.length > 0 ? <span className="oks-wz-on">On</span> : undefined}
              />
              <Said label="Admin look" value={look} />
              <Said
                label="Content"
                value={sample ? "Home, About, Contact, a first post" : "Start empty"}
              />
              <Said label="Plugins" value={plugins} end={<span className="oks-wz-on">On</span>} />
            </dl>
          </div>
        }
      >
        <h2 className="oks-wz-sub">Good first steps</h2>
        <ul className="oks-wz-next">
          <li>
            <a href="/admin/posts/new">
              <span className="oks-wz-next-icon">
                <Icon size={20} d="M4 20l4-1 11-11-3-3L5 16z" />
              </span>
              <span>
                <b>Write your first post</b>
                <span>Open the editor</span>
              </span>
            </a>
          </li>
          <li>
            <a href="/admin/pages">
              <span className="oks-wz-next-icon">
                <Icon size={20} d="M4 11l8-7 8 7v9H4z" />
              </span>
              <span>
                <b>Edit your home page</b>
                <span>Change the words and pictures</span>
              </span>
            </a>
          </li>
          <li>
            <a href="/admin/users">
              <span className="oks-wz-next-icon">
                <Icon
                  size={20}
                  d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6 M17 11a2.5 2.5 0 1 0 0-5 M17 14c2.5.3 4 2.3 4 5"
                />
              </span>
              <span>
                <b>Add your team</b>
                <span>Add people and choose what they can do</span>
              </span>
            </a>
          </li>
        </ul>
        <p className="oks-wz-note oks-wz-privacy">
          <Icon size={16} d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
          Your data stays on your server. No tracking, and no cookies for visitors by default.
        </p>
        <WizardFoot step={step}>
          <Button color="primary" onPress={() => adminMove("/admin")}>
            Open the dashboard
            <Onward />
          </Button>
        </WizardFoot>
      </WizardFrame>
    );

  const titles = {
    site: ["Tell us about your site", START_LINES.blog],
    account: [
      "Make your account",
      "You will be the owner of this site. You can add your team later.",
    ],
    content: [
      "Add some starter content?",
      "Sample pages help you see how your site looks. Delete them in one click.",
    ],
  } as const;
  const [title, line] = titles[phase];
  const aside =
    phase === "site" ? (
      <SitePreview name={answers.siteName} tagline={answers.tagline} host={host} />
    ) : phase === "account" ? (
      <SignInHelp twoFactor={answers.twoFactor} siteName={answers.siteName} />
    ) : (
      <ContentPreview
        name={answers.siteName}
        tagline={answers.tagline}
        sample={sample}
        purpose={answers.purpose}
      />
    );
  return (
    <WizardFrame
      step={step}
      answered={answered}
      title={title}
      line={line}
      aside={aside}
      asideLabel={phase === "account" ? "How you sign in" : "Preview"}
    >
      {alert}
      <form method="post" aria-label="Set up your site" onSubmit={onSubmit} className="oks-wz-form">
        {phase === "site" ? (
          <>
            <TextField
              name="siteName"
              label="Site name"
              required
              autoFocus
              description="Shown at the top of your website and in search results."
              value={answers.siteName}
              onChange={set("siteName")}
            />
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
              description="The language you write in. Built-in words, such as Search, stay in English for now."
              value={answers.language}
              onChange={(value) => set("language")(String(value))}
              options={languages.map((l) => ({
                value: l.tag,
                label: l.native === l.name ? l.name : `${l.name} (${l.native})`,
              }))}
            />
            <fieldset className="oks-wz-choices">
              <legend>What is it for?</legend>
              <div className="oks-wz-choice-grid">
                {PURPOSES.map((p) =>
                  p.soon ? (
                    <div key={p.value} className="oks-wz-choice" data-disabled="true">
                      <span className="oks-wz-choice-icon">
                        <Icon size={20} d={p.d} />
                      </span>
                      <span className="oks-wz-choice-text">
                        <b>{p.label}</b>
                        <span>{p.note}</span>
                      </span>
                      <span className="oks-wz-later">Later</span>
                    </div>
                  ) : (
                    <ChoiceCard
                      key={p.value}
                      className="oks-wz-choice"
                      name="purpose"
                      value={p.value}
                      checked={answers.purpose === p.value}
                      onChange={set("purpose")}
                    >
                      <span className="oks-wz-choice-icon">
                        <Icon size={20} d={p.d} />
                      </span>
                      <span className="oks-wz-choice-text">
                        <b>{p.label}</b>
                        <span>{p.note}</span>
                      </span>
                    </ChoiceCard>
                  ),
                )}
              </div>
              <p className="oks-wz-help">
                {answers.purpose === "business"
                  ? "Business also turns on the Business plugin. Nothing is locked."
                  : "This picks sensible starting settings. Nothing is locked."}
              </p>
            </fieldset>
          </>
        ) : null}
        {phase === "account" ? (
          <>
            <div className="oks-wz-pair">
              <TextField
                name="firstName"
                label="First name"
                autoComplete="given-name"
                required
                autoFocus
                value={answers.firstName}
                onChange={set("firstName")}
              />
              <TextField
                name="lastName"
                label="Last name"
                autoComplete="family-name"
                value={answers.lastName}
                onChange={set("lastName")}
              />
            </div>
            <div>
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
                startIcon={<Icon d={LOCK} size={18} />}
                description="At least 10 characters. A few random words work well."
                required
                value={answers.password}
                onChange={set("password")}
              />
              <PasswordStrength password={answers.password} />
            </div>
            <ConfirmPassword
              password={answers.password}
              value={answers.confirm}
              onChange={set("confirm")}
            />
            <div className="oks-wz-offer">
              <span className="oks-wz-offer-icon" aria-hidden="true">
                <Icon
                  size={20}
                  d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M12 10v3 M12 16h.01"
                />
              </span>
              <span className="oks-wz-offer-words">
                <label htmlFor="wizard-two-factor">Add two-factor sign-in</label>
                <span id="wizard-two-factor-help">
                  Recommended. About one minute. You can skip it.
                </span>
              </span>
              <SwitchField
                id="wizard-two-factor"
                aria-describedby="wizard-two-factor-help"
                checked={answers.twoFactor}
                onChange={set("twoFactor")}
              />
            </div>
          </>
        ) : null}
        {phase === "content" ? (
          <>
            <fieldset className="oks-wz-choices">
              <legend className="oks-sr-only">Add sample content?</legend>
              <div className="oks-wz-choice-grid oks-wz-starter">
                <ChoiceCard
                  className="oks-wz-choice"
                  name="starter"
                  value="sample"
                  checked={sample}
                  onChange={set("starter")}
                >
                  <span className="oks-wz-choice-icon">
                    <Icon size={20} d="M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M17 14v6 M14 17h6" />
                  </span>
                  <span className="oks-wz-choice-text">
                    <b>Sample pages</b>
                    <span>Good for learning</span>
                  </span>
                  <span className="oks-sr-only">
                    {(SAMPLE_CHIPS[answers.purpose] ?? SAMPLE_CHIPS["business"]!).join(", ")}
                  </span>
                  <span className="oks-wz-chips" aria-hidden="true">
                    {(SAMPLE_CHIPS[answers.purpose] ?? SAMPLE_CHIPS["business"]!).map((p) => (
                      <span key={p}>{p}</span>
                    ))}
                  </span>
                </ChoiceCard>
                <ChoiceCard
                  className="oks-wz-choice"
                  name="starter"
                  value="empty"
                  checked={!sample}
                  onChange={set("starter")}
                >
                  <span className="oks-wz-choice-icon">
                    <Icon size={20} d="M6 3h8l4 4v14H6z M14 3v4h4" />
                  </span>
                  <span className="oks-wz-choice-text">
                    <b>Start empty</b>
                    <span>You add your own pages</span>
                  </span>
                  <span className="oks-wz-lines" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </ChoiceCard>
              </div>
            </fieldset>
            <section aria-labelledby="wz-also">
              <h2 className="oks-wz-sub" id="wz-also">
                Also set up for you
              </h2>
              <ul className="oks-wz-also">
                <li>
                  <span className="oks-wz-also-icon" aria-hidden="true">
                    <Icon size={18} d="M5 4h14v16H5z M8 9h8 M8 13h8 M8 17h4" />
                  </span>
                  <span>
                    <b>Forms plugin</b>
                    <span>Replies go to {answers.email.trim() || "your email"}</span>
                  </span>
                </li>
                {answers.purpose === "business" ? (
                  <li>
                    <span className="oks-wz-also-icon" aria-hidden="true">
                      <Icon size={18} d={PURPOSES[1]!.d} />
                    </span>
                    <span>
                      <b>Business plugin</b>
                      <span>Because you chose Business</span>
                    </span>
                  </li>
                ) : null}
              </ul>
            </section>
          </>
        ) : null}
        <WizardFoot
          step={step}
          back={
            phase === "account" || phase === "content" ? (
              <BackButton onPress={() => setPhase(phase === "account" ? "site" : "look")} />
            ) : null
          }
        >
          <Button type="submit" color="primary" isDisabled={busy}>
            Continue
            <Onward />
          </Button>
        </WizardFoot>
      </form>
    </WizardFrame>
  );
}
