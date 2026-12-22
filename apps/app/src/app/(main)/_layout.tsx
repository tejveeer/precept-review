import { Link, Slot, usePathname, type Href } from "expo-router";
import { StyleSheet, View } from "react-native";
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

/** Four words at the foot of the page, with a dot under the current one. */
function Tabs() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { beside, gutter } = useLayout();
  const path = usePathname();
  return (
    <View
      role="navigation"
      aria-label="Views"
      style={[
        styles.tabs,
        { backgroundColor: theme.background },
        { paddingHorizontal: gutter, paddingBottom: insets.bottom + (beside ? 28 : 8) },
      ]}
    >
      {TABS.map(({ href, label }) => {
        const current = path === href;
        return (
          <View key={href}>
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
            {current ? <View style={[styles.dot, { backgroundColor: theme.ink }]} /> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tabs: { flexDirection: "row", gap: 28, paddingTop: 4 },
  tab: { fontFamily: FONT.regular, fontSize: 16, lineHeight: 44, minWidth: 32 },
  current: { fontFamily: FONT.bold },
  dot: {
    position: "absolute",
    bottom: 4,
    left: "50%",
    marginLeft: -2,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
});
