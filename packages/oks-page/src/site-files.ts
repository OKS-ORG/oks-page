// Written by scripts/write-site-files.mjs: do not edit by hand. The files of a new site under app/ (what `oks upgrade` adds).
export const SITE_FILES: Record<string, string> = {
  "instrumentation.ts":
    '// Makes the tables of a new database when the server starts (set OKS_AUTO_MIGRATE=0 to turn this off), and logs each failing request as one line of JSON.\nexport { register, onRequestError } from "oks-page/instrumentation";\n',
  "app/layout.tsx": 'export { default } from "oks-page/layout";\n',
  "app/[[...slug]]/page.tsx":
    'export { default, generateMetadata, generateStaticParams } from "oks-page/site";\n',
  "app/preview/[id]/page.tsx": 'export { default, metadata } from "oks-page/preview-page";\n',
  "app/search/page.tsx": 'export { default, metadata } from "oks-page/search-page";\n',
  "app/maintenance-handler/route.ts": 'export { GET } from "oks-page/maintenance-handler";\n',
  "app/not-found-handler/route.ts": 'export { GET } from "oks-page/not-found-handler";\n',
  "app/oks-not-found/page.tsx": 'export { default } from "oks-page/site-not-found-page";\n',
  "app/oks-not-found/not-found.tsx": 'export { default } from "oks-page/site-not-found";\n',
  "app/admin/not-found.tsx": 'export { default } from "oks-page/admin-not-found";\n',
  "app/admin/error.tsx": '"use client";\nexport { default } from "oks-page/admin-error";\n',
  "app/error.tsx": '"use client";\nexport { default } from "oks-page/site-error";\n',
  "app/global-error.tsx": '"use client";\nexport { default } from "oks-page/site-global-error";\n',
  "app/admin/[...missing]/page.tsx":
    'export { default, metadata } from "oks-page/admin-missing-page";\n',
  "app/admin/setup/page.tsx": 'export { default, metadata } from "oks-page/setup-page";\n',
  "app/admin/page.tsx": 'export { default, metadata } from "oks-page/admin-page";\n',
  "app/admin/login/page.tsx": 'export { default, metadata } from "oks-page/login-page";\n',
  "app/admin/forgot-password/page.tsx":
    'export { default, metadata } from "oks-page/forgot-password-page";\n',
  "app/admin/reset-password/page.tsx":
    'export { default, metadata } from "oks-page/reset-password-page";\n',
  "app/admin/media/page.tsx": 'export { default, metadata } from "oks-page/media-page";\n',
  "app/admin/settings/general/page.tsx":
    'export { default, metadata } from "oks-page/settings-general-page";\n',
  "app/admin/settings/media/page.tsx":
    'export { default, metadata } from "oks-page/settings-media-page";\n',
  "app/admin/settings/security/page.tsx":
    'export { default, metadata } from "oks-page/settings-security-page";\n',
  "app/admin/settings/licences/page.tsx":
    'export { default, metadata } from "oks-page/settings-licences-page";\n',
  "app/admin/settings/email/texts/page.tsx":
    'export { default, metadata } from "oks-page/settings-email-texts-page";\n',
  "app/admin/settings/email/page.tsx":
    'export { default, metadata } from "oks-page/settings-email-page";\n',
  "app/admin/settings/reading/page.tsx":
    'export { default, metadata } from "oks-page/settings-reading-page";\n',
  "app/admin/settings/content-types/page.tsx":
    'export { default, metadata } from "oks-page/settings-content-types-page";\n',
  "app/admin/content/page.tsx": 'export { default, metadata } from "oks-page/content-hub-page";\n',
  "app/admin/content/[type]/page.tsx":
    'export { default, metadata } from "oks-page/content-type-list-page";\n',
  "app/admin/content/[type]/[id]/page.tsx":
    'export { default, metadata } from "oks-page/entry-edit-page";\n',
  "app/admin/comments/page.tsx": 'export { default, metadata } from "oks-page/comments-page";\n',
  "app/admin/inbox/page.tsx": 'export { default, metadata } from "oks-page/inbox-page";\n',
  "app/admin/settings/screens/page.tsx":
    'export { default, metadata } from "oks-page/settings-screens-page";\n',
  "app/admin/settings/languages/page.tsx":
    'export { default, metadata } from "oks-page/settings-languages-page";\n',
  "app/admin/settings/writing/page.tsx":
    'export { default, metadata } from "oks-page/settings-writing-page";\n',
  "app/admin/tools/publish/page.tsx":
    'export { default, metadata } from "oks-page/tools-publish-page";\n',
  "app/admin/tools/plugins/page.tsx":
    'export { default, metadata } from "oks-page/tools-plugins-page";\n',
  "app/admin/tools/plugins/[plugin]/[page]/page.tsx":
    'export { default, metadata } from "oks-page/tools-plugin-page";\n',
  "app/admin/layout.tsx": 'export { default } from "oks-page/admin-layout";\n',
  "app/admin/settings/activity/page.tsx":
    'export { default, metadata } from "oks-page/settings-activity-page";\n',
  "app/api/admin/activity/route.ts": 'export { GET } from "oks-page/api-activity";\n',
  "app/admin/settings/admin-look/page.tsx":
    'export { default, metadata } from "oks-page/settings-admin-look-page";\n',
  "app/admin/settings/branding/page.tsx":
    'export { default, metadata } from "oks-page/settings-branding-page";\n',
  "app/api/admin/settings/branding/route.ts":
    'export { PUT } from "oks-page/api-settings-branding";\n',
  "app/admin/tools/handoff/page.tsx":
    'export { default, metadata } from "oks-page/tools-handoff-page";\n',
  "app/api/admin/handoff/route.ts": 'export { PUT } from "oks-page/api-handoff";\n',
  "app/admin/tools/backups/page.tsx":
    'export { default, metadata } from "oks-page/tools-backups-page";\n',
  "app/api/admin/backups/route.ts": 'export { POST } from "oks-page/api-backups";\n',
  "app/api/admin/backups/[name]/route.ts": 'export { GET } from "oks-page/api-backup-file";\n',
  "app/admin/tools/updates/page.tsx":
    'export { default, metadata } from "oks-page/tools-updates-page";\n',
  "app/api/admin/updates/route.ts": 'export { POST } from "oks-page/api-updates";\n',
  "app/admin/tools/health/page.tsx":
    'export { default, metadata } from "oks-page/tools-health-page";\n',
  "app/api/admin/health/route.ts": 'export { POST } from "oks-page/api-health";\n',
  "app/admin/tools/connector/page.tsx":
    'export { default, metadata } from "oks-page/tools-connector-page";\n',
  "app/admin/tools/agency/report/[id]/page.tsx":
    'export { default, metadata } from "oks-page/tools-agency-report-page";\n',
  "app/admin/tools/agency/page.tsx":
    'export { default, metadata } from "oks-page/tools-agency-page";\n',
  "app/api/admin/connector/route.ts": 'export { POST } from "oks-page/api-connector-admin";\n',
  "app/api/admin/agency/route.ts": 'export { POST } from "oks-page/api-agency";\n',
  "app/api/oks/v1/[action]/route.ts": 'export { GET, POST } from "oks-page/api-connector";\n',
  "app/admin/restore/[token]/page.tsx":
    'export { default, metadata } from "oks-page/restore-page";\n',
  "app/api/admin/restore/route.ts": 'export { POST } from "oks-page/api-restore";\n',
  "app/api/admin/client-notice/route.ts": 'export { PUT } from "oks-page/api-client-notice";\n',
  "app/admin/tools/collect/page.tsx":
    'export { default, metadata } from "oks-page/tools-collect-page";\n',
  "app/api/admin/collect/route.ts": 'export { POST } from "oks-page/api-collect-admin";\n',
  "app/collect/[token]/page.tsx": 'export { default, metadata } from "oks-page/collect-page";\n',
  "app/api/collect/[token]/route.ts": 'export { POST } from "oks-page/api-collect";\n',
  "app/api/admin/bundle/route.ts": 'export { GET, POST } from "oks-page/api-bundle";\n',
  "app/admin/tools/statistics/page.tsx":
    'export { default, metadata } from "oks-page/tools-statistics-page";\n',
  "app/admin/insights/page.tsx": 'export { default, metadata } from "oks-page/insights-page";\n',
  "app/admin/tools/privacy/page.tsx":
    'export { default, metadata } from "oks-page/tools-privacy-page";\n',
  "app/admin/tools/search/page.tsx":
    'export { default, metadata } from "oks-page/tools-search-page";\n',
  "app/admin/settings/privacy/page.tsx":
    'export { default, metadata } from "oks-page/settings-privacy-page";\n',
  "app/admin/settings/domains/page.tsx":
    'export { default, metadata } from "oks-page/settings-domains-page";\n',
  "app/admin/settings/advanced/page.tsx":
    'export { default, metadata } from "oks-page/settings-advanced-page";\n',
  "app/admin/settings/maintenance/page.tsx":
    'export { default, metadata } from "oks-page/settings-maintenance-page";\n',
  "app/admin/settings/redirects/page.tsx":
    'export { default, metadata } from "oks-page/settings-redirects-page";\n',
  "app/admin/settings/search-engines/page.tsx":
    'export { default, metadata } from "oks-page/settings-seo-page";\n',
  "app/admin/users/page.tsx": 'export { default, metadata } from "oks-page/users-page";\n',
  "app/admin/invite/[token]/page.tsx":
    'export { default, metadata } from "oks-page/invite-page";\n',
  "app/admin/account/appearance/page.tsx":
    'export { default, metadata } from "oks-page/appearance-page";\n',
  "app/api/admin/appearance/route.ts":
    'export { DELETE, GET, PUT } from "oks-page/api-appearance";\n',
  "app/api/admin/attention/route.ts": 'export { GET } from "oks-page/api-attention";\n',
  "app/api/admin/dashboard-layout/route.ts":
    'export { DELETE, GET, PUT } from "oks-page/api-dashboard-layout";\n',
  "app/api/admin/lock/route.ts": 'export { POST } from "oks-page/api-lock-route";\n',
  "app/api/admin/unlock/route.ts": 'export { POST } from "oks-page/api-unlock-route";\n',
  "app/api/admin/starter-content/route.ts":
    'export { POST } from "oks-page/api-starter-content";\n',
  "app/admin/account/profile/page.tsx":
    'export { default, metadata } from "oks-page/profile-page";\n',
  "app/api/admin/profile/route.ts": 'export { GET, PUT } from "oks-page/api-profile";\n',
  "app/admin/account/page.tsx": 'export { default, metadata } from "oks-page/account-page";\n',
  "app/admin/pages/page.tsx": 'export { default, metadata } from "oks-page/pages-list-page";\n',
  "app/admin/posts/page.tsx": 'export { default, metadata } from "oks-page/posts-list-page";\n',
  "app/admin/categories/page.tsx":
    'export { default, metadata } from "oks-page/categories-page";\n',
  "app/admin/menus/page.tsx": 'export { default, metadata } from "oks-page/menus-page";\n',
  "app/admin/tags/page.tsx": 'export { default, metadata } from "oks-page/tags-page";\n',
  "app/admin/pages/[id]/page.tsx":
    'export { default, metadata } from "oks-page/entry-edit-page";\n',
  "app/admin/posts/[id]/page.tsx":
    'export { default, metadata } from "oks-page/entry-edit-page";\n',
  "app/api/admin/entries/route.ts": 'export { POST } from "oks-page/api-entries";\n',
  "app/api/admin/entries/[id]/route.ts":
    'export { PUT, PATCH, DELETE } from "oks-page/api-entry";\n',
  "app/api/admin/entries/[id]/revisions/route.ts":
    'export { GET, POST } from "oks-page/api-revisions";\n',
  "app/api/admin/entries/[id]/autosave/route.ts":
    'export { GET, PUT, DELETE } from "oks-page/api-autosave";\n',
  "app/api/admin/plugin-block/route.ts": 'export { POST } from "oks-page/api-plugin-block";\n',
  "app/api/admin/entries/[id]/editing/route.ts":
    'export { POST, DELETE } from "oks-page/api-editing";\n',
  "app/feed.xml/route.ts": 'export { siteRss as GET } from "oks-page/feeds";\n',
  "app/atom.xml/route.ts": 'export { siteAtom as GET } from "oks-page/feeds";\n',
  "app/category/[slug]/feed.xml/route.ts": 'export { categoryRss as GET } from "oks-page/feeds";\n',
  "app/category/[slug]/atom.xml/route.ts":
    'export { categoryAtom as GET } from "oks-page/feeds";\n',
  "app/api/admin/entries/[id]/seo/route.ts": 'export { GET, PUT } from "oks-page/api-entry-seo";\n',
  "app/api/admin/entries/[id]/editor/route.ts":
    'export { GET, PUT } from "oks-page/api-entry-editor";\n',
  "app/api/admin/entries/[id]/layout/route.ts":
    'export { GET, PUT } from "oks-page/api-entry-layout";\n',
  "app/api/admin/entries/[id]/preview-link/route.ts":
    'export { POST } from "oks-page/api-entry-preview";\n',
  "app/api/admin/entries/[id]/terms/route.ts":
    'export { GET, PUT } from "oks-page/api-entry-terms";\n',
  "app/api/admin/media/route.ts": 'export { GET, POST } from "oks-page/api-media";\n',
  "app/api/admin/media/[id]/route.ts":
    'export { GET, POST, PATCH, DELETE } from "oks-page/api-media-item";\n',
  "app/api/admin/settings/general/route.ts":
    'export { GET, PUT } from "oks-page/api-settings-general";\n',
  "app/api/admin/settings/media/route.ts":
    'export { GET, PUT } from "oks-page/api-settings-media";\n',
  "app/api/admin/settings/email-texts/route.ts":
    'export { DELETE, GET, POST, PUT } from "oks-page/api-settings-email-texts";\n',
  "app/api/admin/settings/email/route.ts":
    'export { DELETE, GET, PUT } from "oks-page/api-settings-email";\n',
  "app/api/admin/publish/route.ts": 'export { DELETE, GET, POST } from "oks-page/api-publish";\n',
  "app/api/oks/plugins/[plugin]/[route]/route.ts":
    'export { GET, POST } from "oks-page/api-plugin-routes";\n',
  "app/api/admin/plugins/route.ts":
    'export { DELETE, GET, PATCH, POST } from "oks-page/api-plugins";\n',
  "app/api/admin/plugin-files/[id]/route.ts": 'export { GET } from "oks-page/api-plugin-files";\n',
  "app/privacy-request/page.tsx":
    'export { default, metadata } from "oks-page/privacy-request-page";\n',
  "app/privacy-request/confirm/[token]/page.tsx":
    'export { default, metadata } from "oks-page/privacy-confirm-page";\n',
  "app/api/privacy/request/route.ts": 'export { POST } from "oks-page/api-privacy-request";\n',
  "app/api/privacy/consent/route.ts": 'export { GET, POST } from "oks-page/api-consent";\n',
  "app/api/view/route.ts": 'export { POST } from "oks-page/api-view";\n',
  "app/api/privacy/confirm/route.ts": 'export { POST } from "oks-page/api-privacy-confirm";\n',
  "app/api/admin/privacy-requests/route.ts":
    'export { POST } from "oks-page/api-privacy-requests";\n',
  "app/api/admin/plugin-pages/route.ts": 'export { GET, POST } from "oks-page/api-plugin-pages";\n',
  "app/api/admin/content-types/route.ts":
    'export { DELETE, GET, PUT } from "oks-page/api-content-types";\n',
  "app/api/comments/route.ts": 'export { POST } from "oks-page/api-comments";\n',
  "app/api/admin/comments/route.ts":
    'export { GET, PATCH, PUT } from "oks-page/api-admin-comments";\n',
  "app/api/admin/settings/screens/route.ts":
    'export { GET, PUT } from "oks-page/api-settings-screens";\n',
  "app/api/admin/settings/reading/route.ts":
    'export { GET, PUT } from "oks-page/api-settings-reading";\n',
  "app/api/admin/settings/language/route.ts":
    'export { GET, PUT } from "oks-page/api-settings-language";\n',
  "app/api/admin/settings/site-icon/route.ts":
    'export { PUT } from "oks-page/api-settings-site-icon";\n',
  "app/api/admin/settings/writing/route.ts":
    'export { GET, PUT } from "oks-page/api-settings-writing";\n',
  "app/api/admin/settings/privacy/route.ts":
    'export { PUT, POST } from "oks-page/api-settings-privacy";\n',
  "app/api/admin/settings/advanced/route.ts":
    'export { POST } from "oks-page/api-settings-advanced";\n',
  "app/api/admin/settings/maintenance/route.ts":
    'export { GET, PUT } from "oks-page/api-settings-maintenance";\n',
  "app/api/admin/users/route.ts": 'export { GET, POST } from "oks-page/api-users";\n',
  "app/api/admin/users/[id]/route.ts": 'export { PATCH, DELETE } from "oks-page/api-user";\n',
  "app/api/admin/invitations/[id]/route.ts": 'export { DELETE } from "oks-page/api-invitation";\n',
  "app/admin/sign-up/page.tsx": 'export { default, metadata } from "oks-page/sign-up-page";\n',
  "app/admin/settings/users/page.tsx":
    'export { default, metadata } from "oks-page/settings-users-sign-up-page";\n',
  "app/admin/settings/features/page.tsx":
    'export { default, metadata } from "oks-page/settings-features-page";\n',
  "app/api/sign-up/route.ts": 'export { POST } from "oks-page/api-sign-up";\n',
  "app/api/admin/settings/sign-up/route.ts":
    'export { GET, PUT, POST } from "oks-page/api-settings-sign-up";\n',
  "app/api/admin/settings/features/route.ts":
    'export { PUT } from "oks-page/api-settings-features";\n',
  "app/api/invite/accept/route.ts": 'export { POST } from "oks-page/api-invite-accept";\n',
  "app/api/admin/redirects/route.ts": 'export { GET, POST } from "oks-page/api-redirects";\n',
  "app/api/admin/redirects/[id]/route.ts": 'export { DELETE } from "oks-page/api-redirect";\n',
  "app/api/admin/settings/seo/route.ts": 'export { GET, PUT } from "oks-page/api-settings-seo";\n',
  "app/admin/settings/look/page.tsx":
    'export { default, metadata } from "oks-page/settings-look-page";\n',
  "app/fonts/[file]/route.ts": 'export { GET } from "oks-page/api-fonts";\n',
  "app/api/admin/import/pages/route.ts": 'export { POST } from "oks-page/api-import-pages";\n',
  "app/site-style/[file]/route.ts": 'export { GET } from "oks-page/api-site-style";\n',
  "app/page-style/[id]/[file]/route.ts": 'export { GET } from "oks-page/api-page-style";\n',
  "app/api/admin/fonts/route.ts": 'export { GET, POST } from "oks-page/api-owner-fonts";\n',
  "app/api/admin/fonts/[key]/route.ts": 'export { DELETE } from "oks-page/api-owner-font";\n',
  "app/api/admin/settings/theme/route.ts":
    'export { GET, PUT } from "oks-page/api-settings-theme";\n',
  "app/api/admin/settings/site-styles/route.ts":
    'export { GET, PUT } from "oks-page/api-site-styles";\n',
  "app/api/admin/settings/saved-styles/route.ts":
    'export { GET, PUT } from "oks-page/api-saved-styles";\n',
  "app/admin/settings/themes/page.tsx":
    'export { default, metadata } from "oks-page/settings-themes-page";\n',
  "app/admin/themes/page.tsx": 'export { default, metadata } from "oks-page/themes-page";\n',
  "app/admin/themes/customise/page.tsx":
    'export { default, metadata } from "oks-page/themes-customise-page";\n',
  "app/admin/themes/[id]/preview/page.tsx":
    'export { default, metadata } from "oks-page/theme-preview-page";\n',
  "app/admin/themes/[id]/preview/frame/page.tsx":
    'export { default, metadata } from "oks-page/theme-preview-frame-page";\n',
  "app/admin/builder/frame/page.tsx":
    'export { default, metadata } from "oks-page/builder-frame-page";\n',
  "app/admin/site-parts/page.tsx":
    'export { default, metadata } from "oks-page/site-parts-page";\n',
  "app/admin/settings/site-editor/page.tsx":
    'export { default, metadata } from "oks-page/site-editor-page";\n',
  "app/admin/site-editor/preview/page.tsx":
    'export { default, metadata } from "oks-page/site-editor-preview";\n',
  "app/api/admin/themes/route.ts": 'export { GET, POST } from "oks-page/api-themes";\n',
  "app/api/admin/themes/[id]/route.ts": 'export { DELETE, GET, POST } from "oks-page/api-theme";\n',
  "app/api/admin/themes/[id]/layouts/route.ts":
    'export { GET, POST } from "oks-page/api-theme-layouts";\n',
  "app/api/admin/themes/[id]/layout/route.ts":
    'export { DELETE, GET, POST, PUT } from "oks-page/api-theme-layout";\n',
  "app/api/admin/themes/[id]/export/route.ts": 'export { GET } from "oks-page/api-theme-export";\n',
  "app/api/admin/sections/route.ts": 'export { GET, POST } from "oks-page/api-sections";\n',
  "app/api/admin/sections/[id]/route.ts":
    'export { DELETE, GET, PATCH, POST, PUT } from "oks-page/api-section";\n',
  "app/sitemap.xml/route.ts": 'export { GET } from "oks-page/sitemap-xml";\n',
  "app/robots.txt/route.ts": 'export { GET } from "oks-page/robots-txt";\n',
  "app/api/admin/settings/security/route.ts":
    'export { GET, PUT } from "oks-page/api-settings-security";\n',
  "app/api/csp-report/route.ts": 'export { POST } from "oks-page/api-csp-report";\n',
  "app/api/health/route.ts": 'export { GET, HEAD } from "oks-page/api-monitor-health";\n',
  "app/api/admin/licences/route.ts": 'export { GET, POST, DELETE } from "oks-page/api-licences";\n',
  "app/api/admin/menus/route.ts": 'export { GET, POST } from "oks-page/api-menus";\n',
  "app/api/admin/inbox/replies/route.ts":
    'export { GET, PATCH } from "oks-page/api-inbox-replies";\n',
  "app/api/admin/menus/[place]/route.ts":
    'export { GET, PUT, PATCH, DELETE } from "oks-page/api-menu";\n',
  "app/api/admin/taxonomies/[key]/route.ts": 'export { GET, POST } from "oks-page/api-taxonomy";\n',
  "app/api/admin/terms/[id]/route.ts": 'export { PATCH, DELETE } from "oks-page/api-term";\n',
  "app/uploads/[...key]/route.ts": 'export { GET } from "oks-page/api-uploads";\n',
  "app/api/setup/route.ts": 'export { POST } from "oks-page/api-setup";\n',
  "app/api/auth/[...all]/route.ts": 'export { GET, POST } from "oks-page/api-auth";\n',
};
