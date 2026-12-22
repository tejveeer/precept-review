import { STATUSES, type Status } from "@precept-review/core";
import * as Haptics from "expo-haptics";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Text } from "./controls";
import { useTheme } from "./theme";

export const STATUS_NAMES: Record<Status, string> = {
  stable: "Stable",
  fragile: "Fragile",
  breached: "Breached",
};

/** Three words. The chosen one is set in bold on a block of its colour. */
export function StatusButtons({
  label,
  value,
  onPress,
  disabled = false,
}: {
  label: string;
  value: Status | null;
  onPress: (status: Status) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View role="group" aria-label={label} style={styles.row}>
      {STATUSES.map((status) => {
        const on = value === status;
        const colours = theme[status];
        return (
          <Pressable
            key={status}
            role="button"
            aria-pressed={on}
            aria-disabled={disabled}
            disabled={disabled}
            onPress={() => {
              if (Platform.OS !== "web") void Haptics.selectionAsync();
              onPress(status);
            }}
            style={({ pressed }) => [
              styles.button,
              on && { backgroundColor: colours.background },
              pressed && styles.pressed,
            ]}
          >
            <Text variant={on ? "label" : "body"} color={on ? colours.ink : theme.muted}>
              {STATUS_NAMES[status]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const PAD = 14;
const styles = StyleSheet.create({
  // Hangs into the margin, so the first word lines up with the title above it.
  row: { flexDirection: "row", gap: 4, marginLeft: -PAD },
  button: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: PAD },
  pressed: { opacity: 0.7 },
});
