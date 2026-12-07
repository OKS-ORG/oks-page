"use client";
// What the admin says after something is done (audit Q5; spec 07, section 9: success appears as a short toast that screen
// readers announce politely; errors that need action stay on the screen). One oks-ui toast area for the whole admin, drawn
// inside the admin's wrapper so the look's colours reach it. A note for after a full page load (a list that loads again
// after a change) waits in the browser's session storage and is shown once the next screen is there.
import { toast, ToastProvider } from "oks-ui";
import { useEffect, useState } from "react";
import { softMovesReady } from "./admin-navigation";

const KEY = "oks-admin-note";

/** Says that something was done, at once. */
export function announce(text: string) {
  toast.show(text, { type: "success" });
}

/** Says it now when moves stay inside the page (the note stays through the move), else after the next page load. */
export function announceAfterLoad(text: string) {
  if (softMovesReady()) return announce(text);
  try {
    sessionStorage.setItem(KEY, text);
  } catch {
    // Storage switched off: the change is still visible in the list.
  }
}

/** The toast area, placed once in the admin layout. */
export function AdminNotes() {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!host) return;
    let note: string | null;
    try {
      note = sessionStorage.getItem(KEY);
      sessionStorage.removeItem(KEY);
    } catch {
      return;
    }
    if (note) announce(note);
  }, [host]);
  return (
    <div ref={setHost} className="oks-notes">
      {host ? <ToastProvider container={host} position="bottom-right" /> : null}
    </div>
  );
}
