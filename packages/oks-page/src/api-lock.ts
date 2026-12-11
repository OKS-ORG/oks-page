// Lock now (the approved person menu, admin-lock-menu.html; step 303). The session stays signed in, but while it is
// locked no screen and no API answers it (admin-session.ts, and the sign-in hook of @oks-page/auth).
//   POST /api/admin/lock                  locks the admin for this session.
//   POST /api/admin/unlock { password }   unlocks it. Wrong passwords are counted: the fifth signs the session out.
import { NextResponse } from "next/server";
import { signedInMember } from "./admin-session";
import { isSameOrigin, reply } from "./api-entries";
import { getAuth, requestOrigin } from "./auth";
import { getRunner } from "./db";

/** Wrong passwords a locked session may give before it is signed out. */
export const UNLOCK_TRIES = 5;

const member = () => signedInMember({ allowLocked: true, allowSetup: true });

export async function lock(request: Request): Promise<Response> {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const me = await member();
  if (!me) return reply({ code: "forbidden", message: "Sign in first." }, 401);
  await getRunner().all(
    `update "auth_sessions" set "locked_at" = ?, "unlock_failures" = 0 where "id" = ? and "locked_at" is null`,
    [new Date(), me.sessionId],
  );
  return NextResponse.json({ ok: true });
}

export async function unlock(request: Request): Promise<Response> {
  if (!isSameOrigin(request))
    return reply({ code: "forbidden", message: "This request came from another address." }, 403);
  const me = await member();
  if (!me) return reply({ code: "signed-out", message: "You are signed out. Sign in again." }, 401);
  if (!me.locked) return NextResponse.json({ ok: true });
  let password: unknown;
  try {
    password = ((await request.json()) as { password?: unknown }).password;
  } catch {
    return reply({ code: "invalid", message: "The request was not understood." }, 400);
  }
  if (typeof password !== "string" || password === "")
    return reply({ code: "invalid", message: "Write your password." }, 400);
  const runner = getRunner();
  const right = await getAuth(requestOrigin(request)).auth.api.verifyPassword!({
    body: { password },
    headers: request.headers,
  })
    .then(() => true)
    .catch(() => false);
  if (right) {
    await runner.all(
      `update "auth_sessions" set "locked_at" = null, "unlock_failures" = 0 where "id" = ?`,
      [me.sessionId],
    );
    return NextResponse.json({ ok: true });
  }
  await runner.all(
    `update "auth_sessions" set "unlock_failures" = "unlock_failures" + 1 where "id" = ?`,
    [me.sessionId],
  );
  const failures = Number(
    (
      await runner.all(`select "unlock_failures" from "auth_sessions" where "id" = ?`, [
        me.sessionId,
      ])
    )[0]?.["unlock_failures"] ?? UNLOCK_TRIES,
  );
  if (failures >= UNLOCK_TRIES) {
    await runner.all(`delete from "auth_sessions" where "id" = ?`, [me.sessionId]);
    return reply(
      {
        code: "signed-out",
        message: "That was the last try, so you are signed out. Sign in again.",
      },
      401,
    );
  }
  const left = UNLOCK_TRIES - failures;
  return reply(
    {
      code: "wrong-password",
      message: `That password is not right. ${left} ${left === 1 ? "try" : "tries"} left.`,
    },
    400,
  );
}
