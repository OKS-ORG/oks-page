// The content security policy (spec 05, section 5, TH-49). The first part is the same for every answer and is set by
// next.ts. The rule about stylesheets depends on the hosts an administrator named (Settings > Security), so the
// proxy writes the whole policy for public pages. Nothing here imports another file of the package, so next.ts, which
// Node loads before the build, can use it.

/**
 * Scripts (step 285): only from the site itself, so a script tag that got into a page cannot load a program from
 * another host. Plugins' scripts are served by the site too (/_oks/plugins/…). Inline scripts stay allowed: Next.js
 * writes its page data as inline scripts, and the strict form (a fresh one-time code in every answer) would have
 * every public page made again for each visitor, losing the kept pages of steps 265 and 266. While developing,
 * React needs `eval` for its error overlay. A refused script is reported, and the report is ignored (only refused
 * stylesheets are shown to the administrator).
 */
export const SCRIPT_RULE =
  process.env["NODE_ENV"] === "development"
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    : "script-src 'self' 'unsafe-inline'";

/** Where a page may be framed, which address it is based on, where forms may send data, no plug-in objects, and scripts. */
export const BASE_POLICY = `base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; ${SCRIPT_RULE}`;

/** Where a browser sends a report when it refuses a stylesheet (ADR 0038: the admin says which host was blocked). */
export const REPORT_PATH = "/api/csp-report";

/** The policy of a public page: the base rules, the rule about stylesheets, and where refusals are reported. */
export function publicPolicy(styleRule: string): string {
  return `${BASE_POLICY}; ${styleRule}; report-uri ${REPORT_PATH}`;
}

/**
 * "HTTPS only" for a year (step 285). A browser keeps it only from an answer that came over HTTPS, so a site
 * opened over plain http (on this machine while developing) is not affected. Subdomains are left out: an owner's
 * other subdomains may not have HTTPS yet.
 */
export const HSTS = "max-age=31536000";
