import { Link, Slot, usePathname, type Href } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Text } from "../../ui/controls";
import { PreceptDraftProvider } from "../../data/precept-draft";
import { ReviewDraftProvider } from "../../data/review-draft";
import { column } from "../../ui/screen";
import { FONT, useTheme } from "../../ui/theme";

const TABS = [
  { href: "/day", label: "Day" },
  { href: "/week", label: "Week" },
  { href: "/precepts", label: "Precepts" },
] as const satisfies { href: Href; label: string }[];

export default function MainLayout() {
  return (
    <PreceptDraftProvider>
      <ReviewDraftProvider>
        <View style={styles.fill}>
          <StatusBar style="light" />
          <Header />
          <Slot />
        </View>
      </ReviewDraftProvider>
    </PreceptDraftProvider>
  );
}

function Header() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  return (
    <View role="banner" style={{ backgroundColor: theme.band, paddingTop: insets.top + 12 }}>
      <View style={styles.inner}>
        <View style={styles.top}>
          <Text variant="heading" aria-level={1} color="#fff">
            Precept review
          </Text>
          <Link
            href="/settings"
            aria-current={path === "/settings" ? "page" : undefined}
            style={[styles.link, path === "/settings" && styles.underlined]}
          >
            Settings
          </Link>
        </View>
        <View role="navigation" aria-label="Views" style={styles.tabs}>
          {TABS.map(({ href, label }) => {
            const current = path === href;
            return (
              <Link
                key={href}
                href={href}
                replace
                aria-current={current ? "page" : undefined}
                style={[
                  styles.tab,
                  current && {
                    backgroundColor: theme.background,
                    color: theme.ink,
                    fontFamily: FONT.bold,
                  },
                ]}
              >
                {label}
              </Link>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  inner: { ...column, paddingHorizontal: 16 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  link: { color: "#fff", fontFamily: FONT.medium, fontSize: 16, lineHeight: 44, paddingLeft: 16 },
  underlined: { textDecorationLine: "underline" },
  tabs: { flexDirection: "row", gap: 4, marginTop: 4 },
  tab: {
    flex: 1,
    maxWidth: 160,
    textAlign: "center",
    lineHeight: 44,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    color: "#fff",
    fontFamily: FONT.medium,
    fontSize: 16,
  },
});
