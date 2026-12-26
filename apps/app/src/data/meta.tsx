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

/** A request as one person sees it. Never says who upvoted it, and only tells admins who made it. */
export interface Request {
  id: string;
  kind: RequestKind;
  /** Its key point, in a few words. */
  headline: string;
  body: string;
  status: RequestStatus;
  votes: number;
  /** Whether this person made it. */
  mine: boolean;
  /** For admins: the email address of who made it. Null when a migration added it. */
  maker: string | null;
  /** Whether this person upvoted it. */
  voted: boolean;
  comments: number;
  /** How many of those others wrote since this person last opened its page. */
  new_comments: number;
  /** The ids of its images. */
  images: string[];
  /** Made public or completed since this person last opened Meta. */
  new: boolean;
  /** For admins, while in review: what the person wrote, if it was reworded. */
  original: string | null;
  /** For admins, while in review: why it was held back. */
  reason: string | null;
}

export interface RequestNotice extends Pick<Request, "id" | "kind" | "headline" | "mine"> {
  about: "completed" | "started" | "comment";
}

/** Says what part its writer has in the request, never who they are. */
export interface Comment {
  id: string;
  by: "developer" | "requestor" | "other";
  /** Whether this person wrote it. */
  mine: boolean;
  body: string;
  /** The ids of its images. */
  images: string[];
  created_at: string;
}

/** Where the check runs, for phones' own apps. */
const SITE = "https://precepts.me";

export const REQUEST_LIMIT = 300;
export const HEADLINE_LIMIT = 60;
export const COMMENT_LIMIT = 500;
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
export async function addRequest(
  kind: RequestKind,
  body: string,
  images: string[],
): Promise<boolean> {
  const request = await call<string>("add_request", { kind, body, images });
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

/** Oldest first. They are no longer new after this. */
export const loadComments = (request: string) => call<Comment[]>("request_comments", { request });

export const addComment = (request: string, body: string, images: string[]) =>
  call<null>("add_comment", { request, body, images });

interface News {
  /** Whether this account is an admin. */
  admin: boolean;
  /** Whether this account chooses the admins. */
  superadmin: boolean;
  /**
   * Requests that are new or completed since Meta was last opened, apart from completed ones in
   * `notices`, and new comments.
   */
  count: number;
  /** What happened to requests that this person made or upvoted, until they close the notice. */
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
  const { userId, local } = useAccount();
  const [loaded, setLoaded] = useState<{ userId: string; news: News }>();
  const asked = useRef(0);

  const refresh = useCallback(async () => {
    // Meta is for people who are signed in, and nothing is asked for anyone else.
    if (local) return;
    const turn = ++asked.current;
    // After a failure it is asked for again the next time someone comes back to the app.
    const news = await call<News>("meta_news", { every_kind: true }).catch(() => null);
    // Only the latest answer counts, so an old one can't bring back a cleared number.
    if (news && turn === asked.current) setLoaded({ userId, news });
  }, [userId, local]);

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
