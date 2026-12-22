import type { PlainDate } from "./dates";
import type { Assessment, PreceptVersion } from "./model";

type Span = Pick<PreceptVersion, "effectiveFrom" | "retiredOn">;

/** Removed on the day it was added, before any review, so it never applied to any day. Hidden everywhere. */
export const isCancelled = (v: Span): boolean =>
  v.effectiveFrom !== null && v.retiredOn !== null && v.retiredOn <= v.effectiveFrom;

export const appliesOn = (v: Span, date: PlainDate): boolean =>
  (v.effectiveFrom === null || v.effectiveFrom <= date) &&
  (v.retiredOn === null || v.retiredOn > date);

/** The user's order. */
export const inOrder = (versions: readonly PreceptVersion[]): PreceptVersion[] =>
  [...versions].sort((a, b) => a.position - b.position || a.preceptId.localeCompare(b.preceptId));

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

/** The precepts on the person's list now. */
export const currentVersions = (versions: readonly PreceptVersion[]): PreceptVersion[] =>
  inOrder(versions.filter((v) => v.retiredOn === null));

/** Precept IDs in the order shown by the Precepts list. */
export const currentPreceptIds = (versions: readonly PreceptVersion[]): string[] =>
  currentVersions(versions).map((v) => v.preceptId);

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
