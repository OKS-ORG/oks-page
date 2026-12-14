"use client";
// The form on the invitation page: the invited person's name (they may change it) and the password they choose.
import { Alert, Button, PasswordField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
import { Icon, ICONS } from "./entry-parts";
import { ConfirmPassword } from "./password-reset-forms";
import { PasswordStrength } from "./password-strength";
import { adminMove } from "./admin-navigation";

export function InviteForm({
  token,
  name: invited,
  email,
  shortest,
}: {
  /** The shortest password the site accepts (Settings > Security). */
  shortest: number;
  token: string;
  name: string;
  email: string;
}) {
  const [name, setName] = useState(invited);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    if (password.length < shortest)
      return setProblem(`The password needs at least ${shortest} characters.`);
    if (confirm !== password)
      return setProblem("The two passwords are not the same. Type it again in both boxes.");
    setBusy(true);
    const answer = await request("/api/invite/accept", {
      json: { token, name, password },
      fallback: "It did not work. Try again.",
    });
    if (answer.ok) {
      adminMove("/admin");
      return;
    }
    setProblem(answer.message);
    setBusy(false);
  }

  return (
    <form
      method="post"
      onSubmit={(event) => void submit(event)}
      aria-label="Join the site"
      className="oks-gate-form"
    >
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <TextField
        name="name"
        label="Your name"
        required
        autoComplete="name"
        startIcon={<Icon d={ICONS.user} size={18} />}
        value={name}
        onChange={setName}
      />
      <TextField
        name="email"
        label="Email"
        type="email"
        readOnly
        startIcon={<Icon d={ICONS.mailLine} size={18} />}
        endIcon={<Icon d={ICONS.lockLine} size={16} />}
        value={email}
      />
      <div className="oks-entry-field">
        <PasswordField
          name="password"
          label="Choose a password"
          description={`At least ${shortest} characters.`}
          required
          autoComplete="new-password"
          startIcon={<Icon d={ICONS.lockLine} size={18} />}
          value={password}
          onChange={setPassword}
        />
        <PasswordStrength password={password} shortest={shortest} />
      </div>
      <ConfirmPassword password={password} value={confirm} onChange={setConfirm} />
      <Button type="submit" color="primary" className="oks-gate-main" isDisabled={busy}>
        Create my account
        <Icon d={ICONS.forward} size={18} />
      </Button>
      <p className="oks-gate-note">This link works once.</p>
    </form>
  );
}
