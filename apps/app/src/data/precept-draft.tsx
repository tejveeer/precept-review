import { createContext, use, useMemo, useState, type ReactNode } from "react";

export interface PreceptText {
  title: string;
  boundary: string;
}

export type VersionDraft = { type: "remove" } | ({ type: "edit" } & PreceptText);

/** Unsaved work on the Precepts tab. */
export interface PreceptDraft {
  versions: Readonly<Record<string, VersionDraft>>;
  added: readonly ({ key: number } & PreceptText)[];
  /** Precept IDs as someone just moved them, until that is saved. Null when nothing was moved. */
  order: readonly string[] | null;
}

export const EMPTY_DRAFT: PreceptDraft = { versions: {}, added: [], order: null };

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
