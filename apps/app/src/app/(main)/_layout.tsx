import { Link, Slot, usePathname, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PreceptDraftProvider } from "../../data/precept-draft";
import { ReviewDraftProvider } from "../../data/review-draft";
import { useLayout } from "../../ui/layout";
import { FONT, useTheme } from "../../ui/theme";

const TABS = [
  { href: "/day", label: "Day" },
  { href: "/week", label: "Week" },
  { href: "/precepts", label: "Precepts" },
  { href: "/settings", label: "Settings" },
] as const satisfies { href: Href; label: string }[];

export default function MainLayout() {
  return (
    <PreceptDraftProvider>
      <ReviewDraftProvider>
        <View style={styles.fill}>
          <View style={styles.fill}>
            <Slot />
          </View>
          <Tabs />
        </View>
      </ReviewDraftProvider>
    </PreceptDraftProvider>
  );
}

/** Four words at the foot of the page, with a dot that travels to the current one. */
function Tabs() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { beside, gutter } = useLayout();
  const path = usePathname();
  const [middles, setMiddles] = useState<Record<string, number>>({});
  return (
    <View
      role="navigation"
      aria-label="Views"
      style={[
        styles.foot,
        { backgroundColor: theme.background },
        { paddingHorizontal: gutter, paddingBottom: insets.bottom + (beside ? 28 : 8) },
      ]}
    >
      {/* The margin stays outside this row. Tabs report a new place only when their own size
          changes, so a margin that follows the window would leave the dot behind. */}
      <View style={styles.tabs}>
        {TABS.map(({ href, label }) => {
          const current = path === href;
          return (
            <View
              key={href}
              onLayout={({ nativeEvent: { layout } }) => {
                const middle = layout.x + layout.width / 2;
                setMiddles((known) =>
                  known[href] === middle ? known : { ...known, [href]: middle },
                );
              }}
            >
              <Link
                href={href}
                replace
                aria-current={current ? "page" : undefined}
                style={[
                  styles.tab,
                  { color: current ? theme.ink : theme.muted },
                  current && styles.current,
                ]}
              >
                {label}
              </Link>
            </View>
          );
        })}
        <Dot x={middles[path]} />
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
  tabs: { flexDirection: "row", gap: 28 },
  tab: { fontFamily: FONT.regular, fontSize: 16, lineHeight: 44, minWidth: 32 },
  current: { fontFamily: FONT.bold },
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
