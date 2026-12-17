// The page a missing address is sent to (step 340). The proxy marks a request for an address the site does not have
// (MISSING_HEADER), and a rewrite in the Next.js settings (next.ts) sends a marked request here: inside the server, so
// there is no second trip over the network. This page says "not found", and its folder's own not-found page
// (site-not-found.tsx) draws the page in the theme's look, with a 404. In a folder of its own, so the other pages do
// not carry that page with them.
import { notFound } from "next/navigation";
import { Suspense } from "react";
import SiteNotFound, { NOT_FOUND_TITLE } from "./site-not-found";

export default function MissingPage() {
  // Two parts. The page, made when the visitor asks, so the HTML they get is already the full page (no blank screen,
  // and it works without JavaScript). And "not found", said straight away, so the answer is a 404: it is said inside
  // the site's waiting boundary (app/layout.tsx), so the browser then draws the folder's not-found page, the same page.
  return (
    <>
      {/* Named here, so the name is in the page's head straight away (one made later would land in its body). */}
      <title>{NOT_FOUND_TITLE}</title>
      <Suspense fallback={null}>
        <SiteNotFound titled={false} />
      </Suspense>
      <Suspense fallback={null}>
        <Missing />
      </Suspense>
    </>
  );
}

function Missing(): never {
  notFound();
}
