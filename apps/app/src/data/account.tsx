import type { PreceptOperation } from "@precept-review/core";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import * as api from "./api";
import { explain } from "./errors";
import { forgetJournal, openWith } from "./journal";
import { useSession } from "./session";

type State =
  | { status: "loading" }
  | { status: "signed_out" }
  | { status: "failed"; message: string }
  /** Signed in, but this device doesn’t have the journal key yet. */
  | { status: "locked" }
  | { status: "ready"; userId: string; account: api.Account };

interface AccountContextValue {
  state: State;
  reload: () => Promise<void>;
  setTimeZone: (timeZone: string) => Promise<void>;
  changePrecepts: (operations: readonly PreceptOperation[]) => Promise<void>;
  reorderPrecepts: (preceptIds: readonly string[]) => Promise<void>;
  /** Opens a locked journal on this device. */
  unlock: (journalKey: string) => Promise<void>;
  /** Locks the journal with a new key, or makes it readable again for null. */
  setLock: (journalKey: string | null) => Promise<void>;
  eraseData: () => Promise<void>;
}

/** True until a precept exists, so someone who left part-way through comes back to it. */
export const needsFirstRun = (account: api.Account): boolean =>
  account.timeZone === null || account.versions.length === 0;

const AccountContext = createContext<AccountContextValue | null>(null);

/** Holds the signed-in user's data. Everything is dropped as soon as the user changes. */
export function AccountProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const userId = session === undefined ? undefined : (session?.user.id ?? null);
  const [loaded, setLoaded] = useState<{ userId: string; state: State }>();
  const latest = useRef(userId);

  const reload = useCallback(async () => {
    if (!userId) return;
    let state: State;
    try {
      const account = await api.loadAccount(userId);
      state = account.needsKey ? { status: "locked" } : { status: "ready", userId, account };
    } catch (error) {
      state = { status: "failed", message: explain(error) };
    }
    if (latest.current !== userId) return;
    // A refresh that fails keeps what is on screen, so nothing being typed is lost.
    setLoaded((current) =>
      state.status === "failed" && current?.userId === userId && current.state.status === "ready"
        ? current
        : { userId, state },
    );
  }, [userId]);

  useEffect(() => {
    latest.current = userId;
    void reload();
  }, [userId, reload]);

  // Coming back to the app picks up changes from other devices, and a new day.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void reload();
    });
    return () => {
      subscription.remove();
    };
  }, [reload]);

  const value = useMemo((): AccountContextValue => {
    let state: State = { status: "loading" };
    if (userId === null) state = { status: "signed_out" };
    else if (loaded && loaded.userId === userId) state = loaded.state;
    return {
      state,
      reload,
      setTimeZone: async (timeZone) => {
        if (!userId) return;
        await api.saveTimeZone(userId, timeZone);
        await reload();
      },
      changePrecepts: async (operations) => {
        if (state.status !== "ready") return;
        try {
          await api.changePrecepts(operations, state.account.versions);
        } finally {
          // Also after a refusal, so the user sees what it conflicted with.
          await reload();
        }
      },
      unlock: async (journalKey) => {
        if (!userId) return;
        await api.tryJournalKey(journalKey, userId);
        await reload();
      },
      setLock: async (journalKey) => {
        if (!userId || state.status !== "ready") return;
        try {
          const next = journalKey === null ? null : await openWith(journalKey, userId);
          await api.setJournalLock(next, state.account.lock);
        } finally {
          await reload();
        }
      },
      eraseData: async () => {
        try {
          await api.eraseMyData();
          await forgetJournal();
        } finally {
          await reload();
        }
      },
      reorderPrecepts: async (preceptIds) => {
        try {
          await api.reorderPrecepts(preceptIds);
        } finally {
          await reload();
        }
      },
    };
  }, [userId, loaded, reload]);
  return <AccountContext value={value}>{children}</AccountContext>;
}

export function useAccountState(): AccountContextValue {
  const value = use(AccountContext);
  if (!value) throw new Error("useAccountState needs an AccountProvider");
  return value;
}

/** For screens shown only when the account is loaded. */
export function useAccount() {
  const { state, ...actions } = useAccountState();
  if (state.status !== "ready") throw new Error("The account is not loaded");
  return { userId: state.userId, ...state.account, ...actions };
}
