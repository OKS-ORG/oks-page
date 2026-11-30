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
