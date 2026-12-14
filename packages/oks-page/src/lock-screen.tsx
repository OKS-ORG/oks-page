"use client";
// The lock card (approved 10 Dec 2026, admin-lock.html): the site, the person, "Locked. You are still signed in.", the
// password and Unlock, Unlock with a passkey, and "Not you? Sign out". After Lock now it stands over the blurred admin,
// which keeps what was being written; after a page load while locked it is the whole page (the sign-in address).
import { browserSupportsWebAuthn, startAuthentication } from "@oks-page/auth/passkey-client";
import { Alert, Button, PasswordField } from "oks-ui";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { adminMove } from "./admin-navigation";
import { request } from "./admin-request";
import { forgetAdminPage, LAST_PAGE_KEY, nextPage } from "./last-admin-page";

const svg = (d: string, className: string) => (
  <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className={className}>
    <path d={d} />
  </svg>
);
const LOCK = "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z M12 15v2";
const ARROW = "M5 12h14M13 6l6 6-6 6";
const FINGERPRINT =
  "M18.9 7a8 8 0 0 1 1.1 5v1a6 6 0 0 0 .8 3M8 11a4 4 0 0 1 8 0v1a10 10 0 0 0 2 6M12 11v2a14 14 0 0 0 2.5 8M8 15a18 18 0 0 0 1.8 6M4.9 19a22 22 0 0 1-.9-7v-1a8 8 0 0 1 12-6.9";
const SAVED =
  "M6 4h10l4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M12 14a2 2 0 1 0 0 4a2 2 0 0 0 0-4M14 4v4H8V4";

export interface LockCardProps {
  siteName: string;
  person: { name: string; email: string; photo?: string | null };
  /** The site can use passkeys (it has a real host name). */
  passkeys: boolean;
  /** The admin behind the card is kept, with what was being written (after Lock now). */
  keeps: boolean;
  /** Called once the admin is unlocked. */
  onUnlocked: () => void;
  /** The admin locked itself after these minutes without use (admin-lock.html: "Locked after 15 minutes away."). */
  awayFor?: number;
  /** The card is the page's own title (h1), not a window over a screen that has one. */
  page?: boolean;
}

/** Whether the browser can use passkeys does not change while the page is open: nothing to watch. */
const noWatch = () => () => undefined;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.slice(0, 1).toUpperCase())
    .join("") || "?";

export function LockCard({
  siteName,
  person,
  passkeys,
  keeps,
  awayFor,
  onUnlocked,
  page,
}: LockCardProps) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The browser knows whether it can use a passkey; the server draws the card without the button.
  const canPasskey = useSyncExternalStore(
    noWatch,
    () => passkeys && browserSupportsWebAuthn(),
    () => false,
  );
  useEffect(() => {
    form.current?.querySelector<HTMLInputElement>('input[type="password"]')?.focus();
  }, []);

  const signedOut = () => adminMove("/admin/login");

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    if (!password) {
      setProblem("Write your password.");
      return;
    }
    setBusy(true);
    const answer = await request("/api/admin/unlock", { json: { password } });
    setBusy(false);
    form.current?.reset();
    if (answer.ok) {
      setProblem(null);
      onUnlocked();
    } else if (answer.status === 401) signedOut();
    else setProblem(answer.message);
  }

  async function withPasskey() {
    setProblem(null);
    try {
      const asked = await request<Parameters<typeof startAuthentication>[0]["optionsJSON"]>(
        "/api/auth/passkey/generate-authenticate-options",
      );
      if (!asked.ok || !asked.body) throw new Error("options");
      const response = await startAuthentication({ optionsJSON: asked.body });
      const verified = await request("/api/auth/passkey/verify-authentication", {
        json: { response },
      });
      if (!verified.ok) {
        setProblem("That passkey was not accepted. Try again, or use your password.");
        return;
      }
      // A passkey signs in afresh. Someone else's passkey is a new person: the admin opens for them from the start.
      const now = await request<{ user?: { email?: string } }>("/api/auth/get-session");
      if (now.body?.user?.email !== person.email) adminMove("/admin");
      else onUnlocked();
    } catch (error) {
      setProblem(
        (error as { name?: string })?.name === "NotAllowedError"
          ? "The passkey was not used. Try again, or use your password."
          : "The passkey could not be used here. Use your password.",
      );
    }
  }

  async function signOut() {
    forgetAdminPage();
    await request("/api/auth/sign-out", { json: {} });
    signedOut();
  }

  const Title = page ? "h1" : "h2";
  return (
    <section
      className="oks-lock-card"
      {...(page ? {} : { role: "dialog", "aria-modal": true })}
      aria-labelledby={id}
    >
      <p className="oks-lock-site">
        <span className="oks-lock-mark" aria-hidden="true">
          {siteName.slice(0, 1).toUpperCase()}
        </span>
        {siteName}
      </p>
      {person.photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="oks-lock-avatar" src={person.photo} alt="" />
      ) : (
        <span className="oks-lock-avatar" aria-hidden="true">
          {initials(person.name)}
        </span>
      )}
      <Title id={id} className="oks-lock-name">
        {person.name}
      </Title>
      <p className="oks-lock-why">
        {svg(LOCK, "oks-lock-icon")}
        {awayFor
          ? `Locked after ${awayFor} ${awayFor === 1 ? "minute" : "minutes"} away. You are still signed in.`
          : "Locked. You are still signed in."}
      </p>
      {problem ? <Alert color="danger" title={problem} /> : null}
      <form ref={form} className="oks-lock-form" onSubmit={(e) => void unlock(e)}>
        <PasswordField
          name="password"
          label="Password"
          autoComplete="current-password"
          startIcon={svg(LOCK, "oks-lock-icon")}
          error={problem !== null}
        />
        <Button
          type="submit"
          color="primary"
          fullWidth
          isDisabled={busy}
          endContent={svg(ARROW, "oks-lock-icon")}
        >
          Unlock
        </Button>
      </form>
      {canPasskey ? (
        <>
          <p className="oks-lock-or">or</p>
          <Button
            variant="bordered"
            fullWidth
            startContent={svg(FINGERPRINT, "oks-lock-icon")}
            onPress={() => void withPasskey()}
          >
            Unlock with a passkey
          </Button>
        </>
      ) : null}
      {keeps ? (
        <p className="oks-lock-kept">
          {svg(SAVED, "oks-lock-icon")}
          Your unsaved changes are kept.
        </p>
      ) : null}
      <Button variant="link" className="oks-lock-out" onPress={() => void signOut()}>
        Not you? Sign out
      </Button>
    </section>
  );
}

/** The lock card as the whole page, after a page load while locked: unlocking goes back to the page that was open. */
export function LockPage(props: Omit<LockCardProps, "keeps" | "onUnlocked" | "page">) {
  return (
    <div className="oks-lock-cover" data-page="true">
      <LockCard
        {...props}
        keeps={false}
        page
        onUnlocked={() => {
          let stored: string | null = null;
          try {
            stored = window.sessionStorage.getItem(LAST_PAGE_KEY);
          } catch {
            // Storage switched off: the dashboard.
          }
          adminMove(nextPage(true, stored));
        }}
      />
    </div>
  );
}
