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
