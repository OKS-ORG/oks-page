// A header that stays at the top of the screen while scrolling, and one that also grows smaller once the page has
// scrolled (Site parts › Header options, step 337). Kept in a file of its own so the page can link to it
// (`/site-style/<fingerprint>.css`) and carry no inline style element. The script that marks a scrolled page is
// `enhanceStickyHeaders` in block-behaviour.
export const STICKY_CSS =
  ".oks-section-sticky,.oks-section-sticky-shrink{position:sticky;top:0;z-index:40;" +
  "background-color:var(--oks-site-background,var(--oks-color-surface,Canvas))}" +
  ".oks-section-sticky-shrink>*{transition:padding .2s ease,transform .2s ease}" +
  ".oks-section-sticky-shrink[data-scrolled]{box-shadow:0 1px 0 rgba(0,0,0,.08)}" +
  ".oks-section-sticky-shrink[data-scrolled]>*{padding-block:.35rem!important}" +
  "@media (prefers-reduced-motion:reduce){.oks-section-sticky-shrink>*{transition:none}}";
