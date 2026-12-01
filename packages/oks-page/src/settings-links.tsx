"use client";
// The list of the settings screens, at the left of each of them: the one menu of Settings, in the design's four groups.
// On a narrow screen it is one row that slides sideways, opened at the current screen.
import { useEffect, useRef } from "react";

interface Screen {
  key: string;
  label: string;
  href: string;
}

const screen = (key: string, label: string, path = `settings/${key}`): Screen => ({
  key,
  label,
  href: `/admin/${path}`,
});

const GROUPS: { title: string; screens: Screen[] }[] = [
  {
    title: "Site",
    screens: [
      screen("general", "General"),
      screen("reading", "Reading"),
      screen("writing", "Writing"),
      screen("languages", "Languages"),
      screen("domains", "Domains"),
    ],
  },
  {
    title: "Content",
    screens: [
      screen("content-types", "Content types"),
      screen("media", "Media"),
      screen("seo", "Search engines", "settings/search-engines"),
      screen("redirects", "Redirects"),
      screen("screens", "Screen sizes"),
    ],
  },
  {
    title: "Safety",
    screens: [
      screen("security", "Security"),
      screen("privacy", "Privacy"),
      screen("backups", "Backups", "tools/backups"),
      screen("updates", "Updates", "tools/updates"),
      screen("health", "Site health", "tools/health"),
    ],
  },
  {
    title: "System",
    screens: [
      screen("email", "Email"),
      screen("maintenance", "Maintenance"),
      screen("branding", "Branding"),
      screen("licences", "Licence keys"),
      screen("advanced", "Advanced"),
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
      <ul ref={row}>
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
