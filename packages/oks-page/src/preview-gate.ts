// Who may open the preview of an entry: someone with a valid, unexpired link made for that entry, a signed-in member who
// may edit it, or, for a private entry, one who may read it. Anyone else, and any error, means "no" (the answer is then a
// plain 404, so nobody learns that a draft exists).
import { capabilitiesOf } from "@oks-page/auth";
import {
  checkPreviewToken,
  loadForEdit,
  loadPreviewEntry,
  maySeePrivateEntry,
  mustSetUpTwoFactor,
  privateEntryAt,
} from "@oks-page/core";
import { getAuth } from "./auth";
import { getRunner, getSiteId } from "./db";

export async function mayPreview(
  headers: Headers,
  id: string,
  token: string | null,
): Promise<boolean> {
  try {
    // A valid link only works while the entry exists (not in the trash). Checked here, before the page, so a link for an
    // entry that is gone gets a real 404 and not a "not found" page with status 200.
    if (token && checkPreviewToken(process.env["OKS_SECRET"] ?? "", id, token, Date.now()))
      return (await loadPreviewEntry(getRunner(), await getSiteId(), id)) !== null;
    const signedIn = await memberOf(headers);
    if (!signedIn) return false;
    const { siteId, actor } = signedIn;
    return (
      (await loadForEdit(getRunner(), actor, siteId, id)).ok ||
      (await maySeePrivateEntry(getRunner(), actor, siteId, id))
    );
  } catch {
    return false;
  }
}

/** The signed-in member asking, as an actor, or null (signed out, or an administrator who must still set up two-factor). */
async function memberOf(headers: Headers) {
  const origin = `${headers.get("x-forwarded-proto") ?? "http"}://${headers.get("host") ?? "localhost"}`;
  const session = await getAuth(origin).auth.api.getSession!({ headers });
  if (!session?.user) return null;
  const siteId = await getSiteId();
  const userId = (session.user as { id: string }).id;
  // An administrator who still has to set up two-factor is treated as signed out everywhere (AU-37).
  if (await mustSetUpTwoFactor(getRunner(), siteId, userId)) return null;
  const caps = await capabilitiesOf(getRunner(), siteId, userId);
  const actor = {
    userId,
    can: (capability: string, typeKey?: string) => caps.can(capability, typeKey),
  };
  return { siteId, actor };
}

/** Whether a signed-in member may edit this entry: the page builder's canvas is only for them. Any error means "no". */
export async function mayEditEntry(headers: Headers, id: string): Promise<boolean> {
  try {
    const signedIn = await memberOf(headers);
    return (
      signedIn !== null && (await loadForEdit(getRunner(), signedIn.actor, signedIn.siteId, id)).ok
    );
  } catch {
    return false;
  }
}

/** The private entry at this address that this visitor may read, or null. */
export async function privateEntryFor(headers: Headers, slug: string): Promise<string | null> {
  try {
    const id = await privateEntryAt(getRunner(), await getSiteId(), slug);
    return id && (await mayPreview(headers, id, null)) ? id : null;
  } catch {
    return null;
  }
}
