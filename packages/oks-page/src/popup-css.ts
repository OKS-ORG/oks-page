// Popups (step 338, board builder-popup): a box over the page, dimmed behind, with a close button. On phones it is a
// bar at the bottom and the page stays usable. Kept in a file of its own so the page can link to it
// (`/site-style/<fingerprint>.css`) and carry no inline style element. The script that opens and closes popups is
// `enhancePopups` in block-behaviour; without it a popup never shows.
export const POPUP_CSS =
  ".oks-popup{position:fixed;inset:0;z-index:70;display:grid;place-items:center;padding:24px;" +
  "background:rgba(17,19,24,.55)}" +
  ".oks-popup[hidden]{display:none}" +
  ".oks-popup-box{position:relative;box-sizing:border-box;width:min(720px,100%);max-height:calc(100vh - 48px);" +
  "padding:40px 56px 40px 40px;overflow:auto;background-color:var(--oks-site-background,var(--oks-color-surface,Canvas));" +
  "color:var(--oks-site-text,CanvasText);box-shadow:0 24px 64px rgba(0,0,0,.3)}" +
  ".oks-popup-box:focus{outline:none}" +
  ".oks-popup-box .button-group+p{margin-top:16px}.oks-popup-box .oks-blocks>:last-child{margin-bottom:0}" +
  ".oks-popup-close{position:absolute;top:10px;inset-inline-end:10px;z-index:2;display:grid;place-items:center;" +
  "width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:inherit;font:400 26px/1 system-ui," +
  "sans-serif;cursor:pointer}" +
  ".oks-popup-close:hover{background:rgba(0,0,0,.06)}" +
  ".oks-popup-close:focus-visible{outline:2px solid currentColor;outline-offset:2px}" +
  ".oks-popup[data-open] .oks-popup-box{animation:oks-popup-in .2s ease-out}" +
  "@keyframes oks-popup-in{from{opacity:0;transform:translateY(8px)}}" +
  "@media (max-width:640px){.oks-popup{place-items:end stretch;padding:0;background:transparent;" +
  "pointer-events:none}.oks-popup-box{width:100%;max-height:60vh;pointer-events:auto;border-radius:14px 14px 0 0;" +
  "box-shadow:0 -8px 32px rgba(0,0,0,.2);padding:28px 52px 24px 20px}}" +
  "@media (prefers-reduced-motion:reduce){.oks-popup[data-open] .oks-popup-box{animation:none}}";
