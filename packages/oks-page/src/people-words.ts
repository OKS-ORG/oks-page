// The words of the Users screens: what a role may do, and when someone last signed in. Pure code. A time zone of
// undefined means the reader's own.
import { ago } from "./dashboard-words";

/** One line on what a role may do; a role of the site's own has none yet. */
const ROLE_LINES: Record<string, string> = {
  administrator: "Can do everything, including themes, plugins, settings and users.",
  editor: "Can write, publish and delete anyone's pages and posts, review comments and edit menus.",
  author: "Can write, publish and delete their own posts and pages, and upload files.",
  contributor: "Can write their own posts and pages; someone else publishes them.",
  subscriber: "Can only read what is for members. Has nothing to do in the admin.",
  client:
    "Can write and edit all content and the library, but cannot publish new pages or change the design.",
};

export const roleLine = (key: string): string => ROLE_LINES[key] ?? "";

/** "Active now" for the person looking, "Not yet", else "2 hours ago", "Yesterday", "3 Oct". */
export function lastSignedIn(
  at: number | null,
  now: number,
  timeZone: string | undefined,
  you: boolean,
): string {
  if (you) return "Active now";
  if (at === null) return "Not yet";
  const words = ago(at, now, timeZone);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** One short line per role for the role cards (users-add.html, user-person.html); a role of the site's own has its own. */
const ROLE_SHORT: Record<string, string> = {
  administrator: "Everything, including settings, plugins and people.",
  editor: "All pages, posts, media and comments. No settings or people.",
  author: "Writes and publishes their own posts. Uploads media.",
  contributor: "Writes their own posts. Someone else publishes them.",
  client: "Edits all content and media. Cannot change the design.",
  subscriber: "Signs in on the website only. Never opens this admin.",
};

export const roleShort = (key: string): string =>
  ROLE_SHORT[key] ?? "A role of your own. See what it can do in Roles.";

/** The colour of a role's label in the lists (the board: Owner orange, Editor green, Author blue, Member grey). */
export function roleColour(
  key: string,
): "warning" | "success" | "primary" | "secondary" | "info" | "default" {
  if (key === "administrator") return "warning";
  if (key === "editor") return "success";
  if (key === "author") return "primary";
  if (key === "contributor" || key === "client") return "info";
  if (key === "subscriber") return "default";
  return "secondary";
}

/** Each person keeps one soft colour, from their name (the board: Omkar orange, Priya green). */
const PERSON_COLOURS = ["warning", "success", "info", "secondary", "primary"] as const;
export const personColour = (name: string) =>
  PERSON_COLOURS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % PERSON_COLOURS.length]!;
