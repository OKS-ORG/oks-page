"use client";
// The visitor's form: an address and what they would like. The answer is always the same: an email with a link is on its way.
import { Alert, Button, RadioGroupField, TextField } from "oks-ui";
// A public page: the root layout does not bring the parts' styles (layout.tsx).
import "oks-ui/components.css";
import { useState } from "react";

export function PrivacyRequestForm() {
  const [email, setEmail] = useState("");
  const [kind, setKind] = useState<"export" | "delete">("export");
  const [trap, setTrap] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setProblem(null);
    setBusy(true);
    const response = await fetch("/api/privacy/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, kind, _hp: trap }),
    });
    setBusy(false);
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      setProblem(body?.message ?? "The request could not be sent. Please try again later.");
      return;
    }
    setSentTo(email.trim());
  }

  if (sentTo)
    return (
      <div role="status">
        <h2 style={{ fontSize: "16px" }}>Check your email</h2>
        <p>
          We sent a message to {sentTo} with a link. Open the link to confirm that this request is
          yours. It works for 7 days, and nothing happens until you do.
        </p>
        <p>If nothing arrives, look in your spam folder, or ask again in an hour.</p>
      </div>
    );

  return (
    <form
      aria-label="Ask about your personal data"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {problem ? <Alert color="danger" title="Not sent" description={problem} /> : null}
      <TextField
        type="email"
        label="Your email address"
        required
        autoComplete="email"
        value={email}
        onChange={setEmail}
      />
      <RadioGroupField
        label="What would you like?"
        name="kind"
        value={kind}
        onChange={(value) => setKind(value as "export" | "delete")}
        options={[
          { value: "export", label: "Send me a copy of my personal data" },
          { value: "delete", label: "Delete my personal data" },
        ]}
      />
      {/* A field no person sees or reaches; a program that fills in everything fills this in too. */}
      <div aria-hidden="true" style={{ position: "absolute", insetInlineStart: "-9999px" }}>
        <label>
          Leave this empty
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={trap}
            onChange={(event) => setTrap(event.target.value)}
          />
        </label>
      </div>
      <div>
        <Button type="submit" color="primary" isDisabled={busy || email.trim() === ""}>
          Send me the confirmation link
        </Button>
      </div>
    </form>
  );
}
