// An old admin address that forwards to the screen's new one (step 303 gave Inbox, Insights and Themes their own).
// Sites made before keep their old route files, which now land here.
import type { Metadata } from "next";
import { redirect } from "next/navigation";

type Query = Record<string, string | string[] | undefined>;

export const FORWARD_METADATA: Metadata = { robots: { index: false } };

/** A page that sends its visitor to `to`, with the same query. */
export function forwardPage(to: string) {
  return async function Forward({ searchParams }: { searchParams: Promise<Query> }) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(await searchParams))
      for (const one of Array.isArray(value) ? value : value === undefined ? [] : [value])
        query.append(key, one);
    const text = query.toString();
    redirect(text ? `${to}?${text}` : to);
  };
}
