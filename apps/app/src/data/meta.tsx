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
import { useAccount } from "./account";
import { supabase } from "./supabase";

export type RequestKind = "bug" | "feature" | "other";
export type RequestStatus = "review" | "in_progress" | "requested" | "completed";

/** A request as one person sees it. Never says who else made or upvoted it. */
export interface Request {
  id: string;
  kind: RequestKind;
  body: string;
  status: RequestStatus;
  votes: number;
  /** Whether this person made it. */
  mine: boolean;
  /** Whether this person upvoted it. */
  voted: boolean;
  /** Completed since this person last opened Meta. */
  new: boolean;
  /** For admins, while in review: what the person wrote, if it was reworded. */
  original: string | null;
  /** For admins, while in review: why it was held back. */
  reason: string | null;
}

export type RequestNotice = Pick<Request, "id" | "kind" | "body" | "mine">;

/** Where the check runs, for phones' own apps. */
const SITE = "https://precepts.me";

export const REQUEST_LIMIT = 300;
export const KIND: Record<RequestKind, string> = { bug: "Bug", feature: "Feature", other: "Other" };
/** What completing one means. */
export const OUTCOME: Record<RequestKind, string> = {
  bug: "fixed",
  feature: "added",
  other: "completed",
};

/** Every request, in the order to show them. Also clears the number beside Meta. */
export const openMeta = () => call<Request[]>("open_meta");

/**
 * Saves a request, then has it checked and reworded by apps/app/worker. Says whether it is public.
 * If the check doesn't happen, the request waits for an admin.
 */
export async function addRequest(kind: RequestKind, body: string): Promise<boolean> {
  const request = await call<string>("add_request", { kind, body });
  try {
    const { data } = await supabase.auth.getSession();
    const answer = await fetch(`${Platform.OS === "web" ? "" : SITE}/api/check-request`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ request }),
    });
    return ((await answer.json()) as { published?: unknown }).published === true;
  } catch {
    return false;
  }
}

export const voteRequest = (request: string, wanted: boolean) =>
  call<null>("vote_request", { request, wanted });

interface News {
  /** Whether this account is an admin. */
  admin: boolean;
  /** Whether this account chooses the admins. */
  superadmin: boolean;
  /** Completed since Meta was last opened, apart from those in `notices`. */
  count: number;
  /** Completed requests that this person made or upvoted, until they close the notice. */
  notices: RequestNotice[];
}

const NONE: News = { admin: false, superadmin: false, count: 0, notices: [] };

interface NewsContextValue extends News {
  refresh: () => Promise<void>;
  closeNotices: () => void;
}

const NewsContext = createContext<NewsContextValue | null>(null);

/** What changed in the app. It is only extra, so when it can't load, nothing is said about it. */
export function NewsProvider({ children }: { children: ReactNode }) {
  const { userId } = useAccount();
  const [loaded, setLoaded] = useState<{ userId: string; news: News }>();
  const asked = useRef(0);

  const refresh = useCallback(async () => {
    const turn = ++asked.current;
    // After a failure it is asked for again the next time someone comes back to the app.
    const news = await call<News>("meta_news").catch(() => null);
    // Only the latest answer counts, so an old one can't bring back a cleared number.
    if (news && turn === asked.current) setLoaded({ userId, news });
  }, [userId]);

  useEffect(() => {
    void refresh();
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") void refresh();
    });
    return () => {
      subscription.remove();
    };
  }, [refresh]);

  const value = useMemo((): NewsContextValue => {
    const news = loaded?.userId === userId ? loaded.news : NONE;
    return {
      ...news,
      refresh,
      closeNotices: () => {
        setLoaded({ userId, news: { ...news, notices: [] } });
        // If this fails, the notice simply comes back later.
        void call("close_notices", { requests: news.notices.map((n) => n.id) })
          .catch(() => undefined)
          .then(refresh);
      },
    };
  }, [loaded, userId, refresh]);
  return <NewsContext value={value}>{children}</NewsContext>;
}

export function useNews(): NewsContextValue {
  const value = use(NewsContext);
  if (!value) throw new Error("useNews needs a NewsProvider");
  return value;
}

async function call<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const answer = await supabase.rpc(name, args);
  if (answer.error) throw answer.error;
  return answer.data as T;
}
