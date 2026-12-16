"use client";
// The page builder's "N tips" button and its "Before you publish" list (step 336, board builder-check): what the
// accessibility check and the page's settings find, each with a way to it. Advice only: nothing here blocks publishing.
import { Button } from "oks-ui";
import { useEffect, useRef, useState } from "react";
import { checkAccessibility, type AccessibilityRule, type CheckedBlock } from "./accessibility";

/** What the builder lets the list do: choose a block, ask for a picture's description. */
export interface CheckControls {
  select: (id: string) => void;
  describe: (id: string) => void;
}

/** What each check looks at, said when it finds nothing. */
const PASSED: { rules: (AccessibilityRule | "title" | "description")[]; words: string }[] = [
  { rules: ["title"], words: "The page has a title" },
  { rules: ["description"], words: "A search description is written" },
  { rules: ["missing-alt"], words: "Every picture has a description" },
  { rules: ["skipped-heading"], words: "Headings are in order" },
  { rules: ["empty-link", "vague-link"], words: "Links say where they go" },
  { rules: ["low-contrast"], words: "Text is easy to read on its background" },
  { rules: ["table-header"], words: "Tables have a header row" },
  { rules: ["long-paragraph"], words: "Paragraphs are short enough to read" },
];

/** The line each kind of tip starts with. */
const TITLES: Record<AccessibilityRule, string> = {
  "missing-alt": "A photo has no description",
  "skipped-heading": "A heading skips a level",
  "empty-link": "A link has no words",
  "vague-link": "A link does not say where it goes",
  "table-header": "A table has no header row",
  "low-contrast": "Some text is hard to read",
  "long-paragraph": "A paragraph is long",
};

/** The small picture beside each tip. */
const ICON: Partial<Record<Tip["rule"], string>> = {
  "missing-alt":
    "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 16l5-5 4 4 2-2 5 5M15 8h.01",
  "empty-link":
    "M9 15l6-6M11 6l.46-.54a5 5 0 0 1 7.07 7.07l-.53.47M13 18l-.4.53a5.07 5.07 0 0 1-7.12 0a4.97 4.97 0 0 1 0-7.07l.52-.46",
  "vague-link":
    "M9 15l6-6M11 6l.46-.54a5 5 0 0 1 7.07 7.07l-.53.47M13 18l-.4.53a5.07 5.07 0 0 1-7.12 0a4.97 4.97 0 0 1 0-7.07l.52-.46",
};
const NOTE = "M12 8v4M12 16h.01M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18";

interface Tip {
  key: string;
  rule: AccessibilityRule | "title" | "description";
  title: string;
  text: string;
  blockId: string | null;
}

export function BuilderCheck({
  blocks,
  title,
  description,
  controls,
  onSettings,
  publish,
}: {
  blocks: unknown[];
  title: string;
  /** The search description, or null while it is not known. */
  description: string | null;
  controls: () => CheckControls | null;
  /** Opens the page's settings (where the title and the search description are written). */
  onSettings: () => void;
  /** The page's main button ("Publish", "Update"...). */
  publish: { label: string; onPress: () => void; disabled: boolean };
}) {
  const [open, setOpen] = useState(false);
  const [skipped, setSkipped] = useState<string[]>([]);
  const box = useRef<HTMLSpanElement>(null);
  const issues = checkAccessibility(blocks as CheckedBlock[]);
  const tips: Tip[] = issues.map((issue, i) => ({
    key: `${issue.rule}-${issue.blockId}-${i}`,
    rule: issue.rule,
    title: TITLES[issue.rule],
    text: `${issue.message} (${issue.where})`,
    blockId: issue.blockId,
  }));
  if (title.trim() === "")
    tips.push({
      key: "title",
      rule: "title",
      title: "Page title",
      text: "The page has no title yet. It is shown in the browser tab and in search results.",
      blockId: null,
    });
  if (description === "")
    tips.push({
      key: "description",
      rule: "description",
      title: "Search description",
      text: "No search description yet, so search engines show the first words of the page.",
      blockId: null,
    });
  const shown = tips.filter((t) => !skipped.includes(t.key));
  const found = new Set(tips.map((t) => t.rule));
  const passed = PASSED.filter(
    (p) =>
      !p.rules.some((r) => found.has(r)) && !(p.rules[0] === "description" && description === null),
  );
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
  const count = shown.length;
  return (
    <span className="oks-check" ref={box} data-oks-tour="check">
      <Button
        variant="bordered"
        className="oks-check-button"
        data-tone={count > 0 ? "tips" : "none"}
        aria-expanded={open}
        aria-haspopup="dialog"
        startContent={
          <svg className="oks-check-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 3h6v4H9zM9 12h6M9 16h4" />
          </svg>
        }
        onPress={() => setOpen(!open)}
      >
        {count === 0 ? "No tips" : count === 1 ? "1 tip" : `${count} tips`}
      </Button>
      {open ? (
        <div className="oks-check-pop" role="dialog" aria-label="Before you publish">
          <header>
            <h2>Before you publish</h2>
            <p>
              {count === 0
                ? "Nothing to look at. This page is ready."
                : `${count === 1 ? "1 tip" : `${count} tips`} · nothing blocks publishing`}
            </p>
            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              className="oks-check-close"
              aria-label="Close"
              onPress={() => setOpen(false)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </Button>
          </header>
          {count > 0 ? (
            <ul className="oks-check-tips">
              {shown.map((t) => (
                <li key={t.key}>
                  <span className="oks-check-mark" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d={ICON[t.rule] ?? NOTE} />
                    </svg>
                  </span>
                  <div>
                    <strong>{t.title}</strong>
                    <p>{t.text}</p>
                    <span className="oks-check-actions">
                      {t.rule === "missing-alt" && t.blockId ? (
                        <Button
                          size="sm"
                          color="primary"
                          onPress={() => {
                            controls()?.describe(t.blockId!);
                            setOpen(false);
                          }}
                        >
                          Fix it
                        </Button>
                      ) : null}
                      {t.blockId ? (
                        <Button
                          size="sm"
                          variant="bordered"
                          onPress={() => {
                            controls()?.select(t.blockId!);
                            setOpen(false);
                          }}
                        >
                          Show me
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="bordered"
                          onPress={() => {
                            onSettings();
                            setOpen(false);
                          }}
                        >
                          Open the settings
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() => setSkipped([...skipped, t.key])}
                      >
                        Skip
                      </Button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
          {passed.length > 0 ? (
            <section className="oks-check-good" aria-label="Looks good">
              <h3>Looks good</h3>
              <ul>
                {passed.map((p) => (
                  <li key={p.words}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M5 12l5 5L20 7" />
                    </svg>
                    {p.words}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <footer>
            <Button variant="bordered" onPress={() => setOpen(false)}>
              Keep editing
            </Button>
            <Button
              color="primary"
              isDisabled={publish.disabled}
              onPress={() => {
                setOpen(false);
                publish.onPress();
              }}
            >
              {publish.label}
            </Button>
          </footer>
        </div>
      ) : null}
    </span>
  );
}
