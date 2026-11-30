"use client";
// The menu at the end of a list's row: edit it, see it, copy it, or move it to the trash.
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from "oks-ui";
import { useEffect, useState } from "react";

const dots = (upright: boolean) => (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="currentColor"
    focusable="false"
    aria-hidden="true"
  >
    {[5, 12, 19].map((at) => (
      <circle key={at} cx={upright ? 12 : at} cy={upright ? at : 12} r="1.75" />
    ))}
  </svg>
);

export function RowMenu({
  title,
  upright,
  editHref,
  view,
  onDuplicate,
  onTrash,
}: {
  /** What the row is: the button's name says it. */
  title: string;
  upright: boolean;
  editHref: string;
  view: { label: string; href: string };
  /** Left out for someone who may not add one. */
  onDuplicate?: () => void;
  onTrash: () => void;
}) {
  // The menu is drawn inside the admin, so the look's colours and font reach it.
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => setHost(document.querySelector(".oks-admin")), []);
  return (
    <Dropdown placement="bottom-end" {...(host ? { portalContainer: host } : {})}>
      <DropdownTrigger>
        <Button variant="ghost" isIconOnly aria-label={`Actions for ${title}`}>
          {dots(upright)}
        </Button>
      </DropdownTrigger>
      <DropdownMenu aria-label={`Actions for ${title}`}>
        <DropdownItem key="edit" href={editHref}>
          Edit
        </DropdownItem>
        <DropdownItem key="view" href={view.href}>
          {view.label}
        </DropdownItem>
        {onDuplicate ? (
          <DropdownItem key="duplicate" onAction={onDuplicate}>
            Duplicate
          </DropdownItem>
        ) : null}
        <DropdownItem key="trash" onAction={onTrash}>
          Move to trash
        </DropdownItem>
      </DropdownMenu>
    </Dropdown>
  );
}
