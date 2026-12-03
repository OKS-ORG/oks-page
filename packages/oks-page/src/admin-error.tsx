"use client";
// What the admin shows when a screen fails to open (audit Q2; spec 07, section 9, and the design's "Copy the details" instead
// of a code): what happened, that nothing saved is lost, and what to do next. It takes the place of the screen, drawn like the
// admin's other messages (the page that does not exist, the sign-in): one card with the heading, the words and the buttons.
import { Button } from "oks-ui";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

const TITLE = "This screen could not be opened";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const [trying, startTrying] = useTransition();
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  useEffect(() => {
    console.error(error);
    // The failed screen's own title can reach the page after this one's: the tab must say what is shown.
    document.title = TITLE;
  }, [error]);

  /** What the person can send to whoever looks after the site: where, when, and the reference in the server's log. */
  const details = () =>
    [
      `Address: ${window.location.href}`,
      `Time: ${new Date().toISOString()}`,
      `Reference: ${error.digest ?? "none"}`,
      `Message: ${error.message || "none"}`,
    ].join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(details());
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  }

  return (
    <main id="main" tabIndex={-1}>
      <title>{TITLE}</title>
      <h1>{TITLE}</h1>
      <p>
        Something went wrong on the site while making this screen. Nothing you saved is lost. Try
        again; if it keeps happening, copy the details and send them to whoever looks after the
        site.
      </p>
      <div className="oks-error-actions">
        <Button
          color="primary"
          isDisabled={trying}
          onPress={() =>
            startTrying(() => {
              router.refresh();
              reset();
            })
          }
        >
          Try again
        </Button>
        <Button variant="bordered" href="/admin">
          Go to the dashboard
        </Button>
        <Button variant="bordered" onPress={() => void copy()}>
          Copy the details
        </Button>
      </div>
      <p role="status" className="oks-error-note">
        {copied === "yes"
          ? "The details are copied."
          : copied === "no"
            ? "They could not be copied. Select them below instead."
            : null}
      </p>
      {copied === "no" ? <pre className="oks-error-details">{details()}</pre> : null}
    </main>
  );
}
