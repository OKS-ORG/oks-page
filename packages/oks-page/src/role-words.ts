// The words of the Roles screens. Pure code.

/** "3 people", "1 person", "nobody"; a role of the site's own says it is yours. */
export function peopleLine(people: number, system: boolean): string {
  if (!system) return `yours · ${people}`;
  return people === 0 ? "nobody" : people === 1 ? "1 person" : `${people} people`;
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
