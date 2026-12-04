"use client";
// What the admin shows when a screen fails to open (audit Q2; spec 07, section 9, and the design's "Copy the details" instead
// of a code): what happened, that nothing saved is lost, and what to do next. It takes the place of the screen, drawn like the
// admin's other messages (the page that does not exist, the sign-in): beside the menu for a person who is signed in, else one
// card with the heading, the words and the buttons.
import { Button } from "oks-ui";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { AdminMessage } from "./admin-frame";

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
  useEffect(() => console.error(error), [error]);
  // The tab must say what is shown. The failed screen's own title can reach the page after this one, at any moment while
  // the screen streams in (seen on GitHub's machines after steps 274 and 275), so it is put back for as long as this
  // screen is shown: this screen's title is kept first in the head, which is the one the tab shows. The failed screen's
  // title is left as it is, so the tab says its name again once "Try again" opens it.
  useEffect(() => {
    const keep = () => {
      const mine = document.head.querySelector("title[data-oks-error]");
      if (mine && document.head.querySelector("title") !== mine) document.head.prepend(mine);
    };
    keep();
    const watch = new MutationObserver(keep);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => watch.disconnect();
  }, []);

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
    <AdminMessage title={TITLE}>
      <title data-oks-error="">{TITLE}</title>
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
    </AdminMessage>
  );
}
