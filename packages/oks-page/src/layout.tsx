// Every page gets oks-ui's design values and small helpers only. The parts' own styles (fields, tabs, date pickers: 43 KB
// compressed) come with the admin layout and with the few public forms that use them, so a visitor's page does not wait for them.
import "oks-ui/tokens.css";
import "oks-ui/utilities.css";
// The card around a page's text, on every public page.
import "oks-ui/card.css";
import "../src/site.css";
import { Suspense } from "react";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // The Suspense boundary is required when pages are not prerendered (Next.js 16 with cache components).
  // The light/dark script (color-mode.ts) sets `data-theme` on <html> before React starts, on purpose: React is told so,
  // and does not report the difference (it showed as an issue in Next.js's development badge).
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Suspense fallback={null}>{children}</Suspense>
      </body>
    </html>
  );
}
