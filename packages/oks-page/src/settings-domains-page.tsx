// Settings > Domains (settings-domains.html), for a signed-in member who may manage the settings. Shows the main address of
// the site, where it is set, and the technical details tucked away; connecting more domains comes with hosting (M7).
import { isSetupDone } from "@oks-page/core";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { actorOf } from "./admin-actor";
import { signedInMember } from "./admin-session";
import { getRunner } from "./db";
import { SettingsFrame } from "./settings-links";
import { SettingsCard } from "./settings-rows";
import { Accordion, AccordionItem, Chip } from "oks-ui";

export const metadata: Metadata = { title: "Domains", robots: { index: false } };

export default async function DomainsSettingsPage() {
  await connection();
  if (!(await isSetupDone(getRunner()))) redirect("/admin/setup");
  const member = await signedInMember();
  if (!member) redirect("/admin/login");
  const actor = await actorOf(member);
  if (!actor.can("settings.manage")) redirect("/admin");
  const head = await headers();
  const set = process.env["OKS_SITE_URL"];
  const address =
    set ?? `${head.get("x-forwarded-proto") ?? "http"}://${head.get("host") ?? "localhost"}`;
  const secure = address.startsWith("https://");
  return (
    <SettingsFrame current="domains">
      <div className="oks-set-form">
        <SettingsCard
          title="Main address"
          line="The address your site is reached at. Emails, feeds and the sitemap use it in their links."
        >
          <div className="oks-set-address">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18" />
            </svg>
            <div>
              <b>{address}</b>
              {secure ? (
                <span className="oks-set-secure">Secure connection (https)</span>
              ) : (
                <span className="oks-set-unsafe">
                  Not secure (no https). Give it an https address before you share your site.
                </span>
              )}
            </div>
          </div>
          <div className="oks-set-info">
            <b>Set where your site runs</b>
            <span>To change it, change the setting on your server and restart the site.</span>
          </div>
          <Accordion selectionMode="single" className="oks-set-tech">
            <AccordionItem itemKey="tech" title="Technical details">
              <p>
                The address comes from <code>OKS_SITE_URL</code>.{" "}
                {set
                  ? "It is set, so every link uses it."
                  : "It is not set, so the address of the current visit is shown instead."}
              </p>
            </AccordionItem>
          </Accordion>
        </SettingsCard>
        <SettingsCard title="More domains" line="One address per site for now. More come later.">
          <div className="oks-set-later">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 18a2 2 0 1 0 0-4a2 2 0 0 0 0 4M7 6a2 2 0 1 0 0 4a2 2 0 0 0 0-4M17 12a2 2 0 1 0 0 0.01M9 8l6 3M9 16l6-3" />
            </svg>
            <div className="oks-set-later-words">
              <b>Extra domains</b>
              <span>Send other domains to this site.</span>
            </div>
            <Chip size="sm" variant="soft">
              Later
            </Chip>
          </div>
        </SettingsCard>
      </div>
    </SettingsFrame>
  );
}
