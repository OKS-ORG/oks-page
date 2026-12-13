"use client";
// The list of the settings screens, at the left of each of them: the one menu of Settings, in the approved groups.
// On a narrow screen it is a picker that opens the same list. `SettingsFrame` is a whole settings screen around it.
import { Button, TextField } from "oks-ui";
import { useId, useState, type ReactNode } from "react";
import { AdminFrame } from "./admin-frame";
import { useAdminMove } from "./admin-navigation";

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

// The approved groups, exactly as the approved list draws them (Settings boards, 10 December 2026). The Activity log
// joins Safety when it is built.
const GROUPS: { title: string; screens: Screen[] }[] = [
  {
    title: "Website",
    screens: [
      screen("general", "General"),
      screen("reading", "Reading"),
      screen("writing", "Writing"),
      screen("languages", "Languages"),
      screen("domains", "Domains"),
      screen("admin-look", "Admin look"),
    ],
  },
  {
    title: "People",
    screens: [
      screen("users-sign-up", "Users and sign-up", "settings/users"),
      screen("email", "Emails and email texts"),
    ],
  },
  {
    title: "Features",
    screens: [
      screen("features", "Turn features on or off"),
      screen("content-types", "Content types"),
    ],
  },
  {
    title: "Connections",
    screens: [
      screen("connector", "Connected services", "tools/connector"),
      screen("search", "Site search", "tools/search"),
    ],
  },
  {
    title: "Safety",
    screens: [
      screen("privacy", "Privacy"),
      screen("security", "Security"),
      screen("backups", "Backups", "tools/backups"),
      screen("activity", "Activity log"),
    ],
  },
  {
    title: "Advanced",
    screens: [
      screen("updates", "Updates", "tools/updates"),
      screen("health", "Website health", "tools/health"),
      screen("import", "Import and export", "tools/import"),
      screen("advanced", "Advanced"),
    ],
  },
];

/**
 * The less common settings (the boards: Advanced › More settings, and the screens a board opens from another one). They
 * are not in the list: each opens as a page of its own, with a small trail above its title back to where it is listed.
 * "Find a setting" still finds them.
 */
export interface MoreScreen extends Screen {
  /** The line under the title, and in Advanced › More settings. */
  line: string;
  /** The screen it is listed on. */
  parent: string;
}
const more = (
  key: string,
  label: string,
  line: string,
  parent: string,
  path = `settings/${key}`,
): MoreScreen => ({ ...screen(key, label, path), line, parent });

export const MORE: MoreScreen[] = [
  more("media", "Media", "What may be uploaded, and what is kept from photos.", "advanced"),
  more(
    "seo",
    "Search engines",
    "Whether search engines may list your site.",
    "advanced",
    "settings/search-engines",
  ),
  more("redirects", "Redirects", "Old links keep working after an address changes.", "advanced"),
  more("screens", "Screen sizes", "Screen sizes for the layout editor.", "advanced"),
  more("maintenance", "Maintenance", "The page visitors see while the site is closed.", "advanced"),
  more(
    "publish",
    "Publish as plain files",
    "Send your site as plain files to a folder, a zip file, a server, GitHub Pages or Netlify. Only the files that changed are sent.",
    "advanced",
    "tools/publish",
  ),
  more("licences", "Licence keys", "Keys for paid plugins and themes.", "advanced"),
  more("branding", "Branding", "What the admin calls itself, for agencies.", "advanced"),
  more(
    "privacy-requests",
    "Privacy requests",
    "Visitors who asked to see or delete their data, and your answers.",
    "privacy",
    "tools/privacy",
  ),
  more(
    "collect",
    "Client content",
    "Give a client a link where they can send you text and pictures for a page, with no account. Nothing is published by itself.",
    "connector",
    "tools/collect",
  ),
  more(
    "handoff",
    "Handoff",
    "Go through this list before you give the site to its owner. Tick an item when it is really done; the site only tells you what it can see.",
    "connector",
    "tools/handoff",
  ),
];

