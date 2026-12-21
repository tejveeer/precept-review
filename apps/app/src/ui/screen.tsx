import type { ReactNode } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "./theme";

/** A scrolling page. Without a header it also keeps clear of the status bar. */
export function Screen({ header, children }: { header?: ReactNode; children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.fill, { backgroundColor: theme.background }]}>
      {header}
      <ScrollView
        style={styles.fill}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: header ? 24 : insets.top + 40,
          paddingBottom: insets.bottom + 40,
        }}
      >
        <View role="main" style={styles.column}>
          {children}
        </View>
      </ScrollView>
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
});
