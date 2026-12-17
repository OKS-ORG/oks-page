// Audit Q6: the admin's screens ask the server through one helper (packages/oks-page/src/admin-request.ts), which sends
// JSON, takes the server's words when something is refused and says plainly when the site cannot be reached. Older
// screens still write their own `fetch(`; their number may only go down. When it does, lower MOST to the new number.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The `fetch(` calls still written by hand in the admin's browser code. */
export const MOST = 1;
const DIRS = ["packages/admin/src", "packages/oks-page/src"];
const HELPER = "packages/oks-page/src/admin-request.ts";
/** Browser code of the public website, not of the admin: it sends a visitor's form (step 343), not admin JSON. */
const WEBSITE = new Set(["packages/oks-page/src/site-links.tsx"]);

/** The browser code of the admin: files that say "use client", without tests. */
export function countRequests(root) {
  const found = {};
  for (const dir of DIRS) {
    const full = join(root, dir);
    if (!existsSync(full)) continue;
    for (const name of readdirSync(full, { recursive: true })) {
      const file = `${dir}/${String(name).replaceAll("\\", "/")}`;
      if (
        !/\.(ts|tsx)$/.test(file) ||
        /\.test\./.test(file) ||
        file === HELPER ||
        WEBSITE.has(file)
      )
        continue;
      const text = readFileSync(join(root, file), "utf8");
      if (!/^\s*["']use client["'];?\s*$/m.test(text)) continue;
      const n = text.match(/(?<![\w.])fetch\(/g)?.length ?? 0;
      if (n > 0) found[file] = n;
    }
  }
  return found;
}

export function compareRequests(found, most = MOST) {
  const total = Object.values(found).reduce((a, n) => a + n, 0);
  if (total > most) {
    const top = Object.entries(found)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([f, n]) => `${f} ${n}`)
      .join(", ");
    return [
      `${total} requests written by hand in admin screens, at most ${most} allowed: use request() from admin-request.ts (most in: ${top})`,
    ];
  }
  if (total < most)
    return [
      `fewer requests written by hand than before (${total}, was ${most}). Keep it so: set MOST to ${total} in scripts/checks/admin-requests.mjs`,
    ];
  return [];
}

export async function checkAdminRequests(root) {
  return compareRequests(countRequests(root));
}
