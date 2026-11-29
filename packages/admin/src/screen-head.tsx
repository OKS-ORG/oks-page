// The head of a screen: its title (the page's one h1), the line under it, and its buttons at the end of the title's line.
// A screen whose line or buttons change in the browser draws this itself, and tells the shell with `ownHead`.
import { PageTitle } from "oks-ui";
import type { ReactNode } from "react";

export interface ScreenHeadProps {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

export function ScreenHead({ title, subtitle, actions }: ScreenHeadProps) {
  return (
    <div className="oks-title-row">
      <PageTitle as="h1" title={title} {...(subtitle ? { subtitle } : {})} />
      {actions ? <div className="oks-title-actions">{actions}</div> : null}
    </div>
  );
}
