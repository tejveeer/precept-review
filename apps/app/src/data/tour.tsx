import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname, useRouter } from "expo-router";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useAccount } from "./account";
import { useReviewDraft } from "./review-draft";
import { tourFor, type TourStep, type TourTargetName } from "./tour-steps";

/** Kept on this device from the end of sign-up until the tour is finished or skipped. */
const waiting = (userId: string) => `tour-${userId}`;

/** Has the tour start as soon as the app opens. */
export async function planTour(userId: string): Promise<void> {
  // Without storage there is no tour, which is no reason to stop anyone.
  await AsyncStorage.setItem(waiting(userId), "waiting").catch(() => undefined);
}

export interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Tour {
  /** How many steps there are. */
  length: number;
  /** Null when there is no tour. */
  step: TourStep | null;
  index: number;
  start: () => void;
  next: () => void;
  end: () => void;
  /** Where the current target is in the window. Null until it is there. */
  place: Place | null;
  report: (target: TourTargetName, place: Place) => void;
}

const TourContext = createContext<Tour | null>(null);

const same = (a: Place, b: Place) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** Leads someone through the tabs, one thing at a time. Moving to another tab moves the tour too. */
export function TourProvider({ children }: { children: ReactNode }) {
  const { userId, local } = useAccount();
  const steps = useMemo(() => tourFor(local), [local]);
  const { setDay, setAround } = useReviewDraft();
  const router = useRouter();
  const path = usePathname();
  const [index, setIndex] = useState<number | null>(null);
  const [found, setFound] = useState<{ target: string; place: Place } | null>(null);
  const wanted: TourStep | undefined = index === null ? undefined : steps[index];
  // It waits while another page is open, such as a request's.
  const step = wanted?.tab === path ? wanted : null;

  const show = useCallback(
    (to: number) => {
      const tab = steps[to]?.tab ?? "/record";
      setFound(null);
      setIndex(to);
      router.replace(tab);
    },
    [router, steps],
  );
  const start = useCallback(() => {
    setDay(null);
    setAround(null);
    show(0);
  }, [setDay, setAround, show]);

  useEffect(() => {
    let current = true;
    AsyncStorage.getItem(waiting(userId)).then(
      (value) => {
        if (current && value) start();
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
    // Only when the app opens or the person changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Someone who picks a tab themselves is shown what is there.
  const [at, setAt] = useState(path);
  if (path !== at) {
    setAt(path);
    const there = steps.findIndex((one) => one.tab === path);
    if (index !== null && there >= 0 && steps[index]?.tab !== path) {
      setFound(null);
      setIndex(there);
    }
  }

  const target = step?.target;
  const value = useMemo(
    (): Tour => ({
      length: steps.length,
      step,
      index: index ?? 0,
      start,
      next: () => {
        show((index ?? 0) + 1);
      },
      end: () => {
        setIndex(null);
        setFound(null);
        AsyncStorage.removeItem(waiting(userId)).catch(() => undefined);
      },
      place: found && found.target === target ? found.place : null,
      report: (name, place) => {
        setFound((now) =>
          now?.target === name && same(now.place, place) ? now : { target: name, place },
        );
      },
    }),
    [steps, step, index, start, show, found, target, userId],
  );
  return <TourContext value={value}>{children}</TourContext>;
}

export function useTour(): Tour {
  const value = use(TourContext);
  if (!value) throw new Error("useTour needs a TourProvider");
  return value;
}
