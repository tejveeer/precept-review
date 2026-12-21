import type { DayDraft, PlainDate } from "@precept-review/core";
import { createContext, use, useMemo, useState, type ReactNode } from "react";

interface ReviewDraftValue {
  /** The day open on the Day tab. Null means today. */
  day: PlainDate | null;
  setDay: (day: PlainDate | null) => void;
  /** Any date in the week open on the Week tab. Null means this week. */
  week: PlainDate | null;
  setWeek: (week: PlainDate | null) => void;
  draftFor: (day: PlainDate) => DayDraft;
  setDraft: (day: PlainDate, draft: DayDraft) => void;
}

const ReviewDraftContext = createContext<ReviewDraftValue | null>(null);

/** Sits above the tabs, so unsaved reviews survive moving between days and tabs. */
export function ReviewDraftProvider({ children }: { children: ReactNode }) {
  const [day, setDay] = useState<PlainDate | null>(null);
  const [week, setWeek] = useState<PlainDate | null>(null);
  const [drafts, setDrafts] = useState<Readonly<Record<PlainDate, DayDraft>>>({});
  const value = useMemo(
    (): ReviewDraftValue => ({
      day,
      setDay,
      week,
      setWeek,
      draftFor: (d) => drafts[d] ?? {},
      setDraft: (d, draft) => {
        setDrafts((current) => {
          const others = Object.fromEntries(Object.entries(current).filter(([key]) => key !== d));
          return Object.keys(draft).length ? { ...others, [d]: draft } : others;
        });
      },
    }),
    [day, week, drafts],
  );
  return <ReviewDraftContext value={value}>{children}</ReviewDraftContext>;
}

export function useReviewDraft(): ReviewDraftValue {
  const value = use(ReviewDraftContext);
  if (!value) throw new Error("useReviewDraft needs a ReviewDraftProvider");
  return value;
}
