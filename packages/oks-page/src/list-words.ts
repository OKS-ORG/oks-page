// The short dates and counts of the lists of pages and posts (the Pages and Posts boards): "12 min ago",
// "Today, 09:12", "Yesterday", "24 Nov", "Edited 1 hour ago". Pure code. A time zone of undefined means the reader's own.
import { ago, dayAndTime, dayMonth } from "./dashboard-words";

const HOUR = 3_600_000;

const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );

/** The year, month and day of a moment in the zone. */
function parts(ms: number, timeZone: string | undefined) {
  const [day, month, year] = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    ...(timeZone ? { timeZone } : {}),
  })
    .format(ms)
    .split("/")
    .map(Number);
  return { year: year!, month: month!, day: day! };
}

/** "3 Oct", with the year when it is not this one. */
function date(ms: number, now: number, timeZone: string | undefined): string {
  const { year } = parts(ms, timeZone);
  const short = dayMonth(ms, timeZone);
  return year === parts(now, timeZone).year ? short : `${short} ${year}`;
}

/** When something last happened, as short as a list needs it. */
export function listWhen(then: number, now: number, timeZone: string | undefined): string {
  if (now - then < HOUR && now >= then) {
    const words = ago(then, now, timeZone);
    return words === "just now" ? "Just now" : words;
  }
  const a = parts(then, timeZone);
  const b = parts(now, timeZone);
  const days =
    (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / (24 * HOUR);
  if (days === 0) return dayAndTime(then, now, timeZone);
  if (days === 1) return "Yesterday";
  return date(then, now, timeZone);
}

export interface Dated {
  status: string;
  updatedAt: string;
  publishedAt: string | null;
  scheduledAt: string | null;
}

/** The moment a post's date column is about: when it goes live, when it went live, else when it was last changed. */
export function postMoment(entry: Dated): string {
  if (entry.status === "scheduled" && entry.scheduledAt) return entry.scheduledAt;
  if (entry.status === "published" && entry.publishedAt) return entry.publishedAt;
  return entry.updatedAt;
}

/** The words of a post's date column. */
export function postDate(entry: Dated, now: number, timeZone: string | undefined): string {
  const at = Date.parse(postMoment(entry));
  if (entry.status === "scheduled" && entry.scheduledAt) {
    const words = dayAndTime(at, now, timeZone);
    const { year } = parts(at, timeZone);
    return year === parts(now, timeZone).year ? words : words.replace(",", ` ${year},`);
  }
  if (entry.status === "published" && entry.publishedAt) return listWhen(at, now, timeZone);
  return `Edited ${ago(at, now, timeZone)}`;
}

/** The month a moment falls in, to filter a list by: "2026-11" and "November 2026". */
export function monthOf(iso: string, timeZone: string | undefined) {
  const { year, month } = parts(Date.parse(iso), timeZone);
  return {
    value: `${year}-${String(month).padStart(2, "0")}`,
    label: `${MONTHS[month - 1]} ${year}`,
  };
}

/** How far a time zone's clock is ahead of UTC at a moment, in milliseconds. */
function offsetAt(ms: number, timeZone: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    })
      .formatToParts(ms)
      .map((part) => [part.type, part.value]),
  );
  const shown = Date.UTC(
    Number(p["year"]),
    Number(p["month"]) - 1,
    Number(p["day"]),
    Number(p["hour"]),
    Number(p["minute"]),
    Number(p["second"]),
  );
  return shown - Math.floor(ms / 1000) * 1000;
}

/** The moment a month's first day begins in a time zone. */
function monthBegins(year: number, month: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, 1);
  return new Date(guess - offsetAt(guess - offsetAt(guess, timeZone), timeZone));
}

/** When a month ("2026-11", as monthOf gives it) begins and ends in a time zone; null for anything else. */
export function monthRange(value: string, timeZone: string): { from: Date; to: Date } | null {
  const found = /^(\d{4})-(\d{2})$/.exec(value);
  const year = Number(found?.[1]);
  const month = Number(found?.[2]);
  if (!found || month < 1 || month > 12) return null;
  return {
    from: monthBegins(year, month, timeZone),
    to: month === 12 ? monthBegins(year + 1, 1, timeZone) : monthBegins(year, month + 1, timeZone),
  };
}

/** "1 word", "1,240 words". */
export const wordsLine = (words: number): string =>
  `${words.toLocaleString("en")} ${words === 1 ? "word" : "words"}`;

/** "1 comment is waiting.", or "" when none is. */
export const waitingLine = (waiting: number): string =>
  waiting === 0 ? "" : waiting === 1 ? "1 comment is waiting." : `${waiting} comments are waiting.`;
