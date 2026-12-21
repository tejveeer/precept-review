import type { ReactNode } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "./theme";

/** A scrolling page, with an optional bar that stays at the bottom. */
export function Screen({
  underHeader = false,
  footer,
  children,
}: {
  underHeader?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.fill, { backgroundColor: theme.background }]}>
      <ScrollView
        style={styles.fill}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: underHeader ? 24 : insets.top + 40,
          paddingBottom: (footer ? 0 : insets.bottom) + 40,
        }}
      >
        <View role="main" style={styles.column}>
          {children}
        </View>
      </ScrollView>
      {footer ? (
        <View
          role="region"
          aria-label="Save"
          style={{ borderTopWidth: 1, borderColor: theme.line, paddingBottom: insets.bottom }}
        >
          <View style={[styles.column, styles.footer]}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
}

export function Loading() {
  const theme = useTheme();
  return (
    <View style={[styles.fill, styles.center, { backgroundColor: theme.background }]}>
      <ActivityIndicator color={theme.action} aria-label="Loading" />
    </View>
  );
}

export const column = { width: "100%", maxWidth: 760, alignSelf: "center" } as const;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  column: { ...column, paddingHorizontal: 16 },
  footer: { paddingVertical: 12, gap: 12 },
});
