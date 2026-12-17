"use client";
// The switch visitors use to choose light or dark for themselves (only when the owner turned it on). The choice is kept
// in the visitor's own browser, under one name, and goes nowhere else. A theme puts it in its header as an icon
// (ModeButton, step 341); a theme without one gets the small floating button (ColorModeSwitch).
import { COLOR_MODE_STORAGE_KEY } from "@oks-page/core/theme";
import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "./site-icons";

function useDarkMode(): [boolean, () => void] {
  const [dark, setDark] = useState(false);
  // The script has set the mode before the page was drawn; the switch only reads it. Every switch on the page follows
  // the others (the header's and the menu panel's).
  useEffect(() => {
    const read = () => setDark(document.documentElement.dataset["theme"] === "dark");
    read();
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, []);
  const toggle = () => {
    const next = document.documentElement.dataset["theme"] === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(COLOR_MODE_STORAGE_KEY, next);
    } catch {
      // Storage may be blocked; the choice then lasts until the page is left.
    }
    setDark(next === "dark");
  };
  return [dark, toggle];
}

export function ColorModeSwitch() {
  const [dark, toggle] = useDarkMode();
  return (
    <p className="oks-color-mode" style={{ textAlign: "end", margin: 0 }}>
      <button
        type="button"
        aria-pressed={dark}
        style={{ minBlockSize: "24px", minInlineSize: "24px", cursor: "pointer" }}
        onClick={toggle}
      >
        Dark mode
      </button>
    </p>
  );
}

/** The header's icon; `labelled` also writes the words (the phone's menu panel). */
export function ModeButton({ labelled = false }: { labelled?: boolean }) {
  const [dark, toggle] = useDarkMode();
  return (
    <button
      type="button"
      className="oks-mode-button"
      aria-pressed={dark}
      {...(labelled ? {} : { "aria-label": "Dark mode" })}
      onClick={toggle}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
      {labelled ? <span>Dark mode</span> : null}
    </button>
  );
}
