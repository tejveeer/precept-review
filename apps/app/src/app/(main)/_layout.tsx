import { Link, Redirect, Slot, usePathname, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAccount } from "../../data/account";
import { NewsProvider, useNews } from "../../data/meta";
import { PreceptDraftProvider } from "../../data/precept-draft";
import { ReviewDraftProvider } from "../../data/review-draft";
import { TourProvider } from "../../data/tour";
import { Text } from "../../ui/controls";
import { COLUMN, useLayout } from "../../ui/layout";
import { PersonalNews } from "../../ui/news";
import { FONT, useTheme } from "../../ui/theme";
import { Tour } from "../../ui/tour";

const TABS = [
  { href: "/record", label: "Record" },
  { href: "/review", label: "Review" },
  { href: "/precepts", label: "Precepts" },
  { href: "/settings", label: "Settings" },
  // About the app itself, so it stands apart at the right.
  { href: "/meta", label: "Meta" },
] as const satisfies { href: Href; label: string }[];

/** Space between two tabs, unless a narrow phone has less. */
const GAP = 28;

export default function MainLayout() {
  const path = usePathname();
  // The admin pages need an account, and Meta offers to sign in.
  const closed = useAccount().local && path.startsWith("/admin");
  return (
    <PreceptDraftProvider>
      <ReviewDraftProvider>
        <NewsProvider>
          <TourProvider>
            <View style={styles.fill}>
              <View style={styles.fill}>
                {closed ? <Redirect href="/meta" /> : <Slot />}
                <Tour />
              </View>
              <PersonalNews />
              <Tabs />
            </View>
          </TourProvider>
        </NewsProvider>
      </ReviewDraftProvider>
    </PreceptDraftProvider>
  );
}

/**
 * Five words at the foot of the page, with a dot that travels to the current one. Places are worked
 * out from widths, because a tab reports only when its own size changes, not when it moves.
 */
function Tabs() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { beside, gutter } = useLayout();
  // The admin pages belong to Meta, and so does each request's own page.
  const path = usePathname().replace(/^\/(admin|meta).*/, "/meta");
  const { count } = useNews();
  const [room, setRoom] = useState(0);
  const [widths, setWidths] = useState<Record<string, number>>({});

  const known = room > 0 && TABS.every(({ href }) => widths[href] !== undefined);
  const words = TABS.reduce((sum, { href }) => sum + (widths[href] ?? 0), 0);
  const gap = known ? Math.max(0, Math.min(GAP, (room - words) / (TABS.length - 1))) : GAP;
  let middle: number | undefined;
  let left = 0;
  for (const { href } of TABS) {
    const width = widths[href] ?? 0;
    if (known && href === path)
      middle = (href === "/meta" ? Math.max(left, room - width) : left) + width / 2;
    left += width + gap;
  }
  return (
    <View
      role="navigation"
      aria-label="Views"
      style={[
        styles.foot,
        { backgroundColor: theme.background },
        {
          paddingHorizontal: gutter,
          paddingBottom: insets.bottom + (beside ? 28 : 8),
          maxWidth: COLUMN + gutter * 2,
        },
      ]}
    >
      <View
        style={[styles.tabs, { gap }]}
        onLayout={({ nativeEvent: { layout } }) => {
          setRoom(layout.width);
        }}
      >
        {TABS.map(({ href, label }) => {
          const current = path === href;
          const news = href === "/meta" ? count : 0;
          return (
            <View
              key={href}
              style={href === "/meta" && styles.apart}
              onLayout={({ nativeEvent: { layout } }) => {
                setWidths((now) =>
                  now[href] === layout.width ? now : { ...now, [href]: layout.width },
                );
              }}
            >
              <Link
                href={href}
                replace
                aria-current={current ? "page" : undefined}
                {...(news ? { "aria-label": `${label}, ${String(news)} new` } : {})}
                style={[
                  styles.tab,
                  { color: current || news ? theme.ink : theme.muted },
                  current && styles.current,
                ]}
              >
                {label}
              </Link>
              {/* Sits on the corner of the word, so nothing moves when it comes or goes. */}
              {news ? (
                <View
                  aria-hidden
                  testID="news"
                  style={[
                    styles.news,
                    { backgroundColor: theme.accentBlock, borderColor: theme.background },
                  ]}
                >
                  <Text color={theme.onAccent} style={styles.number}>
                    {news > 9 ? "9+" : news}
                  </Text>
                </View>
              ) : null}
            </View>
          );
        })}
        <Dot x={middle} />
      </View>
    </View>
  );
}

/** Hidden on a page that has no tab of its own. */
function Dot({ x }: { x: number | undefined }) {
  const theme = useTheme();
  const at = useSharedValue<number | null>(null);
  useEffect(() => {
    if (x === undefined) at.set(null);
    else if (at.get() === null) at.set(x);
    else at.set(withTiming(x, { duration: 420, easing: Easing.inOut(Easing.cubic) }));
  }, [x, at]);
  const place = useAnimatedStyle(() => ({
    opacity: at.get() === null ? 0 : 1,
    transform: [{ translateX: at.get() ?? 0 }],
  }));
  return (
    <Animated.View testID="tab-dot" style={[styles.dot, { backgroundColor: theme.ink }, place]} />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  foot: { paddingTop: 4 },
  tabs: { flexDirection: "row" },
  apart: { marginLeft: "auto" },
  tab: { fontFamily: FONT.regular, fontSize: 16, lineHeight: 44, minWidth: 32 },
  current: { fontFamily: FONT.bold },
  news: {
    position: "absolute",
    left: "100%",
    top: -2,
    marginLeft: -6,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 4,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "none",
  },
  number: { fontFamily: FONT.bold, fontSize: 12, lineHeight: 18, fontVariant: ["tabular-nums"] },
  dot: {
    position: "absolute",
    top: 40,
    left: 0,
    marginLeft: -2,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
});
