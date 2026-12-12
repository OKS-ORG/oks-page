// /api/admin/users/[id]: one person of the site, for people who manage users. The last administrator can be neither demoted,
// blocked nor removed, and nobody acts on themself here (Your account is for that).
//   PATCH {"role": "editor"}            another role
//   PATCH {"blocked": true|false}       block (signs them out everywhere, refuses new sign-ins) or unblock
//   PATCH {"signOut": true}             sign out on every device
//   PATCH {"resetPassword": true}       email them a link to choose a new password (only while email works)
//   PATCH {"profile": {name?, email?, photo?, bio?}}   change their profile; a new address is told to the old one
//   DELETE {"giveTo": "<user id>"}      take them out of the site; their pages and posts go to giveTo (or stay theirs)
import {
  blockMember,
  changeMemberRole,
  emailWorks,
  loadGeneralSettings,
  mayResetPassword,
  removeMember,
  saveMemberProfile,
  sendAccountChangeEmail,
  signOutEverywhere,
} from "@oks-page/core";
import { NextResponse } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { USER_STATUS } from "./api-users";
import { getAuth } from "./auth";
import { getRunner } from "./db";
import { kickEmailJobs, siteSecrets } from "./mail";
import { siteAddressNow } from "./site-address";

type Context = { params: Promise<{ id: string }> };

async function who(request: Request) {
  if (!isSameOrigin(request))
    return {
      error: reply({ code: "forbidden", message: "This request came from another address." }, 403),
    };
  const member = await signedInMember();
  if (!member) return { error: reply({ code: "forbidden", message: "Sign in first." }, 401) };
  return { member };
}

async function body(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const input = (await request.json()) as unknown;
    return input !== null && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function PATCH(request: Request, context: Context) {
  const caller = await who(request);
  if (!caller.member) return caller.error;
  const { id } = await context.params;
  const input = await body(request);
  if (!input) return reply({ code: "invalid", message: "The request was not understood." }, 400);
  const runner = getRunner();
  const actor = await actorOf(caller.member);
  const siteId = caller.member.siteId;

  if ("blocked" in input) {
    const done = await blockMember(runner, actor, siteId, id, input["blocked"] === true);
    if (!done.ok) return reply(done, USER_STATUS[done.code]);
    return NextResponse.json({ ok: true, blocked: done.blocked });
  }
  if (input["signOut"] === true) {
    const done = await signOutEverywhere(runner, actor, siteId, id);
    if (!done.ok) return reply(done, USER_STATUS[done.code]);
    return NextResponse.json({ ok: true, signedOut: done.signedOut });
  }
  if (input["resetPassword"] === true) {
    if (!(await emailWorks(runner, siteId)))
      return reply(
        {
          code: "conflict",
          message: "Email is not set up on this site yet, so no link can be sent.",
        },
        409,
      );
    const done = await mayResetPassword(runner, actor, siteId, id);
    if (!done.ok) return reply(done, USER_STATUS[done.code]);
    const origin = siteAddressNow() ?? new URL(request.url).origin;
    const api = getAuth(origin).auth.api as unknown as {
      requestPasswordReset: (input: {
        body: { email: string; redirectTo: string };
      }) => Promise<unknown>;
    };
    await api.requestPasswordReset({
      body: { email: done.email, redirectTo: "/admin/reset-password" },
    });
    return NextResponse.json({ ok: true, sentTo: done.email });
  }
  if ("profile" in input) {
    const done = await saveMemberProfile(runner, actor, siteId, id, input["profile"]);
    if (!done.ok) return reply(done, USER_STATUS[done.code]);
    // The old address hears of the change, so a person whose address was changed behind their back can act.
    const site = siteAddressNow();
    if (done.previousEmail && site && (await emailWorks(runner, siteId))) {
      const sent = await sendAccountChangeEmail(runner, siteId, siteSecrets(), {
        to: done.previousEmail,
        name: done.profile.name,
        siteName: (await loadGeneralSettings(runner, siteId)).siteName,
        change: "email",
        accountLink: `${new URL(site).origin}/admin/account`,
        previous: done.previousEmail,
        address: done.profile.email,
      });
      if (sent.sent) kickEmailJobs();
    }
    return NextResponse.json({ ok: true, profile: done.profile });
  }
  const result = await changeMemberRole(runner, actor, siteId, id, String(input["role"] ?? ""));
  if (!result.ok) return reply(result, USER_STATUS[result.code]);
  return NextResponse.json({ ok: true, role: result.roleKey });
}

export async function DELETE(request: Request, context: Context) {
  const caller = await who(request);
  if (!caller.member) return caller.error;
  const { id } = await context.params;
  // A body is optional: without one, the pages and posts stay theirs.
  const input = request.headers.get("content-type")?.includes("json") ? await body(request) : {};
  const giveTo = typeof input?.["giveTo"] === "string" ? input["giveTo"] : "";
  const result = await removeMember(
    getRunner(),
    await actorOf(caller.member),
    caller.member.siteId,
    id,
    giveTo,
  );
  if (!result.ok) return reply(result, USER_STATUS[result.code]);
  return NextResponse.json({ ok: true, given: result.given });
}
