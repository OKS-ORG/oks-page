// The words of the Comments screen: when a comment was sent ("Today, 08:14", "Yesterday, 19:02", "26 Nov, 10:00") and
// why one waits. Pure code. A time zone of undefined means the reader's own.
import type { CommentHold } from "@oks-page/core";
import { dayAndTime } from "./dashboard-words";

const year = (ms: number, timeZone: string | undefined) =>
  new Intl.DateTimeFormat("en-GB", { year: "numeric", ...(timeZone ? { timeZone } : {}) }).format(
    ms,
  );

/** The day and the time; the year too when it is not this one. */
export function whenSent(then: number, now: number, timeZone: string | undefined): string {
  const words = dayAndTime(then, now, timeZone);
  const sentIn = year(then, timeZone);
  return sentIn === year(now, timeZone) ? words : words.replace(",", ` ${sentIn},`);
}

/** Why a waiting comment waits, by the rule the site has now (Settings, Writing). */
export function whyHeld(hold: CommentHold, links: number): string {
  if (links > 2)
    return `It waits because it has ${links} links: a comment with more than two always waits.`;
  if (hold === "all")
    return "It waits because “Hold every comment for review” is on (Settings, Writing).";
  if (hold === "links" && links >= 2)
    return `It waits because it has ${links} links (Settings, Writing).`;
  return "It waits for your review.";
}
