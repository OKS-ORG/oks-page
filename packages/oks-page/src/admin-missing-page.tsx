// /admin/<anything the admin does not have>: answered with the admin's own "page not found".
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function AdminMissingPage(): never {
  notFound();
}
