"use client";
// The form on the invitation page: the invited person's name (they may change it) and the password they choose.
import { Alert, Button, PasswordField, TextField } from "oks-ui";
import { useState, type FormEvent } from "react";
import { request } from "./admin-request";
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
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    if (password.length < shortest)
      return setProblem(`The password needs at least ${shortest} characters.`);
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
    <form method="post" onSubmit={(event) => void submit(event)} aria-label="Join the site">
      {problem ? <Alert color="danger" title="Not done" description={problem} /> : null}
      <TextField name="name" label="Your name" required value={name} onChange={setName} />
      <TextField name="email" label="Email" type="email" readOnly value={email} />
      <div>
        <PasswordField
          name="password"
          label="Choose a password"
          description={`At least ${shortest} characters.`}
          required
          value={password}
          onChange={setPassword}
        />
        <PasswordStrength password={password} shortest={shortest} />
      </div>
      <Button type="submit" color="primary" isDisabled={busy}>
        Create my account
      </Button>
      <p className="oks-entry-note">
        This link works once. Ask for a new one if it stopped working.
      </p>
    </form>
  );
}
