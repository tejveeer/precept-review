import type { DeviceJournal, PreceptOperation } from "@precept-review/core";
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
import { AppState, Platform } from "react-native";
import * as api from "./api";
import { DEVICE_USER, deviceStore, eraseDeviceJournal, loadDeviceJournal } from "./device-journal";
import { explain } from "./errors";
import { openWith } from "./journal";
import type { JournalStore } from "./journal-store";
import { useSession } from "./session";

type State =
  | { status: "loading" }
  /** Not signed in, and with no journal on this device. */
  | { status: "signed_out" }
  | { status: "failed"; message: string }
  /** Signed in, but this device doesn’t have the journal key yet. */
  | { status: "locked" }
  | {
      status: "ready";
      /** Not signed in: the journal is only on this device. */
      local: boolean;
      userId: string;
      account: api.Account;
      /** Signed in, with a journal still on this device that could move to the account. */
      waiting: DeviceJournal | null;
    };

interface AccountContextValue {
  state: State;
  /** Where the journal is kept. */
  store: JournalStore;
  reload: () => Promise<void>;
  /** Starts a journal on this device, without signing in. */
  startHere: () => void;
  /** Moves the journal on this device to the account, first locking an empty account if asked to. */
  moveJournal: (journalKey: string | null) => Promise<void>;
  /** Erases the journal on this device, and keeps the account's. */
  dropDeviceJournal: () => Promise<void>;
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

/** Someone who reloads the page during the first run is still in it. */
const inFirstRun = () => Platform.OS === "web" && window.location.pathname.startsWith("/welcome");

async function loadState(userId: string | null, begun: boolean): Promise<State> {
  const device = await loadDeviceJournal();
  if (userId !== null) {
    const account = await api.loadAccount(userId);
    return account.needsKey
      ? { status: "locked" }
      : { status: "ready", local: false, userId, account, waiting: device };
  }
  if (!device && !begun) return { status: "signed_out" };
  return {
    status: "ready",
    local: true,
    userId: DEVICE_USER,
    account: {
      timeZone: device?.timeZone ?? null,
      versions: [...(device?.versions ?? [])],
      lock: null,
      needsKey: false,
    },
    waiting: null,
  };
}

/**
 * Holds the data of whoever is signed in, or of the journal on this device when nobody is. All of it
 * is dropped as soon as that changes.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const userId = session === undefined ? undefined : (session?.user.id ?? null);
  const [loaded, setLoaded] = useState<{ userId: string | null; state: State }>();
  const latest = useRef(userId);
  const begun = useRef(inFirstRun());
  const store = useMemo(() => (userId ? api.accountStore(userId) : deviceStore), [userId]);

  const reload = useCallback(async () => {
    if (userId === undefined) return;
    let state: State;
    try {
      state = await loadState(userId, begun.current);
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
    // Signing out later leads back to the landing page, not into a new journal.
    if (userId) begun.current = false;
    void reload();
  }, [userId, reload]);

  // Coming back to the app picks up changes from other devices and windows, and a new day.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void reload();
    });
    return () => {
      subscription.remove();
    };
  }, [reload]);

  const value = useMemo((): AccountContextValue => {
    const state: State =
      userId !== undefined && loaded?.userId === userId ? loaded.state : { status: "loading" };
    /** Loads everything again, also after a refusal, so the user sees what it conflicted with. */
    const thenReload = async (work: () => Promise<void>) => {
      try {
        await work();
      } finally {
        await reload();
      }
    };
    return {
      state,
      store,
      reload,
      startHere: () => {
        begun.current = true;
        void reload();
      },
      setTimeZone: async (timeZone) => {
        await store.saveTimeZone(timeZone);
        await reload();
      },
      changePrecepts: async (operations) => {
        if (state.status !== "ready") return;
        const { versions } = state.account;
        await thenReload(() => store.changePrecepts(operations, versions));
      },
      reorderPrecepts: (preceptIds) => thenReload(() => store.reorderPrecepts(preceptIds)),
      unlock: async (journalKey) => {
        if (!userId) return;
        await api.tryJournalKey(journalKey, userId);
        await reload();
      },
      setLock: async (journalKey) => {
        if (!userId || state.status !== "ready") return;
        const { lock } = state.account;
        await thenReload(async () => {
          await api.setJournalLock(
            journalKey === null ? null : await openWith(journalKey, userId),
            lock,
          );
        });
      },
      moveJournal: async (journalKey) => {
        if (!userId || state.status !== "ready" || !state.waiting) return;
        const { account, waiting } = state;
        await thenReload(async () => {
          if (account.timeZone === null) await store.saveTimeZone(waiting.timeZone);
          // Before anything arrives, so that nothing is ever stored readable. A lock on an account
          // with nothing in it is left over from an earlier try, whose key may be gone.
          if (account.versions.length === 0 && (journalKey !== null || account.lock !== null))
            await api.setJournalLock(
              journalKey === null ? null : await openWith(journalKey, userId),
              account.lock,
            );
          // Read again, because another window may have added to it.
          await api.addDeviceJournal((await loadDeviceJournal()) ?? waiting);
          // Only now is it safe in the account.
          await eraseDeviceJournal();
        });
      },
      dropDeviceJournal: () => thenReload(eraseDeviceJournal),
      eraseData: () =>
        thenReload(async () => {
          await store.erase();
          // On this device, starting over leads back to the first run.
          begun.current = userId === null;
        }),
    };
  }, [userId, store, loaded, reload]);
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
  return { userId: state.userId, local: state.local, ...state.account, ...actions };
}
