// The admin is one page (founder, 7 December 2026; step 292): no click, save or move in the admin loads the whole page again.
// Code in the browser moves with adminMove() and fetches the screen again with adminReload() (admin-navigation.tsx); writing
// window.location.assign / reload / replace, or setting location.href, is refused here. The only places allowed are the
// fallback inside admin-navigation.tsx itself and two parts of the public site, which is not the admin.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIRS = ["packages/admin/src", "packages/oks-page/src"];
export const ALLOWED = new Set([
  "packages/oks-page/src/admin-navigation.tsx", // the fallback when the admin layout is not in the page
  "packages/oks-page/src/consent-notice.tsx", // public site: a new cookie choice loads the page with the scripts allowed
  "packages/oks-page/src/site-error.tsx", // public site: Try again on the error page
]);
const FULL_LOAD =
  /\b(?:window\.)?location\.(?:assign|reload|replace)\s*\(|\b(?:window\.)?location\.href\s*=(?!=)/g;

/** Each file of browser code with the full page loads it writes. */
export function findFullLoads(root) {
  const found = {};
  for (const dir of DIRS) {
    const full = join(root, dir);
    if (!existsSync(full)) continue;
    for (const name of readdirSync(full, { recursive: true })) {
      const file = `${dir}/${String(name).replaceAll("\\", "/")}`;
      if (!/\.(ts|tsx)$/.test(file) || /\.test\./.test(file) || ALLOWED.has(file)) continue;
      const text = readFileSync(join(root, file), "utf8");
      const n = text.match(FULL_LOAD)?.length ?? 0;
      if (n > 0) found[file] = n;
    }
  }
  return found;
}

export async function checkFullLoads(root) {
  return Object.entries(findFullLoads(root)).map(
    ([file, n]) =>
      `${file}: ${n} full page load${n === 1 ? "" : "s"}; the admin is one page: use adminMove() or adminReload() from admin-navigation.tsx`,
  );
}
