// /admin/setup: the first-run wizard (setup-*.html). Closed for good once an Administrator exists.
import { isSetupDone, SITE_LANGUAGES } from "@oks-page/core";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getRunner } from "./db";
import { readInstallerAnswers } from "./installer-answers";
import { SetupWizard } from "./wizard";
import { WizardHelp } from "./wizard-help";

export const metadata: Metadata = { title: "Set up your site", robots: { index: false } };

export default async function SetupPage() {
  await connection();
  const done = await isSetupDone(getRunner());
  const product = process.env["OKS_PRODUCT"] ?? "";
  // The address the owner opened the wizard at: the site's address from now on (api-setup.ts).
  const host = (await headers()).get("host") ?? "";
  return (
    <div className="oks-wz-page">
      <header className="oks-wz-top">
        <span className="oks-wz-mark" aria-hidden="true">
          {(product[0] ?? "o").toLowerCase()}
        </span>
        <span className="oks-wz-top-name">Set up your site</span>
        {done ? null : <span className="oks-wz-top-time">· about 3 minutes</span>}
        <WizardHelp />
      </header>
      <main id="main" className="oks-wz-body">
        {done ? (
          <div className="oks-wz-closed">
            <h1>Set up your site</h1>
            <p>
              This site is already set up. <a href="/">View the site</a> or{" "}
              <a href="/admin/login">sign in</a>.
            </p>
          </div>
        ) : (
          <SetupWizard languages={SITE_LANGUAGES} host={host} defaults={readInstallerAnswers()} />
        )}
      </main>
    </div>
  );
}
