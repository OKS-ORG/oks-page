"use client";
// The button that confirms a request. Opening the link only shows this page; the request is confirmed when the person
// presses the button, so a program that fetches the link (an email scanner) confirms nothing.
import { Alert, Button } from "oks-ui";
// A public page: the root layout does not bring the parts' styles (layout.tsx).
import "oks-ui/components.css";
import { useState } from "react";
import { request } from "./admin-request";

export function PrivacyConfirmButton({ token }: { token: string }) {
  const [state, setState] = useState<
    { kind: "ready" } | { kind: "done"; text: string } | { kind: "problem"; text: string }
  >({
    kind: "ready",
  });
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    const answer = await request<{ kind?: string; already?: boolean }>("/api/privacy/confirm", {
      json: { token },
      fallback: "This could not be confirmed. Please try again later.",
    });
    setBusy(false);
    if (!answer.ok) {
      setState({ kind: "problem", text: answer.message });
      return;
    }
    setState({
      kind: "done",
      text: answer.body?.already
        ? "Your request was confirmed already. The site owner will answer it."
        : "Thank you. Your request is confirmed. The site owner will answer it within 30 days.",
    });
  }

  if (state.kind === "done")
    return <Alert color="success" title="Confirmed" description={state.text} />;
  return (
    <>
      {state.kind === "problem" ? (
        <Alert color="danger" title="Not confirmed" description={state.text} />
      ) : null}
      <div>
        <Button color="primary" isDisabled={busy} onPress={() => void confirm()}>
          Yes, this request is mine
        </Button>
      </div>
    </>
  );
}
