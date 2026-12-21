import type { PlainDate } from "@precept-review/core";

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
