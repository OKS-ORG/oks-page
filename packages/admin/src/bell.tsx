// The header's bell (dashboard-simple; the founder's choice, 11 December 2026): it lists the things that need the person,
// each opening its screen. The red dot shows only while the list has something in it.
"use client";

import { useSyncExternalStore } from "react";
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from "oks-ui";
import type { BellItem, HeaderBell } from "./frame-context.js";

const svg = (d: string, className: string) => (
  <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className={className}>
    <path d={d} />
  </svg>
);

const ICON: Record<BellItem["icon"], string> = {
  mail: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l9 6l9-6",
  shield: "M12 3a12 12 0 0 0 8.5 3A12 12 0 0 1 12 21A12 12 0 0 1 3.5 6A12 12 0 0 0 12 3",
  refresh: "M20 11A8.1 8.1 0 0 0 4.5 9M4 5v4h4M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4",
  comments:
    "M8 9h8M8 13h6M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5l-5 3v-3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z",
  clock: "M12 7v5l3 3M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18",
  warn: "M12 9v4M12 17h.01M10.3 3.9L2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0",
};

/** The admin's root stays for the life of the page: nothing to watch. */
const noWatch = () => () => undefined;

export function BellButton({ bell }: { bell: HeaderBell }) {
  // The list is drawn inside the admin, so the look's colours and font reach it.
  const host = useSyncExternalStore(
    noWatch,
    () => document.querySelector(".oks-admin"),
    () => null,
  );
  const count = bell.items?.length ?? 0;
  const label = count > 0 ? `Things that need you, ${count}` : "Things that need you";
  return (
    <Dropdown
      placement="bottom-end"
      onOpenChange={(open) => {
        if (open) bell.onOpen?.();
      }}
      {...(host ? { portalContainer: host } : {})}
    >
      <DropdownTrigger>
        <Button
          isIconOnly
          variant="bordered"
          radius="full"
          className="oks-header-round oks-header-bell"
          aria-label={label}
        >
          {svg(
            "M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6M9 17v1a3 3 0 0 0 6 0v-1",
            "oks-header-icon",
          )}
          {count > 0 ? <span className="oks-header-dot" aria-hidden="true" /> : null}
        </Button>
      </DropdownTrigger>
      <DropdownMenu
        aria-label="Things that need you"
        classNames={{ base: "oks-bell-menu" }}
        topContent={<p className="oks-bell-head">Needs your attention</p>}
        emptyContent={
          <p className="oks-bell-empty">
            {bell.items === null ? "Looking…" : "Nothing needs you right now."}
          </p>
        }
      >
        {(bell.items ?? []).map((item) => (
          <DropdownItem
            key={item.key}
            href={item.href}
            textValue={item.title}
            title={item.title}
            description={item.text}
            startContent={
              <span className="oks-bell-icon" data-tone={item.tone}>
                {svg(ICON[item.icon], "oks-bell-svg")}
              </span>
            }
          />
        ))}
      </DropdownMenu>
    </Dropdown>
  );
}
