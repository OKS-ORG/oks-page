// /admin/settings/site-editor: the old Site editor's address (step 345). Everything it did is in Site parts now, so the
// address opens Site parts at the same part: ?layout=parts/header becomes /admin/site-parts?key=parts/header.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Site parts", robots: { index: false } };

export default async function SiteEditorPage({
  searchParams,
}: {
  searchParams: Promise<{ layout?: string }>;
}) {
  await connection();
  const { layout } = await searchParams;
  redirect(
    typeof layout === "string" && /^(parts|templates|sections)\/[A-Za-z0-9-]+$/.test(layout)
      ? `/admin/site-parts?key=${encodeURIComponent(layout)}`
      : "/admin/site-parts",
  );
}
