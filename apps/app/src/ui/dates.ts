import { addDays, type PlainDate } from "@precept-review/core";

/** "Mon, Dec 21", with the year when it is not this year. */
export function shortDate(date: PlainDate, today: PlainDate): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  }).format(new Date(`${date}T12:00:00Z`));
}

/** "Dec 21", with the year when it is not this year. */
export function monthDay(date: PlainDate, today: PlainDate): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  }).format(new Date(`${date}T12:00:00Z`));
}

/** "Today, Dec 21", "Yesterday, Dec 20" or "Saturday, December 19". */
export function dayHeading(date: PlainDate, today: PlainDate): string {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", ...options }).format(
      new Date(`${date}T12:00:00Z`),
    );
  const short = format({ month: "short", day: "numeric" });
  if (date === today) return `Today, ${short}`;
  if (date === addDays(today, -1)) return `Yesterday, ${short}`;
  return format({
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });
}

/** "Dec 21 to 27" or "Dec 28 to Jan 3", with years when they differ from this year. */
export function weekRange(monday: PlainDate, today: PlainDate): string {
  const sunday = addDays(monday, 6);
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7);
  const end = sameMonth ? String(Number(sunday.slice(8))) : monthDay(sunday, today);
  return `${monthDay(monday, today)} to ${end}`;
}

/** "December", with the year when it is not this year. */
export const monthName = (date: PlainDate, today: PlainDate): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    month: "long",
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  }).format(new Date(`${date}T12:00:00Z`));

/** "Mo" and "21", short enough for a narrow phone. */
export function dayColumn(date: PlainDate): { weekday: string; day: string } {
  const at = new Date(`${date}T12:00:00Z`);
  return {
    weekday: new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", weekday: "short" })
      .format(at)
      .slice(0, 2),
    day: String(at.getUTCDate()),
  };
}

/** "Dec", for a column of a table. */
export const monthColumn = (date: PlainDate): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", month: "short" })
    .format(new Date(`${date}T12:00:00Z`))
    .replace(".", "")
    .slice(0, 3);
