"use client";
// The list of the settings screens, at the left of each of them (the settings boards). The boards' eight come first; the
// founder chose (30 November 2026) that all the others follow, in groups. On a narrow screen it is one row that slides
// sideways, opened at the current screen.
import { useEffect, useRef } from "react";

interface Screen {
  key: string;
  label: string;
  href: string;
}

const screen = (key: string, label: string, path = key): Screen => ({
  key,
  label,
  href: `/admin/settings/${path}`,
});

const FIRST: Screen[] = [
  screen("general", "General"),
  screen("reading", "Reading"),
  screen("writing", "Writing"),
  screen("privacy", "Privacy"),
  screen("security", "Security"),
  screen("languages", "Languages"),
  screen("domains", "Domains"),
  screen("advanced", "Advanced"),
];

const GROUPS: { title: string; screens: Screen[] }[] = [
  {
    title: "Content",
    screens: [
      screen("media", "Media"),
      screen("content-types", "Content types"),
      screen("redirects", "Redirects"),
      screen("seo", "Search engines", "search-engines"),
    ],
  },
  {
    title: "Design",
    screens: [
      screen("look", "Look"),
      screen("themes", "Themes"),
      screen("site-editor", "Site editor"),
      screen("screens", "Screen sizes"),
    ],
  },
  {
    title: "System",
    screens: [
      screen("email", "Email"),
      screen("maintenance", "Maintenance"),
      screen("branding", "Branding"),
      screen("licences", "Licence keys"),
    ],
  },
];

export function SettingsLinks({ current }: { current: string }) {
  const row = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const list = row.current;
    const here = list?.querySelector<HTMLElement>('[aria-current="page"]');
    // Only the row itself is scrolled, never the page.
    if (!list || !here || list.scrollWidth <= list.clientWidth) return;
    list.scrollLeft +=
      here.getBoundingClientRect().left - list.getBoundingClientRect().left - list.clientWidth / 3;
  }, [current]);
  const item = (s: Screen) => (
    <li key={s.key}>
      <a href={s.href} {...(s.key === current ? { "aria-current": "page" as const } : {})}>
        {s.label}
      </a>
    </li>
  );
  return (
    <nav aria-label="Settings groups" className="oks-settings-links">
      <p aria-hidden="true">Settings</p>
      <ul ref={row}>
        {FIRST.map(item)}
        {GROUPS.map((g) => (
          <li key={g.title} className="oks-settings-sub">
            <span id={`settings-${g.title}`}>{g.title}</span>
            <ul aria-labelledby={`settings-${g.title}`}>{g.screens.map(item)}</ul>
          </li>
        ))}
      </ul>
    </nav>
  );
}
