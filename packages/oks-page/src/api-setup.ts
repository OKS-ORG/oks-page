// POST /api/setup: the last step of the setup wizard. Makes the site and the first Administrator, then signs them in.
import { runSetup, SetupError, type SetupInput } from "@oks-page/core";
import { isTimeZone } from "@oks-page/content-safety";
import { NextResponse } from "next/server";
import { CLIENT_HEADER, getAuth, requestOrigin } from "./auth";
import { visitorAddress } from "./visitor";
import { getRunner } from "./db";
import { saveSiteAddress } from "./site-address";
import { installDefaultPlugins } from "./first-party-plugins";
import { designSamplePages, installDefaultTheme } from "./first-party-theme";
import { kickMediaJobs, mediaContext } from "./uploads";
import { pluginSettingsService } from "./plugin-runtime";

const STATUS = { invalid: 400, already_set_up: 409, account: 422 } as const;

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin === null || new URL(origin).host === request.headers.get("host");
}

export async function POST(request: Request) {
  if (!sameOrigin(request))
    return NextResponse.json(
      { error: { code: "forbidden", message: "This request came from another address." } },
      { status: 403 },
    );
  let input: SetupInput;
  try {
    input = (await request.json()) as SetupInput;
  } catch {
    return NextResponse.json(
      { error: { code: "invalid", message: "The request was not understood." } },
      { status: 400 },
    );
  }
  try {
    const auth = getAuth(requestOrigin(request)).auth;
    // The visitor's own address (visitor.ts), for the library's limit on sign-up and sign-in tries.
    const headers = { [CLIENT_HEADER]: visitorAddress(request.headers) };
    const made = await runSetup(
      getRunner(),
      async ({ name, email, password }) => {
        const created = await auth.api.signUpEmail!({ body: { name, email, password }, headers });
        return { userId: String(created.user.id) };
      },
      input,
    );
    // The address the owner set the site up at becomes the site's address (site-address.ts): links and sign-in use it.
    await saveSiteAddress(requestOrigin(request), made.siteId);
    // New sites start with the Forms plugin on (spec 16). If it cannot be installed the site is still made.
    const plugins = await installDefaultPlugins(
      getRunner(),
      made.siteId,
      made.userId,
      input.admin.email.trim(),
      pluginSettingsService(),
      {
        ...(input.purpose !== undefined ? { purpose: input.purpose } : {}),
        siteName: input.siteName,
        timeZone:
          typeof input.timeZone === "string" && isTimeZone(input.timeZone) ? input.timeZone : null,
      },
    );
    if (!plugins.ok)
      console.error("[oks] The Forms plugin could not be installed:", plugins.message);
    // New sites start with the Aurora theme (step 329), so the website is never unstyled; the sample pages, when asked
    // for, get Aurora's designed sections and the main menu its four links.
    const theme = await installDefaultTheme(
      getRunner(),
      mediaContext().storage,
      made.siteId,
      made.userId,
    );
    if (!theme.ok) console.error("[oks] The Aurora theme could not be installed:", theme.message);
    else if (input.starterContent) {
      await designSamplePages(getRunner(), made.siteId, made.userId, mediaContext());
      kickMediaJobs();
    }
    const signedIn: Response = await auth.api.signInEmail!({
      body: { email: input.admin.email, password: input.admin.password },
      asResponse: true,
      headers,
    });
    const response = NextResponse.json({ ok: true });
    for (const cookie of signedIn.headers.getSetCookie())
      response.headers.append("set-cookie", cookie);
    return response;
  } catch (error) {
    if (error instanceof SetupError)
      return NextResponse.json(
        { error: { code: error.code, field: error.field, message: error.message } },
        { status: STATUS[error.code] },
      );
    console.error("Setup failed:", error);
    return NextResponse.json(
      {
        error: {
          code: "server",
          message: error instanceof Error ? error.message : "Setup failed.",
        },
      },
      { status: 500 },
    );
  }
}
