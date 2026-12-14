// The frame of every page before the admin (sign-in.html, password-*.html, invite-*.html): the site's own name and
// address at the top, the form in the middle of the left half, "Made with …" and "Back to the website" at the bottom,
// and on wide screens a calm panel on the right that says what the admin is for. Tablets and phones show the left half
// only. The site's logo is the Agency team logo when there is one (Settings › Admin look), else its first letter.
import { loadGeneralSettings } from "@oks-page/core";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { getRunner, getSiteId } from "./db";
import { EntryLogo } from "./entry-logo";
import { siteBase } from "./site-base";

/** The site's name and its address as people know it ("rosasbakery.com"). */
async function entrySite(): Promise<{ name: string; address: string; secure: boolean }> {
  const base = await siteBase().catch(() => "");
  const proto = (await headers()).get("x-forwarded-proto");
  const secure = base.startsWith("https://") || proto === "https";
  const address = base.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const general = await getSiteId()
    .then((siteId) => loadGeneralSettings(getRunner(), siteId))
    .catch(() => null);
  return { name: general?.siteName || "Your site", address, secure };
}

const MARK = {
  shield: "M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z M9 12l2 2 4-4",
  lock: "M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3",
  back: "M19 12H5 M11 6l-6 6 6 6",
} as const;

const Mark = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

export async function EntryFrame({ children }: { children: ReactNode }) {
  const site = await entrySite();
  const product = process.env["OKS_PRODUCT"] ?? "";
  return (
    <div className="oks-gate">
      <div className="oks-gate-col">
        <div className="oks-gate-brand">
          <EntryLogo name={site.name} />
          <span className="oks-gate-site">
            <b>{site.name}</b>
            {site.address ? <small>{site.address}</small> : null}
          </span>
        </div>
        <main id="main" className="oks-gate-middle">
          <div className="oks-gate-box">{children}</div>
        </main>
        <footer className="oks-gate-foot">
          {product ? <span>Made with {product}</span> : <span />}
          <a href="/">
            <Mark d={MARK.back} />
            Back to the website
          </a>
        </footer>
      </div>
      <aside className="oks-gate-panel" aria-label="What the admin is for">
        <div className="oks-gate-panel-in">
          <h2>Everything for your site, in one calm place.</h2>
          <p>Write posts, answer messages and see how your site is doing.</p>
          {/* A drawing of the dashboard, not real numbers: screen readers skip it. */}
          <div className="oks-gate-shot" aria-hidden="true">
            <div className="oks-gate-shot-menu">
              <i />
              <i />
              <i />
              <i />
              <i />
            </div>
            <div className="oks-gate-shot-main">
              <i className="oks-gate-shot-title" />
              <div className="oks-gate-shot-cards">
                <span>
                  <b>13.2k</b>Visitors
                </span>
                <span>
                  <b>24</b>Pages
                </span>
                <span>
                  <b>5</b>New messages
                </span>
              </div>
              <svg className="oks-gate-shot-chart" viewBox="0 0 380 80" preserveAspectRatio="none">
                <path d="M0 58 L50 54 L100 60 L150 46 L200 50 L250 38 L300 34 L380 18 L380 80 L0 80 Z" />
                <path d="M0 58 L50 54 L100 60 L150 46 L200 50 L250 38 L300 34 L380 18" />
              </svg>
            </div>
          </div>
          <ul className="oks-gate-promises">
            <li>
              <Mark d={MARK.shield} />
              Your data stays on your server
            </li>
            {site.secure ? (
              <li>
                <Mark d={MARK.lock} />
                Secure connection
              </li>
            ) : null}
          </ul>
        </div>
      </aside>
    </div>
  );
}
