"use client";
// One filter of a list ("Category", "Author", "Date"): a button that opens its choices; a choice made is written on it.
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from "oks-ui";
import { useEffect, useState, type ReactNode } from "react";

const DOWN = "M6 9l6 6 6-6";

export interface FilterChoice {
  value: string;
  label: string;
}

export function ListFilter({
  label,
  all,
  choices,
  value,
  onChange,
  icon,
  sayAll = false,
  end = false,
}: {
  label: string;
  /** Drawn before the words (the board's small line icon). */
  icon?: ReactNode;
  /** Write the choice on the button even when it is the first one ("Sort: Last edited"). */
  sayAll?: boolean;
  /** The button sits at the end of the bar: the menu opens under it and grows towards the list. */
  end?: boolean;
  /** The words of the choice that filters nothing ("All categories"). */
  all: string;
  choices: FilterChoice[];
  /** The chosen value, or "". */
  value: string;
  onChange: (value: string) => void;
}) {
  // The menu is drawn inside the admin, so the look's colours and font reach it.
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => setHost(document.querySelector(".oks-admin")), []);
  const chosen = choices.find((c) => c.value === value);
  return (
    // The filters sit at the start of the list's bar, so the menu opens under the button and grows away from the side list.
    <Dropdown
      placement={end ? "bottom-end" : "bottom-start"}
      {...(host ? { portalContainer: host } : {})}
    >
      <DropdownTrigger>
        <Button
          variant="bordered"
          className="oks-list-chooser"
          startContent={icon}
          endContent={
            <svg viewBox="0 0 24 24" className="oks-list-down" focusable="false" aria-hidden="true">
              <path d={DOWN} />
            </svg>
          }
        >
          {chosen ? `${label}: ${chosen.label}` : sayAll ? `${label}: ${all}` : label}
        </Button>
      </DropdownTrigger>
      <DropdownMenu
        aria-label={label}
        selectionMode="single"
        selectedKeys={[chosen?.value ?? "all"]}
      >
        {[{ value: "", label: all }, ...choices].map((c) => (
          <DropdownItem key={c.value || "all"} onAction={() => onChange(c.value)}>
            {c.label}
          </DropdownItem>
        ))}
      </DropdownMenu>
    </Dropdown>
  );
}
