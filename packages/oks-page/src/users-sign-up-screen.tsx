"use client";
// Settings › Users and sign-up, as the approved board (settings-users-signup.html): who can join, what a new person starts
// with, the ways people sign in, and the emails people get. The bar at the foot saves.
import type { RoleChoice, SignUpSettings } from "@oks-page/core";
import { Alert, Button, RadioGroupField, SelectField, SwitchField } from "oks-ui";
import { useState } from "react";
import { useAdminMove } from "./admin-navigation";
import { request } from "./admin-request";
import {
  ChangesBar,
  choice,
  ListRow,
  MARKS,
  SettingRow,
  SettingsCard,
  SwitchRow,
  useLeaveWarning,
} from "./settings-rows";

const DAYS = [1, 2, 3, 7, 14, 30];
const EMAILS: { key: string; name: string; line: string; mark: "mail" | "key" | "mailCheck" }[] = [
  {
    key: "invitation",
    name: "Invitation to the site",
    line: "When you add a person",
    mark: "mail",
  },
  { key: "password-reset", name: "Password reset", line: "When someone forgets it", mark: "key" },
  {
    key: "sign-up",
    name: "Finish making your account",
    line: "After someone signs up",
    mark: "mailCheck",
  },
];

export function UsersSignUpScreen({
  initial,
  roles,
  waiting,
  emailWorks,
}: {
  initial: SignUpSettings;
  roles: RoleChoice[];
  /** Requests to join that wait for a yes. */
  waiting: number;
  emailWorks: boolean;
}) {
  const move = useAdminMove();
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(initial);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const keys = Object.keys(form) as (keyof SignUpSettings)[];
  const changes = keys.filter((k) => form[k] !== saved[k]).length;
  useLeaveWarning(changes > 0);
  const set = (patch: Partial<SignUpSettings>) => {
    setNote("");
    setForm((now) => ({ ...now, ...patch }));
  };

  async function save() {
    setSaving(true);
    setProblem(null);
    const answer = await request<{ settings?: SignUpSettings }>("/api/admin/settings/sign-up", {
      method: "PUT",
      json: form,
      fallback: "The settings could not be saved.",
    });
    setSaving(false);
    if (!answer.ok || !answer.body?.settings) {
      setProblem(answer.message);
      return;
    }
    setSaved(answer.body.settings);
    setForm(answer.body.settings);
    setNote("Saved.");
  }

  return (
    <div className="oks-set-form oks-sign-up">
      {problem ? <Alert color="danger" title="Not saved" description={problem} /> : null}
      {form.join !== "invite" && !emailWorks ? (
        <Alert
          color="warning"
          variant="soft"
          title="Email is not set up"
          description="People who sign up get an email link, so the sign-up page stays closed until email works."
          actions={
            <Button variant="bordered" onPress={() => move("/admin/settings/email")}>
              Set up email
            </Button>
          }
        />
      ) : null}
      {waiting > 0 ? (
        <Alert
          color="primary"
          variant="soft"
          title={
            waiting === 1 ? "1 person waits for your yes" : `${waiting} people wait for your yes`
          }
          description="Approve or refuse them in Users."
          actions={
            <Button variant="bordered" onPress={() => move("/admin/users")}>
              Open Users
            </Button>
          }
        />
      ) : null}
      <SettingsCard title="Who can join" line="How new people get an account on your site.">
        <RadioGroupField
          label="Who can join"
          name="sign-up-join"
          value={form.join}
          onChange={(join) => set({ join: join as SignUpSettings["join"] })}
          options={[
            {
              value: "invite",
              label: choice(
                "Only people you invite",
                "You add them in Users. They get a link by email.",
              ),
            },
            {
              value: "approve",
              label: choice(
                "Anyone, after you say yes",
                "People ask to join. You answer in Users.",
              ),
            },
            {
              value: "open",
              label: choice("Anyone", "People make an account on their own."),
            },
          ]}
        />
        {form.join !== "invite" ? (
          <p className="oks-set-empty">
            People join at <a href="/admin/sign-up">/admin/sign-up</a>. The sign-in page shows a
            link to it.
          </p>
        ) : null}
      </SettingsCard>
      <SettingsCard title="New people" line="What a new person starts with.">
        <div className="oks-set-pair">
          <SettingRow
            label="Role for people who sign up"
            htmlFor="sign-up-role"
            changed={form.roleKey !== saved.roleKey}
            help="Change it for one person in Users."
          >
            <SelectField
              native
              placeholderOption={null}
              id="sign-up-role"
              value={form.roleKey}
              onChange={(value) => set({ roleKey: String(value) })}
              options={roles.map((r) => ({ value: r.key, label: r.label }))}
            />
          </SettingRow>
          <SettingRow
            label="Invitation links work for"
            htmlFor="sign-up-days"
            changed={form.inviteDays !== saved.inviteDays}
            help="From 1 to 30 days."
          >
            <SelectField
              native
              placeholderOption={null}
              id="sign-up-days"
              value={String(form.inviteDays)}
              onChange={(value) => set({ inviteDays: Number(value) })}
              options={(DAYS.includes(form.inviteDays)
                ? DAYS
                : [...DAYS, form.inviteDays].sort((a, b) => a - b)
              ).map((d) => ({ value: String(d), label: d === 1 ? "1 day" : `${d} days` }))}
            />
          </SettingRow>
        </div>
      </SettingsCard>
      <SettingsCard title="How people sign in" line="Ways your users can get into their account.">
        <SwitchRow
          label="Password"
          htmlFor="sign-up-password"
          help="Always on. Length is set in Security."
        >
          <SwitchField id="sign-up-password" checked disabled showStateText onChange={() => {}} />
        </SwitchRow>
        <SwitchRow
          label="Passkey"
          htmlFor="sign-up-passkeys"
          changed={form.passkeys !== saved.passkeys}
          help="Face, fingerprint or phone. No typing."
        >
          <SwitchField
            id="sign-up-passkeys"
            checked={form.passkeys}
            onChange={(passkeys) => set({ passkeys })}
            showStateText
          />
        </SwitchRow>
        <SwitchRow
          label="Sign-in link by email"
          htmlFor="sign-up-link"
          changed={form.signInLink !== saved.signInLink}
          help={
            emailWorks
              ? "A one-time link instead of a password."
              : "A one-time link instead of a password. It works once email is set up."
          }
        >
          <SwitchField
            id="sign-up-link"
            checked={form.signInLink}
            onChange={(signInLink) => set({ signInLink })}
            showStateText
          />
        </SwitchRow>
      </SettingsCard>
      <SettingsCard
        title="Emails people get"
        line="The words of every email are in Emails and email texts."
      >
        <div className="oks-set-list">
          <ul aria-label="Emails people get">
            {EMAILS.map((e) => (
              <ListRow
                key={e.key}
                mark={MARKS[e.mark]}
                name={e.name}
                line={e.line}
                end={
                  <Button
                    variant="bordered"
                    size="sm"
                    aria-label={`Edit ${e.name}`}
                    onPress={() => move(`/admin/settings/email/texts?email=${e.key}`)}
                  >
                    Edit
                  </Button>
                }
              />
            ))}
          </ul>
        </div>
      </SettingsCard>
      <ChangesBar
        changes={changes}
        note={note}
        saving={saving}
        onSave={() => void save()}
        onDiscard={() => {
          setForm(saved);
          setProblem(null);
        }}
      />
    </div>
  );
}
