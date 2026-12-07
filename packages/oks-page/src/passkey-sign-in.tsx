"use client";
// "Sign in with a passkey" on the sign-in page (spec 02): a fingerprint, face or device PIN instead of a password. Shown
// only when the site has a real host name (passkeys do not work on an IP address) and the browser can do passkeys.
import { browserSupportsWebAuthn, startAuthentication } from "@oks-page/auth/passkey-client";
import { Alert, Button } from "oks-ui";
import { useEffect, useState } from "react";
import { request } from "./admin-request";
import { adminMove } from "./admin-navigation";

export function PasskeySignIn() {
  const [supported, setSupported] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setSupported(browserSupportsWebAuthn()), []);
  if (!supported) return null;

  async function signIn() {
    setProblem(null);
    setBusy(true);
    try {
      const asked = await request<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
        "/api/auth/passkey/generate-authenticate-options",
      );
      if (asked.status === 0) {
        setProblem(asked.message);
        setBusy(false);
        return;
      }
      if (!asked.ok || !asked.body) throw new Error("options");
      const response = await startAuthentication({ optionsJSON: asked.body });
      const verified = await request("/api/auth/passkey/verify-authentication", {
        json: { response },
      });
      if (!verified.ok) {
        setProblem(
          verified.status === 0
            ? verified.message
            : "That passkey was not accepted. Try again, or sign in with your password.",
        );
        setBusy(false);
        return;
      }
      adminMove("/admin");
    } catch (error) {
      // The person closed the browser's own window: nothing went wrong.
      const cancelled = (error as { name?: string })?.name === "NotAllowedError";
      setProblem(
        cancelled
          ? "The passkey was not used. Try again, or sign in with your password."
          : "The passkey could not be used here. Sign in with your password.",
      );
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="passkey-sign-in" className="oks-passkey">
      <h2 id="passkey-sign-in" className="oks-sr-only">
        Sign in with a passkey
      </h2>
      {problem ? <Alert color="danger" title="Not signed in" description={problem} /> : null}
      <Button isDisabled={busy} onPress={() => void signIn()}>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M15 7a4 4 0 1 1-3.5 6L4 20.5V17h3v-3h3l1.5-1.5A4 4 0 0 1 15 7z" />
        </svg>
        Sign in with a passkey
      </Button>
      <p className="oks-passkey-note">
        Use the fingerprint, face or PIN of this device instead of a password.
      </p>
      <div className="oks-or" aria-hidden="true">
        <span />
        or
        <span />
      </div>
    </section>
  );
}
