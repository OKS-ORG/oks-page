"use client";
// A section of the editors' right panel: open ones have a heading (and sometimes a word at its end, like "Manage");
// closed ones open when their name is pressed.
import { Accordion, AccordionItem } from "oks-ui";
import { useId, type ReactNode } from "react";

export function PanelSection({
  title,
  action,
  children,
}: {
  title: string;
  /** At the end of the heading's line. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const heading = useId();
  return (
    <section className="oks-side-card" aria-labelledby={heading}>
      <div className="oks-side-head">
        <h2 id={heading}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ClosedSection({
  title,
  startsOpen = false,
  note,
  after,
  children,
}: {
  title: string;
  startsOpen?: boolean;
  /** Shown after the name, also while closed ("2 to look at"). */
  note?: string;
  /** Shown under the heading whether open or closed (a short note). */
  after?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="oks-side-card oks-side-closed" aria-label={title}>
      <Accordion variant="light" isCompact {...(startsOpen ? { defaultExpandedKeys: ["it"] } : {})}>
        <AccordionItem itemKey="it" title={note ? `${title}: ${note}` : title}>
          <div className="oks-side-body">{children}</div>
        </AccordionItem>
      </Accordion>
      {after}
    </section>
  );
}