/** The small icon of each line, in the shapes of the approved design (Settings, 10 December 2026). */
const ICONS: Record<string, string> = {
  "users-sign-up":
    "M5 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 11h6M19 8v6",
  features: "M3 12a5 5 0 0 1 5-5h8a5 5 0 0 1 0 10H8a5 5 0 0 1-5-5M6 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  general:
    "M4 10a2 2 0 1 0 4 0a2 2 0 0 0-4 0M6 4v4M6 12v8M10 16a2 2 0 1 0 4 0a2 2 0 0 0-4 0M12 4v10M12 18v2M16 7a2 2 0 1 0 4 0a2 2 0 0 0-4 0M18 4v1M18 9v11",
  reading:
    "M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0M3 6v13M12 6v13M21 6v13",
  writing: "M4 20h4L18.5 9.5a2.83 2.83 0 0 0-4-4L4 16v4M13.5 6.5l4 4",
  languages: "M4 5h7M9 3v2c0 4.4-2.2 8-5 8M5 9c0 2.1 2.9 3.9 6.6 4M12 20l4-9l4 9M19.1 18h-6.2",
  "admin-look":
    "M12 21a9 9 0 0 1 0-18c4.97 0 9 3.58 9 8a5 5 0 0 1-5 5h-2.5a1.5 1.5 0 0 0-1 2.6a1.3 1.3 0 0 1-.5 2.4M8.5 10.5h.01M12.5 7.5h.01M16.5 10.5h.01",
  domains:
    "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18",
  seo: "M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0M21 21l-6-6",
  redirects: "M15 11l4 4l-4 4M19 15H8a4 4 0 0 1 0-8h1",
  email: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l9 6l9-6",
  "content-types": "M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3M12 12l8-4.5M12 12v9M12 12L4 7.5",
  media:
    "M15 8h.01M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 16l5-5c.93-.9 2.07-.9 3 0l5 5M14 14l1-1c.93-.9 2.07-.9 3 0l3 3",
  screens:
    "M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM7 20h10M9 16v4M15 16v4",
  connector:
    "M7 12l5 5l-1.5 1.5a3.54 3.54 0 1 1-5-5zM17 12l-5-5l1.5-1.5a3.54 3.54 0 1 1 5 5zM3 21l2.5-2.5M18.5 5.5L21 3M10 11l-2 2M13 14l-2 2",
  search: "M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0M21 21l-6-6",
  publish: "M12 4v12M8 8l4-4l4 4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
  privacy:
    "M12 3a12 12 0 0 0 8.5 3A12 12 0 0 1 12 21A12 12 0 0 1 3.5 6A12 12 0 0 0 12 3M11 11a1 1 0 1 0 2 0a1 1 0 1 0-2 0M12 12v2.5",
  "privacy-requests":
    "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 3h6v4H9zM9 12h6M9 16h4",
  security:
    "M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM11 16a1 1 0 1 0 2 0a1 1 0 0 0-2 0M8 11V7a4 4 0 1 1 8 0v4",
  backups: "M4 6a8 3 0 1 0 16 0a8 3 0 1 0-16 0M4 6v6a8 3 0 0 0 16 0V6M4 12v6a8 3 0 0 0 16 0v-6",
  activity: "M12 8v4l2 2M3.05 11a9 9 0 1 1 .5 4M3 20v-5h5",
  health:
    "M3 5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM7 20h10M9 16v4M15 16v4M7 10h2l2 3l2-6l1 3h3",
  updates: "M20 11A8.1 8.1 0 0 0 4.5 9M4 5v4h4M4 13a8.1 8.1 0 0 0 15.5 2M20 19v-4h-4",
  maintenance: "M7 10h3V7L6.5 3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1-3 3l-6-6a6 6 0 0 1-8-8L7 10",
  branding:
    "M12 21a9 9 0 0 1 0-18c4.97 0 9 3.58 9 8a5 5 0 0 1-5 5h-2.5a1.5 1.5 0 0 0-1 2.6a1.3 1.3 0 0 1-.5 2.4M8.5 10.5h.01M12.5 7.5h.01M16.5 10.5h.01",
  licences:
    "M16.6 3.4l4 4a2 2 0 0 1 0 2.8l-2.9 2.9a2 2 0 0 1-2.8 0l-.3-.3l-6.6 6.6a2 2 0 0 1-1.4.6H5a1 1 0 0 1-1-1v-1.6a2 2 0 0 1 .6-1.4l6.9-6.6l-.3-.3a2 2 0 0 1 0-2.8l2.9-2.9a2 2 0 0 1 2.8 0zM15 9h.01",
  collect:
    "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 13h3l3 3h4l3-3h3",
  handoff: "M9 6h11M9 12h11M9 18h11M4 6l1.2 1.2L7 5M4 12l1.2 1.2L7 11M4 18l1.2 1.2L7 17",
  import: "M20 10H4l5.5-6M4 14h16l-5.5 6",
  advanced: "M7 8l-4 4l4 4M17 8l4 4l-4 4M14 4l-4 16",
};

/** Every settings screen, in the order of the list, then the less common ones ("Find a setting" finds them all). */
const ALL: Screen[] = [...GROUPS.flatMap((g) => g.screens), ...MORE];

/** The name of a settings screen ("General"). */
export function settingsLabel(key: string): string {
  return ALL.find((s) => s.key === key)?.label ?? "Settings";
}

