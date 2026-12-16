"use client";
// The page builder's Preview menu (step 336, board builder-preview): open the preview in a new tab, look at it on a
// phone by scanning a code, or copy a link for someone without an account. Each shows the last saved version.
import { Button } from "oks-ui";
import { useEffect, useRef, useState } from "react";
import { request } from "./admin-request";
import { EditorIcon } from "./editor-icons";
import { qrOf } from "./qr";

async function linkFor(id: string, days: number): Promise<string | null> {
  const answer = await request<{ url?: string }>(`/api/admin/entries/${id}/preview-link`, {
    json: { days },
    fallback: "The link could not be made.",
  });
  const url = answer.body?.url;
  return answer.ok && url ? new URL(url, window.location.origin).href : null;
}

function RowIcon({ d }: { d: string }) {
  return (
    <span className="oks-pmenu-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d={d} />
      </svg>
    </span>
  );
}

const OPEN = "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5";
const LINK =
  "M9 15l6-6M11 6l.46-.54a5 5 0 0 1 7.07 7.07l-.53.47M13 18l-.4.53a5.07 5.07 0 0 1-7.12 0a4.97 4.97 0 0 1 0-7.07l.52-.46";
const CLOCK = "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 7v5l3 2";

export function BuilderPreview({
  id,
  previewHref,
  unsaved,
}: {
  id: string;
  previewHref: string;
  /** Whether there are changes not saved yet (the preview shows the last save). */
  unsaved: () => boolean;
}) {
  const [open, setOpen] = useState(false);
  // The code for the phone: a link that lasts a day, made when the menu first opens and kept for 12 hours.
  const [phone, setPhone] = useState<{ qr: string; at: number } | "making" | "failed" | null>(null);
  const [copied, setCopied] = useState("");
  const [changed, setChanged] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const makePhone = async () => {
    setPhone("making");
    const url = await linkFor(id, 1);
    setPhone(url ? { qr: qrOf(url), at: Date.now() } : "failed");
  };
  const toggle = () => {
    if (!open) {
      setCopied("");
      setChanged(unsaved());
      const fresh = phone && typeof phone === "object" && Date.now() - phone.at < 12 * 3600_000;
      if (!fresh && phone !== "making") void makePhone();
    }
    setOpen(!open);
  };
  const copy = async () => {
    const url = await linkFor(id, 7);
    if (!url) return setCopied("The link could not be made. Try again.");
    try {
      await navigator.clipboard.writeText(url);
      setCopied("Copied. The link works for 7 days.");
    } catch {
      setCopied(url);
    }
  };
  return (
    <span className="oks-pmenu" ref={box}>
      <Button
        variant="bordered"
        className="oks-editbar-more"
        data-open={open ? "true" : undefined}
        startContent={<EditorIcon name="eye" />}
        endContent={<EditorIcon name="down" />}
        aria-expanded={open}
        aria-haspopup="dialog"
        onPress={toggle}
      >
        Preview
      </Button>
      {open ? (
        <div className="oks-pmenu-pop" role="dialog" aria-label="Preview">
          <a
            className="oks-pmenu-row"
            href={previewHref}
            target="_blank"
            rel="noreferrer"
            onClick={() => setOpen(false)}
          >
            <RowIcon d={OPEN} />
            <span className="oks-pmenu-words">
              <strong>Open in a new tab</strong>
              <small>See the last save on this computer</small>
            </span>
            <kbd>Ctrl P</kbd>
          </a>
          <div className="oks-pmenu-phone">
            <span className="oks-pmenu-code">
              {phone && typeof phone === "object" ? (
                // eslint-disable-next-line @next/next/no-img-element -- a code made in the browser (data URL)
                <img
                  src={phone.qr}
                  alt="Code to scan with your phone's camera"
                  width={104}
                  height={104}
                />
              ) : (
                <small role="status">{phone === "failed" ? "Not made" : "Making…"}</small>
              )}
            </span>
            <span className="oks-pmenu-words">
              <strong>Preview on your phone</strong>
              <small>
                Point your phone&apos;s camera at the code. The page opens there; nobody else can
                see it.
              </small>
              {phone === "failed" ? (
                <Button size="sm" variant="bordered" onPress={() => void makePhone()}>
                  Try again
                </Button>
              ) : (
                <span className="oks-pmenu-when">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={CLOCK} />
                  </svg>
                  Works for 24 hours
                </span>
              )}
            </span>
          </div>
          <div className="oks-pmenu-row">
            <RowIcon d={LINK} />
            <span className="oks-pmenu-words">
              <strong>Copy a preview link</strong>
              <small>{copied || "Send the page to someone to check"}</small>
            </span>
            <Button size="sm" variant="bordered" onPress={() => void copy()}>
              Copy
            </Button>
          </div>
          {changed ? (
            <p className="oks-pmenu-foot" role="note">
              You have changes that are not saved yet: the preview shows the last save.
            </p>
          ) : null}
        </div>
      ) : null}
    </span>
  );
}
