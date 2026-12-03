"use client";
// One filter of a list ("Category", "Author", "Date"): a button that opens its choices; a choice made is written on it.
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from "oks-ui";
import { useEffect, useState } from "react";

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
}: {
  label: string;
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
    <Dropdown placement="bottom-start" {...(host ? { portalContainer: host } : {})}>
      <DropdownTrigger>
        <Button variant="bordered" className="oks-list-chooser">
          {chosen ? `${label}: ${chosen.label}` : label}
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
