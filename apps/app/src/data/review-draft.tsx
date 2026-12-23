import type { DayDraft, PlainDate } from "@precept-review/core";
import { createContext, use, useMemo, useState, type ReactNode } from "react";
import type { ReviewView } from "./review-view";

interface ReviewDraftValue {
  /** The day open on the Record tab. Null means today. */
  day: PlainDate | null;
  setDay: (day: PlainDate | null) => void;
  /** Any date in the week or month open on the Review tab. Null means the current one. */
  around: PlainDate | null;
  setAround: (date: PlainDate | null) => void;
  /** The view open on the Review tab. Null means the default one. */
  view: ReviewView | null;
  setView: (view: ReviewView | null) => void;
  draftFor: (day: PlainDate) => DayDraft;
  setDraft: (day: PlainDate, draft: DayDraft) => void;
}

const ReviewDraftContext = createContext<ReviewDraftValue | null>(null);

/** Sits above the tabs, so unsaved reviews survive moving between days and tabs. */
export function ReviewDraftProvider({ children }: { children: ReactNode }) {
  const [day, setDay] = useState<PlainDate | null>(null);
  const [around, setAround] = useState<PlainDate | null>(null);
  const [view, setView] = useState<ReviewView | null>(null);
  const [drafts, setDrafts] = useState<Readonly<Record<PlainDate, DayDraft>>>({});
  const value = useMemo(
    (): ReviewDraftValue => ({
      day,
      setDay,
      around,
      setAround,
      view,
      setView,
      draftFor: (d) => drafts[d] ?? {},
      setDraft: (d, draft) => {
        setDrafts((current) => {
          const others = Object.fromEntries(Object.entries(current).filter(([key]) => key !== d));
          return Object.keys(draft).length ? { ...others, [d]: draft } : others;
        });
      },
    }),
    [day, around, view, drafts],
  );
  return <ReviewDraftContext value={value}>{children}</ReviewDraftContext>;
}

export function useReviewDraft(): ReviewDraftValue {
  const value = use(ReviewDraftContext);
  if (!value) throw new Error("useReviewDraft needs a ReviewDraftProvider");
  return value;
}
