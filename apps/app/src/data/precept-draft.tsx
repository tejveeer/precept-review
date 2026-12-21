import type { PlainDate } from "@precept-review/core";
import { createContext, use, useMemo, useState, type ReactNode } from "react";

export interface PreceptText {
  title: string;
  boundary: string;
}

export type VersionDraft =
  { type: "remove" } | ({ type: "edit"; wordingOnly: boolean } & PreceptText);

/** Unsaved work on the Precepts tab. */
export interface PreceptDraft {
  versions: Readonly<Record<string, VersionDraft>>;
  added: readonly ({ key: number } & PreceptText)[];
  /** Null until the user picks a date. */
  applyFrom: PlainDate | null;
  /** Precept IDs while reordering, otherwise null. */
  order: readonly string[] | null;
}

export const EMPTY_DRAFT: PreceptDraft = { versions: {}, added: [], applyFrom: null, order: null };

interface PreceptDraftValue {
  draft: PreceptDraft;
  update: (change: Partial<PreceptDraft>) => void;
}

const PreceptDraftContext = createContext<PreceptDraftValue | null>(null);

/** Sits above the tabs, so unsaved work survives moving between them. */
export function PreceptDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const value = useMemo(
    () => ({
      draft,
      update: (change: Partial<PreceptDraft>) => {
        setDraft((current) => ({ ...current, ...change }));
      },
    }),
    [draft],
  );
  return <PreceptDraftContext value={value}>{children}</PreceptDraftContext>;
}

export function usePreceptDraft(): PreceptDraftValue {
  const value = use(PreceptDraftContext);
  if (!value) throw new Error("usePreceptDraft needs a PreceptDraftProvider");
  return value;
}
