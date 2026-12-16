// The base look of the layout blocks (spec 06, section 14): written with start/end (logical) properties so right-to-left
// sites mirror, and with the theme's colour variables. Only the rules of the blocks a page really uses are sent.
import { MOTION_CSS } from "@oks-page/content-safety";
const RULES: Record<string, string> = {
  // Not a block: any block with motion (step 334) brings the effects' rules.
  motion: MOTION_CSS,
  section:
    ".section{padding-block:2rem}.section-boxed{max-inline-size:72rem;margin-inline:auto;padding-inline:1rem}",
  container: ".container{display:flex;flex-direction:column;gap:1rem}",
  columns:
    ".columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:1rem}",
  spacer:
    ".spacer-xs{block-size:.5rem}.spacer-sm{block-size:1rem}.spacer-md{block-size:2rem}.spacer-lg{block-size:4rem}.spacer-xl{block-size:6rem}",
  button:
    ".button{display:inline-block;padding:.6rem 1.2rem;border:2px solid var(--oks-color-primary-700,#1d4ed8);border-radius:.4rem;font-weight:600;text-decoration:none;color:var(--oks-color-primary-700,#1d4ed8)}.button-solid{background:var(--oks-color-primary-700,#1d4ed8);color:#fff}.button-link{border-color:transparent;text-decoration:underline}",
  buttonGroup: ".button-group{display:flex;flex-wrap:wrap;gap:.75rem}",
  gallery:
    ".gallery{display:grid;gap:.75rem;margin:0;padding:0;list-style:none}.gallery figure{margin:0}.gallery img{display:block;inline-size:100%;block-size:auto}.gallery-1{grid-template-columns:1fr}.gallery-2{grid-template-columns:repeat(2,minmax(0,1fr))}.gallery-3{grid-template-columns:repeat(3,minmax(0,1fr))}.gallery-4{grid-template-columns:repeat(4,minmax(0,1fr))}.gallery-5{grid-template-columns:repeat(5,minmax(0,1fr))}.gallery-6{grid-template-columns:repeat(6,minmax(0,1fr))}.oks-lightbox{max-inline-size:min(95vw,70rem);max-block-size:95vh;padding:1rem;border:0;border-radius:.5rem;text-align:center}.oks-lightbox::backdrop{background:rgba(0,0,0,.8)}.oks-lightbox img{display:block;max-inline-size:100%;max-block-size:75vh;margin-inline:auto}.oks-lightbox button{min-block-size:44px;min-inline-size:44px;margin:.5rem .25rem 0;font:inherit;cursor:pointer}",
  video:
    ".video-load{position:relative;max-inline-size:48rem;aspect-ratio:16/9;background:#111;color:#fff;overflow:hidden}.video-load iframe{position:absolute;inset:0;inline-size:100%;block-size:100%;border:0}.video-open{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.5rem;padding:1rem;color:inherit;text-align:center;text-decoration:none}.video-open img{position:absolute;inset:0;inline-size:100%;block-size:100%;object-fit:cover;opacity:.55}.video-open span{position:relative}.video-title{font-weight:700;font-size:1.25rem}.video-note{display:inline-block;padding:.4rem .8rem;border:2px solid currentColor;border-radius:.4rem;background:rgba(0,0,0,.6)}.video-open:focus-visible{outline:3px solid #fff;outline-offset:-6px}",
  map: ".map-load{max-inline-size:none}.map a{display:block}.map img{display:block;max-inline-size:100%;block-size:auto;margin-block-end:.25rem}",
  audio: ".audio audio{inline-size:100%}",
  icon: ".icon{display:inline-flex;vertical-align:middle;color:inherit}",
  socialLinks:
    ".social-links{display:flex;flex-wrap:wrap;gap:.75rem;margin:0;padding:0;list-style:none}",
  form: ".oks-form{display:grid;gap:1rem;max-inline-size:40rem}.oks-form-field{display:grid;gap:.25rem;margin:0;padding:0;border:0}.oks-form label,.oks-form legend{font-weight:600}.oks-form input:not([type=checkbox]):not([type=radio]),.oks-form select,.oks-form textarea{min-block-size:44px;padding:.5rem .75rem;border:1px solid currentColor;border-radius:.3rem;background:inherit;color:inherit;font:inherit;inline-size:100%;box-sizing:border-box}.oks-form-choice{display:flex;align-items:center;gap:.5rem;min-block-size:44px;font-weight:400!important}.oks-form-help,.oks-form-note{margin:0;font-size:.9em;opacity:.8}.oks-form :focus-visible{outline:3px solid var(--oks-color-primary-700,#1d4ed8);outline-offset:2px}.oks-form-trap{position:absolute!important;inset-inline-start:-10000px;inline-size:1px;block-size:1px;overflow:hidden}",
  openingHours:
    ".opening-hours table{border-collapse:collapse}.opening-hours caption{text-align:start;font-weight:600;padding-block-end:.25rem}.opening-hours th,.opening-hours td{text-align:start;padding:.2rem 1rem .2rem 0}.opening-hours tr.today{font-weight:700}.opening-hours .open-now{font-weight:600;margin-block:.5rem}.opening-hours .special-days{margin:.5rem 0 0;padding-inline-start:1.25rem}",
  // Step 335: a picture's shape, the grid, before and after, team, reviews, price list, counter, a map on the page.
  image:
    ".pic img{display:block;inline-size:100%;block-size:auto;object-fit:cover}.pic-tall img{aspect-ratio:4/5}.pic-square img{aspect-ratio:1}.pic-wide img{aspect-ratio:16/9}",
  grid: ".grid{display:grid;gap:1.5rem;margin-block:1.5rem}.grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}.grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}.grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}.grid-5{grid-template-columns:repeat(5,minmax(0,1fr))}.grid-6{grid-template-columns:repeat(6,minmax(0,1fr))}@media (max-width:899.98px){.grid-3,.grid-4,.grid-5,.grid-6{grid-template-columns:repeat(2,minmax(0,1fr))}}@media (max-width:599.98px){.grid{grid-template-columns:minmax(0,1fr)}}",
  beforeAfter:
    '.before-after{margin:1.5rem 0}.ba-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}.ba-side img{display:block;inline-size:100%;block-size:auto}.ba-label{display:block;font-size:.875rem;margin-block-start:.25rem}.before-after[data-ready] .ba-pair{display:block;position:relative;overflow:hidden;--ba:50%}.before-after[data-ready] .ba-before{position:absolute;inset:0;z-index:1;clip-path:inset(0 calc(100% - var(--ba)) 0 0)}.before-after[data-ready] .ba-before img{block-size:100%;object-fit:cover}.before-after[data-ready] .ba-label{position:absolute;inset-block-start:.75rem;margin:0;padding:.25rem .6rem;background:rgba(0,0,0,.6);color:#fff;font-size:.75rem;letter-spacing:.04em}.before-after[data-ready] .ba-before .ba-label{left:.75rem}.before-after[data-ready] .ba-after .ba-label{right:.75rem}.ba-line{position:absolute;inset-block:0;left:var(--ba);z-index:2;inline-size:2px;margin-left:-1px;background:#fff;pointer-events:none}.ba-line::after{content:"";position:absolute;top:50%;left:50%;inline-size:2.5rem;block-size:2.5rem;margin:-1.25rem 0 0 -1.25rem;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.35)}.ba-range{position:absolute;inset:0;z-index:3;inline-size:100%;block-size:100%;margin:0;opacity:0;cursor:ew-resize}.before-after[data-ready]:focus-within .ba-pair{outline:2px solid currentColor;outline-offset:3px}',
  team: ".team{display:grid;align-content:start;grid-template-columns:repeat(auto-fill,minmax(min(100%,12rem),1fr));gap:1.5rem;margin:1.5rem 0;padding:0;list-style:none}.team img{display:block;inline-size:100%;aspect-ratio:1;object-fit:cover;margin-block-end:.75rem}.team-name{margin:0;font-weight:600}.team-role{margin:.25rem 0 0;opacity:.75}",
  reviews:
    ".reviews{display:grid;align-content:start;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr));gap:1.5rem;margin:1.5rem 0;padding:0;list-style:none}.review{margin:0}.review blockquote{margin:0}.review blockquote p{margin:0;font-size:1.125rem}.review-stars{margin:0 0 .5rem;letter-spacing:.1em}.review figcaption{margin-block-start:.75rem;display:flex;flex-direction:column}.review-name{font-weight:600}.review-detail{opacity:.75}",
  priceList:
    ".price-list{display:grid;align-content:start;gap:1rem;margin:1.5rem 0;padding:0;list-style:none}.price-line{display:flex;align-items:baseline;gap:.5rem}.price-name{font-weight:600}.price-dots{flex:1;min-inline-size:1rem;border-block-end:1px dotted currentColor;opacity:.4}.price-value{white-space:nowrap;font-variant-numeric:tabular-nums}.price-desc{margin:.25rem 0 0;opacity:.75}",
  counter:
    ".counter{display:flex;flex-direction:column;gap:.25rem;margin-block:1.5rem}.counter-value{font-size:clamp(2rem,5vw,3rem);font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums}.counter-label{opacity:.75}",
  accordion:
    ".accordion details{border-block-end:1px solid currentColor;padding-block:.5rem}.accordion summary{cursor:pointer;font-weight:600}",
  tab: ".tabs .tab+.tab{margin-block-start:1.5rem}.tabs[data-ready] .tab+.tab{margin-block-start:0}.tabs[data-ready]>.tab>h3{display:none}.tabs>.tab[hidden]{display:none!important}.tablist{display:flex;flex-wrap:wrap;gap:.25rem;border-block-end:1px solid currentColor;margin-block-end:1rem}.tab-button{min-block-size:44px;padding:.5rem 1rem;border:0;border-block-end:3px solid transparent;background:none;color:inherit;font:inherit;font-weight:600;cursor:pointer}.tab-button[aria-selected=true]{border-block-end-color:var(--oks-color-primary-700,#1d4ed8)}.tab-button:focus-visible,.slider-button:focus-visible,.slider-dot:focus-visible{outline:3px solid var(--oks-color-primary-700,#1d4ed8);outline-offset:2px}",
  slider:
    '.slider{display:flex;gap:1rem;overflow-x:auto;scroll-snap-type:x mandatory}.slider .slide{box-sizing:border-box;flex:0 0 100%;min-inline-size:0;scroll-snap-align:start}.slider-box{min-inline-size:0;margin-block:1.5rem}.slider-box>.slider{margin-block:0}.slider-controls{display:flex;align-items:center;justify-content:center;gap:.5rem;margin-block-start:.75rem}.slider-button{min-inline-size:44px;min-block-size:44px;border:1px solid currentColor;border-radius:50%;background:none;color:inherit;font-size:1.5rem;line-height:1;cursor:pointer}.slider-button:disabled{opacity:.4;cursor:default}.slider-dot{inline-size:24px;block-size:24px;padding:0;border:0;background:none;cursor:pointer;position:relative}.slider-dot::before{content:"";position:absolute;inset:6px;border:2px solid currentColor;border-radius:50%}.slider-dot[aria-current=true]::before{background:currentColor}.slider-2 .slide{flex-basis:calc((100% - 1rem)/2)}.slider-3 .slide{flex-basis:calc((100% - 2rem)/3)}.slider-4 .slide{flex-basis:calc((100% - 3rem)/4)}.slider-cards .slide{padding:1.25rem;border:1px solid rgba(127,127,127,.3);border-radius:.5rem}@media (max-width:899.98px){.slider-3 .slide,.slider-4 .slide{flex-basis:calc((100% - 1rem)/2)}}@media (max-width:599.98px){.slider-cards .slide{flex-basis:85%}}',
};

/** The base rules for the given block types, in a fixed order. */
export function layoutCss(types: Iterable<string>): string {
  const used = new Set(types);
  if (used.has("column")) used.add("columns");
  if (used.has("tabs")) used.add("tab");
  // A map drawn on the page loads like a video.
  if (used.has("map")) used.add("video");
  return Object.keys(RULES)
    .filter((t) => used.has(t))
    .map((t) => RULES[t])
    .join("\n");
}
