// The words of the Roles screens (users-roles.html, users-new-role.html). Pure code.

/** "No one yet", "1 person", "214 people". */
export function peopleLine(people: number): string {
  return people === 0 ? "No one yet" : people === 1 ? "1 person" : `${people} people`;
}

/** The name of a kind of content, as the Roles screens write it: "Pages", "Posts", or the type's own name. */
export const kindName = (key: string, types: { key: string; label: string }[]): string =>
  key === "page"
    ? "Pages"
    : key === "post"
      ? "Posts"
      : (types.find((t) => t.key === key)?.label ?? key);

/** What a cell of the table says: "✓", "–", "Partly" or "Recipes only", and the same in words for a screen reader. */
export function cellWords(
  cell: { state: "yes" | "part" | "no"; types: string[] },
  types: { key: string; label: string }[],
): { shown: string; read: string } {
  if (cell.state === "no") return { shown: "–", read: "No" };
  if (cell.types.length > 0) {
    const words = `${cell.types.map((key) => kindName(key, types)).join(", ")} only`;
    return { shown: words, read: words };
  }
  return cell.state === "part" ? { shown: "Partly", read: "Partly" } : { shown: "✓", read: "Yes" };
}

export type RightGroup = "content" | "media" | "website";

/** The three groups of rights, in the order the screens show them. */
export const RIGHT_GROUPS: { key: RightGroup; label: string }[] = [
  { key: "content", label: "Pages and posts" },
  { key: "media", label: "Media and comments" },
  { key: "website", label: "Website" },
];

/** Each right of the code (core ROLE_RIGHTS, by id) as the boards word it, with its group and a line on what it means. */
export const RIGHT_WORDS: Record<
  string,
  { label: string; hint: string; group: RightGroup; big?: boolean; order: number }
> = {
  write: {
    label: "Write pages and posts",
    hint: "Make new ones, change their own",
    group: "content",
    order: 1,
  },
  publish_own: {
    label: "Publish their own",
    hint: "Goes live without a check",
    group: "content",
    order: 2,
  },
  edit_any: {
    label: "Edit anyone's pages and posts",
    hint: "Also what other people wrote",
    group: "content",
    order: 3,
  },
  publish_any: {
    label: "Publish anyone's",
    hint: "Put anyone's work live, or take it off",
    group: "content",
    order: 4,
  },
  delete_any: {
    label: "Delete anyone's",
    hint: "Moves other people's work to the bin",
    group: "content",
    order: 5,
  },
  read_private: {
    label: "Read private pages",
    hint: "See pages marked Private",
    group: "content",
    order: 6,
  },
  upload: {
    label: "Upload images and files",
    hint: "Add to Media and change their own files",
    group: "media",
    order: 7,
  },
  comments: {
    label: "Review comments",
    hint: "Approve, reply to and remove comments",
    group: "media",
    order: 8,
  },
  menus: {
    label: "Edit menus",
    hint: "Change the links in Themes › Menus",
    group: "website",
    order: 9,
  },
  manage: {
    label: "Themes, plugins, settings, users",
    hint: "Almost as much as an Administrator",
    group: "website",
    big: true,
    order: 10,
  },
  data: {
    label: "Import, export and API keys",
    hint: "Take all content in or out of the site",
    group: "website",
    order: 11,
  },
};

/** The words of a right; a right a later version adds shows under Website with its own label. */
export const rightWords = (right: { id: string; label: string }) =>
  RIGHT_WORDS[right.id] ?? { label: right.label, hint: "", group: "website" as const, order: 99 };

/** One line on a role of the site's own, from what it may do: "Review comments and Edit menus." */
export function ownRoleLine(labels: string[]): string {
  if (labels.length === 0) return "Signs in on the website only.";
  const [first = "", second = ""] = labels;
  if (labels.length === 1) return `${first} only.`;
  if (labels.length === 2) return `${first} and ${second.toLowerCase()}.`;
  return `${first}, ${second.toLowerCase()} and ${labels.length - 2} more.`;
}

/** Under Start from: "Author's rights, plus 2 you turned on.", or for Nothing "3 rights turned on." */
export function startLine(base: string | null, added: number, removed: number): string {
  if (!base)
    return added === 0
      ? "Turn on what they need below."
      : `${added} ${added === 1 ? "right" : "rights"} turned on.`;
  const parts = [
    ...(added > 0 ? [`plus ${added} you turned on`] : []),
    ...(removed > 0 ? [`less ${removed} you turned off`] : []),
  ];
  return [`${base}'s rights`, ...parts].join(", ") + ".";
}
