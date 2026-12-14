"use client";
// "Need help?" at the top of the setup wizard (setup-*.html): a short note that opens under the bar.
import { Button } from "oks-ui";
import { useState } from "react";

export function WizardHelp() {
  const [open, setOpen] = useState(false);
  return (
    <div className="oks-wz-help-box">
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={open}
        aria-controls="wizard-help"
        aria-label="Need help?"
        onPress={() => setOpen((now) => !now)}
      >
        <svg
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.4 M12 17h.01" />
        </svg>
        <span className="oks-wz-help-words">Need help?</span>
      </Button>
      {open ? (
        <p id="wizard-help" role="note">
          Every answer here can be changed later in Settings, so nothing is final. If a step does
          not work, the message on it says why; the server&apos;s log has the details.
        </p>
      ) : null}
    </div>
  );
}
