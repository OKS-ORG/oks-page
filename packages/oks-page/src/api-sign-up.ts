// POST /api/sign-up { name, email, _hp }: a visitor asks to join the site (Settings › Users and sign-up). The answer is the
// same whatever happened, so it never tells whether an address has an account. With "Anyone" the visitor gets an email
// link at once to choose a password; with "Anyone, after you say yes" the request waits in Users. The account is made only
// from the emailed link, so the address is proven first. Open to everyone, so it is limited: a few tries an hour for each
// visitor, a trap field that people never see, and (from the email) a few emails an hour for each address.
import { emailWorks, loadGeneralSettings, requestSignUp } from "@oks-page/core";
import { NextResponse } from "next/server";
import { isSameOrigin } from "./api-entries";
import { getRunner, getSiteId } from "./db";
import { kickEmailJobs, siteSecrets } from "./mail";
import { sendSignUpLink } from "./sign-up-mail";
import { siteOrigin } from "./site-origin";
import { tooOften } from "./visitor-limit";
import { visitorAddress } from "./visitor";

const HEADERS = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
const answer = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: HEADERS });

export async function POST(request: Request) {
  if (!isSameOrigin(request))
    return answer(403, { message: "This request came from another address." });
  const who = visitorAddress(request.headers);
  if (tooOften(`sign-up\n${who}`, 5, 60 * 60 * 1000))
    return answer(429, { message: "Too many tries. Please try again later." });
  let input: { name?: unknown; email?: unknown; _hp?: unknown };
  try {
    input = (await request.json()) as typeof input;
  } catch {
    return answer(400, { message: "The request was not understood." });
  }
  let siteId: string;
  try {
    siteId = await getSiteId();
  } catch {
    return answer(404, { message: "This site is not set up yet." });
  }
  const runner = getRunner();
  // Without email nobody could get the link, so the site takes no sign-ups until email works.
  if (!(await emailWorks(runner, siteId)))
    return answer(503, { message: "This site cannot take new people just now. Try again later." });
  // A program that fills in the hidden field is told the same as a person, and nothing is done.
  if (typeof input._hp === "string" && input._hp !== "") return answer(200, { ok: true });
  const result = await requestSignUp(runner, siteId, { name: input.name, email: input.email });
  if (!result.ok)
    return answer(result.code === "invalid" ? 400 : result.code === "forbidden" ? 403 : 409, {
      message: result.message,
      ...(result.field ? { field: result.field } : {}),
    });
  if (result.kind === "invited") {
    const sent = await sendSignUpLink(runner, siteId, {
      origin: siteOrigin(request),
      token: result.token,
      invitation: result.invitation,
      siteName: (await loadGeneralSettings(runner, siteId)).siteName,
      secrets: siteSecrets(),
    });
    if (sent) kickEmailJobs();
  }
  return answer(200, { ok: true });
}
