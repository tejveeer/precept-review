import { usePathname } from "expo-router";
import { useEffect, type ReactNode } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "./controls";
import { COLUMN, useLayout } from "./layout";
import { Picture } from "./picture";
import { pictureFor } from "./pictures";
import { useTheme } from "./theme";
import { setScroll } from "./wind";

/** The words on the left and one picture on the right, with a hard edge between them. */
export function Frame({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { beside } = useLayout();
  const path = usePathname();
  return (
    <View style={[styles.frame, { backgroundColor: theme.background }]}>
      <View style={styles.fill}>{children}</View>
      {beside ? (
        <View style={styles.panel}>
          <Picture name={pictureFor(path)} />
        </View>
      ) : null}
    </View>
  );
}

/** A scrolling page, with an optional bar that stays at the bottom. */
export function Screen({
  underHeader = false,
  footer,
  children,
}: {
  /** Whether this is one of the main views, which carry the app's name and the tabs. */
  underHeader?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { beside, gutter, top, height } = useLayout();
  const path = usePathname();
  const column = [styles.column, { paddingHorizontal: gutter, maxWidth: COLUMN + gutter * 2 }];
  useEffect(() => {
    setScroll(0);
  }, [path]);
  return (
    <View style={[styles.fill, { backgroundColor: theme.background }]}>
      <ScrollView
        style={styles.fill}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(event) => {
          setScroll(event.nativeEvent.contentOffset.y);
        }}
        contentContainerStyle={{
          paddingTop: beside ? top : 0,
          paddingBottom: (footer || underHeader ? 0 : insets.bottom) + 40,
        }}
      >
        {beside ? null : (
          <View style={{ height: Math.round(height * (underHeader ? 0.2 : 0.36)) + insets.top }}>
            <Picture name={pictureFor(path)} />
          </View>
        )}
        {underHeader ? (
          <View role="banner" style={[column, !beside && styles.below]}>
            <Text variant="title">Precept review</Text>
          </View>
        ) : null}
        <View role="main" style={[column, !beside && !underHeader && styles.below]}>
          {children}
        </View>
      </ScrollView>
      {footer ? (
        <View
          role="region"
          aria-label="Save"
          style={{ paddingBottom: underHeader ? 0 : insets.bottom }}
        >
          <View style={[column, styles.footer]}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
}

/** What is on the page, under the app's name, with its actions at the end of the line. */
export const PageTitle = ({ children, actions }: { children: string; actions?: ReactNode }) => (
  <View style={styles.title}>
    <Text variant="heading" style={styles.fill}>
      {children}
    </Text>
    {actions}
  </View>
);

export function Loading() {
  const theme = useTheme();
  return (
    <View style={[styles.fill, styles.center, { backgroundColor: theme.background }]}>
      <ActivityIndicator color={theme.muted} aria-label="Loading" />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, flexDirection: "row" },
  fill: { flex: 1 },
  panel: { width: "44%" },
  center: { alignItems: "center", justifyContent: "center", minHeight: 120 },
  column: { width: "100%" },
  title: { minHeight: 44, flexDirection: "row", alignItems: "center" },
  below: { paddingTop: 24 },
  footer: { paddingTop: 12, paddingBottom: 8, gap: 12 },
});
