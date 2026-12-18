// The address of a person's photo (Your account > Profile), for the menu and the lock card.
import { loadSiteIcon, logoOf } from "@oks-page/core";
import { getRunner } from "./db";
import { mediaContext } from "./uploads";

/**
 * The photos of everyone on the site's team, for the faces drawn on lists and cards (step 348): "id:<user id>" for each person
 * with a photo, and "name:<name>" too when no one else on the team has that name (some lists only know the name).
 */
export async function teamPhotos(siteId: string): Promise<Record<string, string>> {
  const runner = getRunner();
  const rows = await runner.all(
    `select u."id", u."name", u."image" from "site_members" m join "users" u on u."id" = m."user_id" where m."site_id" = ?`,
    [siteId],
  );
  const names = new Map<string, number>();
  for (const r of rows) {
    const n = String(r["name"] ?? "").trim();
    if (n) names.set(n, (names.get(n) ?? 0) + 1);
  }
  const out: Record<string, string> = {};
  for (const r of rows) {
    const image = r["image"];
    if (typeof image !== "string" || image === "") continue;
    const file = await logoOf(runner, siteId, image);
    if (!file) continue;
    const url = mediaContext().storage.publicUrl(file.key);
    out[`id:${String(r["id"])}`] = url;
    const n = String(r["name"] ?? "").trim();
    if (n && names.get(n) === 1) out[`name:${n}`] = url;
  }
  return out;
}

/** The site icon (Settings › General) for the header's site square, as `{ icon }`, or nothing without one. */
export async function siteIconUrl(siteId: string): Promise<{ icon?: string }> {
  const icon = await loadSiteIcon(getRunner(), siteId).catch(() => null);
  return icon ? { icon: mediaContext().storage.publicUrl(icon.key) } : {};
}

/** The address of the person's photo (Your account > Profile), or null without one. */
export async function photoOf(siteId: string, userId: string): Promise<string | null> {
  const runner = getRunner();
  const rows = await runner.all(`select "image" from "users" where "id" = ?`, [userId]);
  const id = rows[0]?.["image"];
  if (typeof id !== "string" || id === "") return null;
  const file = await logoOf(runner, siteId, id);
  return file ? mediaContext().storage.publicUrl(file.key) : null;
}
