"use client";
// "Sign in with a passkey" on the sign-in page (spec 02): a fingerprint, face or device PIN instead of a password. Shown
// only when the site has a real host name (passkeys do not work on an IP address) and the browser can do passkeys.
// While the browser asks for the passkey, the card shows "Waiting for your passkey" as the board draws it (step 297).
import { browserSupportsWebAuthn, startAuthentication } from "@oks-page/auth/passkey-client";
import { Alert, Button } from "oks-ui";
import { useEffect, useState } from "react";
import { request } from "./admin-request";
import { EntryHero, Icon, ICONS } from "./entry-parts";

export function PasskeySignIn({
  onWaiting,
  onSignedIn,
}: {
  /** Told when the waiting screen opens and closes, so the sign-in form can step aside. */
  onWaiting: (waiting: boolean) => void;
  onSignedIn: () => void;
}) {
  const [supported, setSupported] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => setSupported(browserSupportsWebAuthn()), []);
  if (!supported) return null;

  const wait = (on: boolean) => {
    setWaiting(on);
    onWaiting(on);
  };

  async function signIn() {
    setProblem(null);
    wait(true);
    try {
      const asked = await request<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
        "/api/auth/passkey/generate-authenticate-options",
      );
      if (asked.status === 0) {
        setProblem(asked.message);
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
        return;
      }
      onSignedIn();
    } catch (error) {
      // The person closed the browser's own window: nothing went wrong.
      const cancelled = (error as { name?: string })?.name === "NotAllowedError";
      setProblem(
        cancelled
          ? "The passkey was not used. Try again, or sign in with your password."
          : "The passkey could not be used here. Sign in with your password.",
      );
    }
  }

  if (waiting)
    return (
      <section aria-labelledby="passkey-waiting" className="oks-entry-waiting">
        <EntryHero d={ICONS.key} tone="accent" big />
        <h1 id="passkey-waiting">Waiting for your passkey</h1>
        <p>
          Follow the prompt from your browser or phone. Nothing happens? Check your device is
          unlocked.
        </p>
        {problem ? <Alert color="danger" title="Not signed in" description={problem} /> : null}
        <Button variant="bordered" className="oks-entry-wide" onPress={() => void signIn()}>
          Try again
        </Button>
        <Button variant="link" className="oks-entry-center" onPress={() => wait(false)}>
          Use your password instead
        </Button>
      </section>
    );

  return (
    <section aria-labelledby="passkey-sign-in" className="oks-passkey">
      <h2 id="passkey-sign-in" className="oks-sr-only">
        Sign in with a passkey
      </h2>
      <Button variant="bordered" onPress={() => void signIn()}>
        <Icon d={ICONS.key} size={18} />
        Sign in with a passkey
      </Button>
      <div className="oks-or" aria-hidden="true">
        <span />
        or
        <span />
      </div>
    </section>
  );
}
