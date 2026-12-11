"use client";
// A button that opens a short menu (the Media screen's "All folders" and "Newest first"): its words say the choice.
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from "oks-ui";
import { useEffect, useState } from "react";
import { MediaIcon, type MediaIconName } from "./media-icons";

export interface MenuChoice {
  key: string;
  label: string;
  /** A choice that does something (rename, delete) rather than one that is chosen. */
  action?: boolean;
  danger?: boolean;
}

export function MediaMenu({
  label,
  words,
  icon,
  choices,
  chosen,
  onChoose,
  end = false,
}: {
  /** The name read aloud ("Folder", "Order"). */
  label: string;
  /** What the button says: the choice. */
  words: string;
  icon: MediaIconName;
  choices: MenuChoice[];
  chosen: string;
  onChoose: (key: string) => void;
  end?: boolean;
}) {
  // The menu is drawn inside the admin, so the look's colours and font reach it.
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => setHost(document.querySelector(".oks-admin")), []);
  return (
    <Dropdown
      placement={end ? "bottom-end" : "bottom-start"}
      {...(host ? { portalContainer: host } : {})}
    >
      <DropdownTrigger>
        <Button
          variant="bordered"
          className="oks-m-menu"
          aria-label={`${label}: ${words}`}
          startContent={<MediaIcon name={icon} />}
          endContent={<MediaIcon name="down" className="oks-m-down" />}
        >
          {words}
        </Button>
      </DropdownTrigger>
      <DropdownMenu aria-label={label} selectionMode="single" selectedKeys={[chosen]}>
        {choices.map((c) => (
          <DropdownItem
            key={c.key}
            {...(c.danger ? { color: "danger" as const } : {})}
            onAction={() => onChoose(c.key)}
          >
            {c.label}
          </DropdownItem>
        ))}
      </DropdownMenu>
    </Dropdown>
  );
}