/** The screens whose name holds the words typed in "Find a setting". */
function matching(words: string): Screen[] {
  const parts = words.toLowerCase().split(/\s+/).filter(Boolean);
  return ALL.filter((s) => parts.every((w) => s.label.toLowerCase().includes(w)));
}

const icon = (key: string) =>
  ICONS[key] ? (
    <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className="oks-settings-icon">
      <path d={ICONS[key]} />
    </svg>
  ) : null;

/**
 * The list of the settings screens. From 1024 px it is a column beside the screen; on a narrower screen it is a picker
 * ("Settings · General") that opens the same list (the approved phone board). Words typed in "Find a setting" leave only
 * the screens whose name holds them, and open the picker.
 */
export function SettingsLinks({ current, filter = "" }: { current: string; filter?: string }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const found = filter.trim() ? matching(filter) : null;
  const groups = [
    ...GROUPS,
    // Found by their name, the less common screens show too, under "More settings".
    ...(found ? [{ title: "More settings", screens: MORE as Screen[] }] : []),
  ]
    .map((g) => ({
      ...g,
      screens: found ? g.screens.filter((s) => found.includes(s)) : g.screens,
    }))
    .filter((g) => g.screens.length > 0);
  const item = (s: Screen) => (
    <li key={s.key}>
      <a href={s.href} {...(s.key === current ? { "aria-current": "page" as const } : {})}>
        {icon(s.key)}
        {s.label}
      </a>
    </li>
  );
  return (
    <nav
      aria-label="Settings groups"
      className="oks-settings-links"
      data-open={open || found ? "true" : "false"}
    >
      <Button
        variant="bordered"
        className="oks-settings-pick"
        aria-expanded={open}
        aria-controls={listId}
        onPress={() => setOpen(!open)}
        startContent={icon(current)}
        endContent={
          <svg
            viewBox="0 0 24 24"
            focusable="false"
            aria-hidden="true"
            className="oks-settings-caret"
          >
            <path d="M6 9l6 6l6-6" />
          </svg>
        }
      >
        <span className="oks-settings-pick-words">
          <small>Settings</small>
          <b>{settingsLabel(current)}</b>
        </span>
      </Button>
      <ul id={listId}>
        {groups.map((g) => (
          <li key={g.title} className="oks-settings-sub">
            <span id={`settings-${g.title}`}>{g.title}</span>
            <ul aria-labelledby={`settings-${g.title}`}>{g.screens.map(item)}</ul>
          </li>
        ))}
      </ul>
      {found && found.length === 0 ? (
        <p className="oks-settings-none" role="status">
          No setting has that name.
        </p>
      ) : null}
    </nav>
  );
}

const SEARCH_ICON = (
  <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true" className="oks-settings-icon">
    <path d="M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0M21 21l-6-6" />
  </svg>
);

/**
 * A settings screen as the approved Settings boards draw it: the title "Settings" with its line and "Find a setting",
 * the list of the settings screens, and the screen itself. The screen's own name is said to screen readers as its heading.
 */
export function SettingsFrame({
  current,
  trail,
  actions,
  children,
}: {
  current: string;
  /** A trail above the title, for a screen under another one (Email › Email texts). */
  trail?: { label: string; href?: string }[];
  /** For a less common screen (a page of its own): the buttons beside its title, such as Publish now. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [find, setFind] = useState("");
  const move = useAdminMove();
  const own = MORE.find((s) => s.key === current);
  if (own) {
    const parent = ALL.find((s) => s.key === own.parent);
    // A page of its own, as the boards draw it: the trail back to where it is listed, its own title and line.
    return (
      <AdminFrame
        title={own.label}
        subtitle={own.line}
        breadcrumbs={[
          { label: "Settings", href: "/admin/settings/general" },
          ...(parent ? [{ label: parent.label, href: parent.href }] : []),
        ]}
        {...(actions ? { actions } : {})}
      >
        <div className="oks-settings-own">{children}</div>
      </AdminFrame>
    );
  }
  const findBox = (
    <form
      role="search"
      className="oks-settings-find"
      onSubmit={(e) => {
        e.preventDefault();
        const first = matching(find)[0];
        if (find.trim() && first) move(first.href);
      }}
    >
      <TextField
        type="search"
        name="find-setting"
        aria-label="Find a setting"
        placeholder="Find a setting"
        autoComplete="off"
        value={find}
        onChange={setFind}
        startIcon={SEARCH_ICON}
      />
    </form>
  );
  return (
    <AdminFrame
      title="Settings"
      subtitle="How your whole site works. Each change is saved for every page."
      actions={findBox}
      {...(trail ? { breadcrumbs: trail } : {})}
    >
      <SettingsLinks current={current} filter={find} />
      <h2 className="oks-sr-only">{settingsLabel(current)}</h2>
      {children}
    </AdminFrame>
  );
}
