// What the top and the side card of "Your account" show about the signed-in person, read on the server.
import { loadProfile } from "@oks-page/core";
import type { AccountPerson } from "./account-layout";
import { getRunner } from "./db";
import { photoOf } from "./person-photo";

export async function accountPerson(siteId: string, userId: string): Promise<AccountPerson | null> {
  const profile = await loadProfile(getRunner(), siteId, userId);
  if (!profile) return null;
  return {
    name: profile.name,
    email: profile.email,
    photo: await photoOf(siteId, userId).catch(() => null),
    roleLabel: profile.roleLabel,
    joinedAt: profile.joinedAt,
    lastSignedInAt: profile.lastSignedInAt,
    entries: profile.entries,
  };
}
