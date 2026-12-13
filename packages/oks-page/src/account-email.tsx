"use client";
// Your account > Email address (spec 13, section 5): whether the address is confirmed, a link to confirm it, and a change
// of address. A change asks the old address first, then the new one, and the account uses the new address only once
// both links were opened. All of it needs email to work on the site (EM-02).
import { Alert, Button, PasswordField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { ListRow, MARKS, SettingsCard } from "./settings-rows";

/** What the link of an email did, from the address it came back to (`?email=` and, when it failed, `&error=`). */
const RESULT: Record<string, { color: "success" | "warning"; title: string; text: string }> = {
  confirmed: {
    color: "success",
    title: "Address confirmed",
    text: "Thank you: your email address is confirmed.",
  },
  "check-new": {
    color: "success",
    title: "One more step",
    text: "Your old address said yes. Now open the link we sent to your new address; your account uses it after that.",
  },
  changed: {
    color: "success",
    title: "Address changed",
    text: "Your account uses the new email address now. A notice went to the old one and to the new one.",
  },
};

export function AccountEmail({
  email,
  verified,
  emailWorks,
  result,
  error,
}: {
  email: string;
  verified: boolean;
  emailWorks: boolean;
  /** `email=` from the address (what the link did), or null. */
  result: string | null;
  /** `error=` from the address: the link was too old or not right. */
  error: string | null;
}) {
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function send(path: string, body: Record<string, unknown>, done: string) {
    setProblem(null);
    setNote("");
    setBusy(true);
    const answer = await request(`/api/auth/${path}`, {
      json: body,
      fallback: "The link could not be sent. Try again later.",
    });
    if (!answer.ok) setProblem(answer.message);
    else setNote(done);
    setBusy(false);
  }

  const change = (event: FormEvent) => {
    event.preventDefault();
    const next = newEmail.trim();
    if (next.toLowerCase() === email.toLowerCase()) {
      setProblem("That is already your email address.");
      return;
    }
    void send(
      "change-email",
      { newEmail: next, password },
      `We sent a link to your current address, ${email}. Open it to say yes; a second link then goes to ${next}.`,
    );
  };

  const shown = result ? RESULT[result] : undefined;
  const [changing, setChanging] = useState(false);

  return (
    <SettingsCard
      title="Email address"
      titleId="account-email"
      line="Used to sign in and for messages from the site."
    >
      {error ? (
        <Alert
          color="warning"
          title="That link did not work"
          description={
            error === "TOKEN_EXPIRED"
              ? "The link was more than an hour old. Ask for a new one below."
              : "The link was not right, or it was already used. Ask for a new one below."
          }
        />
      ) : shown ? (
        <Alert color={shown.color} title={shown.title} description={shown.text} />
      ) : null}
      {problem ? <Alert color="danger" title="Not sent" description={problem} /> : null}
      <div className="oks-set-list">
        <ul aria-label="Your email address">
          <ListRow
            mark={MARKS.mail}
            tone={verified ? "success" : "warning"}
            name={email}
            line={verified ? "Confirmed" : "Not confirmed yet"}
            end={
              !emailWorks ? undefined : !verified ? (
                <Button
                  variant="bordered"
                  size="sm"
                  isDisabled={busy}
                  onPress={() =>
                    void send(
                      "send-verification-email",
                      { email },
                      `We sent a link to ${email}. Open it within an hour.`,
                    )
                  }
                >
                  Confirm email
                </Button>
              ) : (
                <Button
                  variant="bordered"
                  size="sm"
                  aria-expanded={changing}
                  onPress={() => setChanging(!changing)}
                >
                  Change email
                </Button>
              )
            }
          />
        </ul>
      </div>
      {!emailWorks ? (
        <p className="oks-set-empty">
          Email is not set up on this site yet, so no link can be sent. To change your address, ask
          an administrator to set up email first.
        </p>
      ) : !verified ? (
        <p className="oks-set-empty">
          Confirm your address, so the site knows its emails reach you. You can change it after
          that.
        </p>
      ) : changing ? (
        <form
          method="post"
          onSubmit={change}
          aria-label="Change your email address"
          className="oks-you-form"
        >
          <TextField
            name="new-email"
            type="email"
            label="New email address"
            required
            autoComplete="email"
            value={newEmail}
            onChange={setNewEmail}
          />
          <PasswordField
            name="email-password"
            label="Your current password"
            required
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
          />
          <div>
            <Button
              type="submit"
              color="primary"
              isDisabled={busy || !newEmail.trim() || !password}
            >
              Change my email address
            </Button>
          </div>
        </form>
      ) : (
        <p className="oks-set-empty">
          We send a link to the new address first. It changes only after you open it.
        </p>
      )}
      <p role="status" className="oks-status-line">
        {note}
      </p>
    </SettingsCard>
  );
}

/** Your account › Password (new card on the board): a link by email to choose a new password, as on the sign-in page. */
export function AccountPassword({ email, emailWorks }: { email: string; emailWorks: boolean }) {
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function ask() {
    setProblem(null);
    setNote("");
    setBusy(true);
    const answer = await request("/api/auth/request-password-reset", {
      json: { email, redirectTo: "/admin/reset-password" },
      fallback: "The link could not be sent. Try again later.",
    });
    setBusy(false);
    if (!answer.ok) setProblem(answer.message);
    else setNote(`We sent a link to ${email}. Open it within an hour to choose a new password.`);
  }
  return (
    <SettingsCard title="Password" line="You sign in with your email address and password.">
      {problem ? <Alert color="danger" title="Not sent" description={problem} /> : null}
      <div className="oks-set-list">
        <ul aria-label="Change your password">
          <ListRow
            mark={MARKS.key}
            name="Change your password"
            line={
              emailWorks
                ? "We email you a link to choose a new one."
                : "Email is not set up on this site yet, so no link can be sent."
            }
            end={
              <Button
                variant="bordered"
                size="sm"
                isDisabled={busy || !emailWorks}
                onPress={() => void ask()}
              >
                Email me a link
              </Button>
            }
          />
        </ul>
      </div>
      <p role="status" className="oks-status-line">
        {note}
      </p>
    </SettingsCard>
  );
}
