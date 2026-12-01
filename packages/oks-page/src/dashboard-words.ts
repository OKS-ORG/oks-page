// The words and numbers of the dashboard: the greeting, "2 days ago", "Yesterday, 03:00", "4.8 GB used" and the chart's
// line. Pure code. A time zone of undefined means the reader's own.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const part = (ms: number, timeZone: string | undefined, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...options, ...(timeZone ? { timeZone } : {}) }).format(ms);

export function greeting(now: number, timeZone: string | undefined): string {
  const hour = Number(part(now, timeZone, { hour: "numeric", hourCycle: "h23" }));
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

const NUMBERS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

/** The line under the greeting. */
export function summaryLine(needs: number): string {
  if (needs === 0) return "Everything is running well.";
  const count = NUMBERS[needs - 1] ?? String(needs);
  return `${count} ${needs === 1 ? "thing needs" : "things need"} you today.`;
}

/** The calendar day of a moment, as a number that goes up by one at each midnight of the zone. */
function dayNumber(ms: number, timeZone: string | undefined): number {
  const [d, m, y] = part(ms, timeZone, { day: "2-digit", month: "2-digit", year: "numeric" })
    .split("/")
    .map(Number);
  return Date.UTC(y!, m! - 1, d!) / DAY;
}

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** "3 Oct". The month's name comes from our own list: a server and a browser do not all write it the same. */
export function dayMonth(ms: number, timeZone: string | undefined): string {
  const [day, month] = part(ms, timeZone, { day: "numeric", month: "numeric" })
    .split("/")
    .map(Number);
  return `${day} ${MONTHS[month! - 1]}`;
}

/** How long ago something happened: "just now", "12 min ago", "1 hour ago", "yesterday", "5 days ago", "3 Oct". */
export function ago(then: number, now: number, timeZone: string | undefined): string {
  const passed = Math.max(now - then, 0);
  if (passed < MINUTE) return "just now";
  if (passed < HOUR) return `${Math.floor(passed / MINUTE)} min ago`;
  const days = dayNumber(now, timeZone) - dayNumber(then, timeZone);
  if (days <= 0 || passed < 12 * HOUR) {
    const hours = Math.floor(passed / HOUR);
    return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  }
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return dayMonth(then, timeZone);
}

/** A day and a clock time: "Today, 03:00", "Yesterday, 03:00", "Tomorrow, 03:00", "3 Oct, 03:00". */
export function dayAndTime(at: number, now: number, timeZone: string | undefined): string {
  const away = dayNumber(at, timeZone) - dayNumber(now, timeZone);
  const day =
    away === 0
      ? "Today"
      : away === -1
        ? "Yesterday"
        : away === 1
          ? "Tomorrow"
          : dayMonth(at, timeZone);
  return `${day}, ${part(at, timeZone, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;
}

const several = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The line under the count of pages or posts: "9 published, 3 drafts", or what is scheduled next. */
export function countLine(
  published: number,
  drafts: number,
  scheduled = 0,
  next: number | null = null,
  now = 0,
  timeZone: string | undefined = undefined,
): string {
  if (scheduled > 0)
    return next === null
      ? `${scheduled} scheduled`
      : `${scheduled} scheduled, next ${dayAndTime(next, now, timeZone).toLowerCase()}`;
  const parts = [
    published > 0 ? `${published} published` : "",
    drafts > 0 ? several(drafts, "draft") : "",
  ].filter(Boolean);
  return parts.join(", ") || "None yet";
}
