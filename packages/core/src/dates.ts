/** A calendar date as `YYYY-MM-DD`, with no time or zone. Strings sort in date order. */
export type PlainDate = string;

const DAY_MS = 86_400_000;

const toUtc = (date: PlainDate): number => {
  const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) ?? [];
  const ms = Date.UTC(Number(y), Number(m) - 1, Number(d));
  if (Number.isNaN(ms) || fromUtc(ms) !== date) throw new RangeError(`Not a date: ${date}`);
  return ms;
};

const fromUtc = (ms: number): PlainDate => new Date(ms).toISOString().slice(0, 10);

export function isPlainDate(value: string): boolean {
  try {
    toUtc(value);
    return true;
  } catch {
    return false;
  }
}

export const addDays = (date: PlainDate, days: number): PlainDate =>
  fromUtc(toUtc(date) + days * DAY_MS);

/** The Monday on or before a date. */
export const weekStart = (date: PlainDate): PlainDate =>
  addDays(date, -((new Date(toUtc(date)).getUTCDay() + 6) % 7));

/** The seven dates of the Monday-to-Sunday week that contains a date. */
export function weekDates(date: PlainDate): PlainDate[] {
  const start = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export const monthStart = (date: PlainDate): PlainDate => `${date.slice(0, 7)}-01`;

/** Every date of the calendar month that contains a date. */
export function monthDates(date: PlainDate): PlainDate[] {
  const start = monthStart(date);
  return Array.from({ length: 31 }, (_, i) => addDays(start, i)).filter(
    (day) => monthStart(day) === start,
  );
}

export function isTimeZone(value: string): boolean {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The calendar date in a time zone at a given moment. Throws if the zone is unknown. */
export function todayIn(timeZone: string, now: Date = new Date()): PlainDate {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Reviews cannot be opened for days that have not arrived. */
export const isFutureDay = (date: PlainDate, today: PlainDate): boolean => date > today;
export const isFutureWeek = (date: PlainDate, today: PlainDate): boolean =>
  weekStart(date) > weekStart(today);
