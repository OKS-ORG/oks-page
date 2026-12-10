"use client";
// The list of the settings screens, at the left of each of them: the one menu of Settings, in the approved groups.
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

// The approved groups (Settings, 10 December 2026). Screens of the approved list that are not built yet (Admin look, Users
// and sign-up, Turn features on or off, Activity log) join when they are; the screens the old Tools menu
// held are here so that each stays one click away.
const GROUPS: { title: string; screens: Screen[] }[] = [
  {
    title: "Website",
    screens: [
      screen("general", "General"),
      screen("reading", "Reading"),
      screen("writing", "Writing"),
      screen("languages", "Languages"),
      screen("domains", "Domains"),
      screen("seo", "Search engines", "settings/search-engines"),
      screen("redirects", "Redirects"),
    ],
  },
  {
    title: "People",
    screens: [screen("email", "Emails and email texts")],
  },
  {
    title: "Features",
    screens: [
      screen("content-types", "Content types"),
      screen("media", "Media"),
      screen("screens", "Screen sizes"),
    ],
  },
  {
    title: "Connections",
    screens: [
      screen("connector", "Connected services", "tools/connector"),
      screen("search", "Site search", "tools/search"),
      screen("publish", "Publish", "tools/publish"),
    ],
  },
  {
    title: "Safety",
    screens: [
      screen("privacy", "Privacy"),
      screen("privacy-requests", "Privacy requests", "tools/privacy"),
      screen("security", "Security"),
      screen("backups", "Backups", "tools/backups"),
    ],
  },
  {
    title: "Advanced",
    screens: [
      screen("health", "Website health", "tools/health"),
      screen("updates", "Updates", "tools/updates"),
      screen("maintenance", "Maintenance"),
      screen("branding", "Branding"),
      screen("licences", "Licence keys"),
      screen("collect", "Client content", "tools/collect"),
      screen("handoff", "Handoff", "tools/handoff"),
      screen("import", "Import and export", "tools/import"),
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
