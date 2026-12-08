// The head of a screen: its title (the page's one h1), the line under it, and its buttons at the end of the title's line.
// A screen whose line or buttons change in the browser draws this itself, and tells the shell with `ownHead`.
//
// On a phone (board 7) the head is the screen's top bar: the title, a search button and the screen's own "New" button
// (`phoneAction`). The line under the title is left out there, as on the board; the other buttons follow under the bar,
// unless the screen gives a phone button, which then stands for them.
import { Button, PageTitle } from "oks-ui";
import type { ReactNode } from "react";
import { useFrame } from "./frame-context.js";

export interface ScreenHeadProps {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** The one button of the phone's top bar, usually "New". */
  phoneAction?: ReactNode;
}

const searchIcon = (
  <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className="oks-phone-search-icon">
    <path d="M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12M16 16l4 4" />
  </svg>
);

export function ScreenHead({ title, subtitle, actions, phoneAction }: ScreenHeadProps) {
  const frame = useFrame();
  const phone = Boolean(frame?.phone);
  if (!phone)
    return (
      <div className="oks-title-row">
        <PageTitle as="h1" title={title} {...(subtitle ? { subtitle } : {})} />
        {actions ? <div className="oks-title-actions">{actions}</div> : null}
      </div>
    );
  // The bar stays one line while the screen scrolls; the screen's other buttons come under it.
  return (
    <>
      <div className="oks-title-row" data-phone="">
        <PageTitle as="h1" title={title} {...(subtitle ? { subtitle } : {})} />
        <div className="oks-phone-tools">
          <Button
            isIconOnly
            variant="ghost"
            aria-label="Search pages, settings, actions"
            aria-keyshortcuts="Control+K"
            {...(frame ? { onPress: frame.openSearch } : {})}
          >
            {searchIcon}
          </Button>
          {phoneAction}
        </div>
      </div>
      {actions && !phoneAction ? (
        <div className="oks-title-actions" data-phone="">
          {actions}
        </div>
      ) : null}
    </>
  );
}
