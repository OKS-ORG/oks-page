"use client";
// What a visitor sees when a public page fails while it is made (audit Q2), in place of Next.js's own error page: what
// happened in plain words, a way to try again and a way home. It is the one card of the pages a visitor opens without an
// account (site.css, `.oks-visitor`), with oks-ui's buttons; the styles are brought here too, because a failing page may
// not have its layout's. Nothing about the fault is shown to a visitor: the server's log has it, with the reference
// Next.js gives it.
//
// Next.js sends this file's script with every public page, in case one fails, so oks-ui's Button is loaded only when the
// message is shown: in the page's own script it cost every visitor about 14 KB (step 289, the size budget of SEO-56).
import "oks-ui/tokens.css";
import "oks-ui/components.css";
import "../src/site.css";
import { lazy, Suspense, useEffect } from "react";

const Button = lazy(() => import("oks-ui/button").then((m) => ({ default: m.Button })));

const TITLE = "This page could not be shown";

/** The message itself, shared by the page's own error screen and the one for a failure of the whole layout. */
export function SiteErrorMessage() {
  return (
    <main id="main" className="oks-visitor">
      <title>{TITLE}</title>
      <meta name="robots" content="noindex" />
      <h1>{TITLE}</h1>
      <p>Something went wrong on the site while making this page. Please try again in a moment.</p>
      <div className="oks-visitor-actions">
        <Suspense fallback={null}>
          {/* A fresh load asks the server again, which a failure there needs. */}
          <Button color="primary" onPress={() => window.location.reload()}>
            Try again
          </Button>
          <Button variant="bordered" href="/">
            Go to the home page
          </Button>
        </Suspense>
      </div>
    </main>
  );
}

export default function SiteError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => console.error(error), [error]);
  return <SiteErrorMessage />;
}
