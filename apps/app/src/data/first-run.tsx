import {
  EIGHT_PRECEPTS,
  FIVE_PRECEPTS,
  planChanges,
  todayIn,
  type ChangePlan,
} from "@precept-review/core";
import { createContext, use, useMemo, useState, type ReactNode } from "react";
import { useAccount } from "./account";
import type { PreceptText } from "./precept-draft";

/** Where someone can start from. Custom starts with nothing. */
export const STARTS = {
  five: { name: "Five precepts", precepts: FIVE_PRECEPTS },
  eight: { name: "Eight precepts", precepts: EIGHT_PRECEPTS },
  custom: { name: "Custom", precepts: [] },
} as const;
export type StartName = keyof typeof STARTS;
export const START_NAMES = ["five", "eight", "custom"] as const;

export interface StartingPrecept {
  /** The suggested title, or a number for one the person added. */
  key: string;
  text: PreceptText;
  removed: boolean;
}

interface Choices {
  start: StartName | null;
  /** Belong to a precept, not to a list, so trying another start and coming back loses nothing. */
  changed: Readonly<Record<string, Omit<StartingPrecept, "key">>>;
  added: readonly { key: string; start: StartName }[];
  /** Keys in the order someone dragged them into. */
  order: Readonly<Partial<Record<StartName, readonly string[]>>>;
  timeZone: string | null;
  journalKey: string | null;
}

interface FirstRun {
  start: StartName | null;
  setStart: (start: StartName) => void;
  /** In the person's order. */
  precepts: readonly StartingPrecept[];
  /** The same ones in the order they came in, which moving them never changes. */
  arrived: readonly StartingPrecept[];
  reorder: (keys: readonly string[]) => void;
  change: (precept: StartingPrecept) => void;
  /** Adds an empty one and returns its key. */
  add: () => string;
  /** Null until it is chosen. */
  timeZone: string | null;
  setTimeZone: (zone: string | null) => void;
  /** What to lock the journal with, or null to leave it readable. Kept only until the end. */
  journalKey: string | null;
  setJournalKey: (key: string | null) => void;
  /** What saving would write, or what has to be settled first. */
  plan: () => ChangePlan;
}

const FirstRunContext = createContext<FirstRun | null>(null);

/** What someone has chosen so far. Nothing is saved until they confirm it all. */
export function FirstRunProvider({ children }: { children: ReactNode }) {
  const account = useAccount();
  const [choices, setChoices] = useState<Choices>({
    start: null,
    changed: {},
    added: [],
    order: {},
    timeZone: account.timeZone,
    journalKey: null,
  });
  const { versions } = account;
  const value = useMemo((): FirstRun => {
    const { start, changed, added, order, timeZone, journalKey } = choices;
    const update = (next: Partial<Choices>) => {
      setChoices((current) => ({ ...current, ...next }));
    };
    const keys = start
      ? [
          ...STARTS[start].precepts.map(({ title }) => title),
          ...added.filter((one) => one.start === start).map((one) => one.key),
        ]
      : [];
    const arrived = keys.map((key) => ({
      key,
      ...(changed[key] ?? { text: { title: key, boundary: "" }, removed: false }),
    }));
    const wanted = (start && order[start]) ?? [];
    // What was added since the last move stays at the end.
    const place = (key: string) => (wanted.includes(key) ? wanted.indexOf(key) : wanted.length);
    const precepts = [...arrived].sort((a, b) => place(a.key) - place(b.key));
    return {
      start,
      setStart: (next) => {
        update({ start: next });
      },
      precepts,
      arrived,
      reorder: (next) => {
        if (start) update({ order: { ...order, [start]: next } });
      },
      change: ({ key, ...rest }) => {
        setChoices((current) => ({ ...current, changed: { ...current.changed, [key]: rest } }));
      },
      add: () => {
        const key = String(added.length + 1);
        if (start)
          update({
            added: [...added, { key, start }],
            changed: { ...changed, [key]: { text: { title: "", boundary: "" }, removed: false } },
          });
        return key;
      },
      timeZone,
      setTimeZone: (next) => {
        update({ timeZone: next });
      },
      journalKey,
      setJournalKey: (next) => {
        update({ journalKey: next });
      },
      plan: () =>
        planChanges({
          versions,
          assessments: [],
          today: todayIn(timeZone ?? "UTC"),
          edits: precepts
            .filter((precept) => !precept.removed)
            .map(({ text }) => ({ type: "add", ...text })),
        }),
    };
  }, [choices, versions]);
  return <FirstRunContext value={value}>{children}</FirstRunContext>;
}

export function useFirstRun(): FirstRun {
  const value = use(FirstRunContext);
  if (!value) throw new Error("useFirstRun needs a FirstRunProvider");
  return value;
}
