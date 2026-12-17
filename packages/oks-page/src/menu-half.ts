// A theme's header may split the main menu around the site's name (step 339): the menu block asks for `split`, and the one
// menu is drawn as two lists inside the same navigation, so a screen reader still hears one menu with every link. The
// first list takes one more link when the count is odd.

export function splitMenu<T>(items: T[]): [T[], T[]] {
  const cut = Math.ceil(items.length / 2);
  return [items.slice(0, cut), items.slice(cut)];
}
