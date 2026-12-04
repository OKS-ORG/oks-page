"use client";
// The same message as site-error.tsx for a failure of the site's layout itself, which takes the whole page with it: Next.js
// then draws this file in place of the layout, so it writes its own <html> and <body>.
import { useEffect } from "react";
import { SiteErrorMessage } from "./site-error";

export default function SiteGlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => console.error(error), [error]);
  return (
    <html lang="en">
      <body>
        <SiteErrorMessage />
      </body>
    </html>
  );
}
