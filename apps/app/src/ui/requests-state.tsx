import {
  createContext,
  use,
  useCallback,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { explain } from "../data/errors";
import { openMeta, useNews, voteRequest, type Request, type RequestStatus } from "../data/meta";
import { useTask } from "./controls";

/** Which parts of the list someone opened or closed, and what a notice led them to at the time. */
export interface Folds {
  shown: string;
  parts: Partial<Record<RequestStatus, boolean>>;
}

interface Requests {
  /** Undefined until they have loaded. */
  requests: Request[] | undefined;
  busy: boolean;
  problem: string | null;
  folds: Folds;
  setFolds: Dispatch<SetStateAction<Folds>>;
  /** The request whose page was open last. */
  last: string | undefined;
  setLast: (id: string) => void;
  /** Loads them again, which also clears the number beside Meta. */
  reload: () => Promise<void>;
  /** As `reload`, for when a page opens. */
  load: () => void;
  vote: (request: Request) => void;
  /** For when a request's comments are on screen, so it is no longer marked in the list. */
  markRead: (id: string) => void;
  /** Runs an admin's change, then loads everything again. */
  change: (work: () => Promise<unknown>) => void;
}

const RequestsContext = createContext<Requests | null>(null);

/** What the pages of Meta share while one of them is open. */
export function RequestsProvider({ children }: { children: ReactNode }) {
  const { refresh } = useNews();
  const { busy, problem, setProblem, run } = useTask(explain);
  const [requests, setRequests] = useState<Request[]>();
  const [folds, setFolds] = useState<Folds>({ shown: "", parts: {} });
  const [last, setLast] = useState<string>();

  const reload = useCallback(async () => {
    const next = await openMeta();
    // What was new when Meta opened stays marked while it is open.
    setRequests((now) =>
      next.map((r) => ({ ...r, new: r.new || !!now?.some((n) => n.id === r.id && n.new) })),
    );
    void refresh();
  }, [refresh]);

  const load = useCallback(() => {
    reload().catch((error: unknown) => {
      setProblem(explain(error));
    });
  }, [reload, setProblem]);

  const markRead = useCallback((id: string) => {
    setRequests((now) => now?.map((r) => (r.id === id ? { ...r, new_comments: 0 } : r)));
  }, []);

  const value: Requests = {
    requests,
    busy,
    problem,
    folds,
    setFolds,
    last,
    setLast,
    reload,
    load,
    markRead,
    vote: ({ id, voted }) => {
      const show = (on: boolean) => {
        setRequests((now) =>
          now?.map((r) =>
            r.id === id && r.voted !== on ? { ...r, voted: on, votes: r.votes + (on ? 1 : -1) } : r,
          ),
        );
      };
      run(async () => {
        // Shown at once, and undone if it can't be saved.
        show(!voted);
        try {
          await voteRequest(id, !voted);
        } catch (error) {
          show(voted);
          await reload().catch(() => undefined);
          throw error;
        }
      });
    },
    change: (work) => {
      run(async () => {
        try {
          await work();
        } finally {
          // Also after a refusal, which means it changed somewhere else first.
          await reload();
        }
      });
    },
  };
  return <RequestsContext value={value}>{children}</RequestsContext>;
}

export function useRequests(): Requests {
  const value = use(RequestsContext);
  if (!value) throw new Error("useRequests needs a RequestsProvider");
  return value;
}
