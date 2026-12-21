import type { PlainDate } from "./dates";
import type { Assessment, PreceptVersion } from "./model";

type Span = Pick<PreceptVersion, "effectiveFrom" | "retiredOn">;

/** Cancelled before it began, so it never applied to any day. Hidden everywhere. */
export const isCancelled = (v: Span): boolean =>
  v.effectiveFrom !== null && v.retiredOn !== null && v.retiredOn <= v.effectiveFrom;

export const appliesOn = (v: Span, date: PlainDate): boolean =>
  (v.effectiveFrom === null || v.effectiveFrom <= date) &&
  (v.retiredOn === null || v.retiredOn > date);

/** Whether two versions both apply on at least one day. */
export const overlaps = (a: Span, b: Span): boolean =>
  !isCancelled(a) &&
  !isCancelled(b) &&
  (a.effectiveFrom === null || b.retiredOn === null || a.effectiveFrom < b.retiredOn) &&
  (b.effectiveFrom === null || a.retiredOn === null || b.effectiveFrom < a.retiredOn);

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The user's order, then oldest version first. */
export const inOrder = (versions: readonly PreceptVersion[]): PreceptVersion[] =>
  [...versions].sort(
    (a, b) =>
      a.position - b.position ||
      compare(a.preceptId, b.preceptId) ||
      compare(a.effectiveFrom ?? "", b.effectiveFrom ?? ""),
  );

/** Versions to review on a day: those that apply, plus any already assessed that day. */
export function versionsForDay(
  versions: readonly PreceptVersion[],
  assessments: readonly Assessment[],
  date: PlainDate,
): PreceptVersion[] {
  const assessed = new Set(assessments.filter((a) => a.date === date).map((a) => a.versionId));
  return inOrder(
    versions.filter((v) => !isCancelled(v) && (appliesOn(v, date) || assessed.has(v.id))),
  );
}

/** Versions for the Precepts list: in effect now or starting later, including those due to end. */
export const currentVersions = (
  versions: readonly PreceptVersion[],
  today: PlainDate,
): PreceptVersion[] =>
  inOrder(versions.filter((v) => !isCancelled(v) && (v.retiredOn === null || v.retiredOn > today)));

/** Precept IDs in the order shown by the Precepts list, once each. */
export const currentPreceptIds = (
  versions: readonly PreceptVersion[],
  today: PlainDate,
): string[] => [...new Set(currentVersions(versions, today).map((v) => v.preceptId))];

/** Moves one item. Positions outside the list are clamped to its ends. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item === undefined) return next;
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item);
  return next;
}

/** False if precepts were added or removed elsewhere since the user began reordering. */
export function isOrderCurrent(order: readonly string[], currentIds: readonly string[]): boolean {
  const ids = new Set(order);
  return (
    ids.size === order.length &&
    order.length === currentIds.length &&
    currentIds.every((id) => ids.has(id))
  );
}
