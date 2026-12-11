// The address of a person's photo (Your account > Profile), for the menu and the lock card.
import { logoOf } from "@oks-page/core";
import { getRunner } from "./db";
import { mediaContext } from "./uploads";

/** The address of the person's photo (Your account > Profile), or null without one. */
export async function photoOf(siteId: string, userId: string): Promise<string | null> {
  const runner = getRunner();
  const rows = await runner.all(`select "image" from "users" where "id" = ?`, [userId]);
  const id = rows[0]?.["image"];
  if (typeof id !== "string" || id === "") return null;
  const file = await logoOf(runner, siteId, id);
  return file ? mediaContext().storage.publicUrl(file.key) : null;
}
