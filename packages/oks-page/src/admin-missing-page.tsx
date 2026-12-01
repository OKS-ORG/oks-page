// /admin/<anything that has no route file of its own>. Newer screens of the admin are answered here, so that a site
// installed earlier gets them with an update, without a new file; any other address gets the admin's own "page not found".
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ImportExportPage } from "./tools-import-page";

// No title here: each screen answered names itself, and "page not found" has its own.
export const metadata: Metadata = { robots: { index: false } };

export default async function AdminMissingPage(props: {
  params?: Promise<{ missing?: string[] }>;
}) {
  const path = (await props.params)?.missing?.join("/") ?? "";
  if (path === "tools/import") return <ImportExportPage />;
  notFound();
}
