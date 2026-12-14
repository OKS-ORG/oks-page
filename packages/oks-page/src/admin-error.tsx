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
const svg = (d: string, className = "oks-msg-icon") => (
  <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className={className}>
    <path d={d} />
  </svg>
);
const WARNING = "M12 4 2.5 20h19zM12 10v4M12 17h.01";
const AGAIN = "M20 11a8 8 0 0 0-14.8-3.5M4 4v4h4M4 13a8 8 0 0 0 14.8 3.5M20 20v-4h-4";
const COPY = "M8 8h11v11H8zM5 16V5h11";
const DONE = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 12.5l2.5 2.5 4.5-5";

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
    <AdminMessage
      title={TITLE}
      art={<span className="oks-msg-mark">{svg(WARNING, "oks-msg-mark-icon")}</span>}
    >
      <title data-oks-error="">{TITLE}</title>
      <p>
        Something went wrong on the site while making this screen. Nothing you saved is lost. Try
        again; if it keeps happening, copy the details and send them to whoever looks after the
        site.
      </p>
      <div className="oks-msg-actions">
        <Button
          color="primary"
          isDisabled={trying}
          startContent={svg(AGAIN)}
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
        <Button variant="bordered" startContent={svg(COPY)} onPress={() => void copy()}>
          Copy the details
        </Button>
      </div>
      <p role="status" className="oks-msg-note" data-tone={copied ?? undefined}>
        {copied === "yes" ? (
          <>
            {svg(DONE)}
            The details are copied.
          </>
        ) : copied === "no" ? (
          "They could not be copied. Select them below instead."
        ) : null}
      </p>
      {copied === "no" ? <pre className="oks-msg-details">{details()}</pre> : null}
    </AdminMessage>
  );
}
