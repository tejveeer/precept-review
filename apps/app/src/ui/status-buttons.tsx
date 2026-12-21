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

/** Three toggles. A status is never shown by colour alone. */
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
              { borderColor: theme.outline },
              on && { backgroundColor: colours.background, borderColor: colours.ink },
              pressed && styles.pressed,
            ]}
          >
            <Text variant={on ? "label" : "body"} color={on ? colours.ink : theme.ink}>
              {STATUS_NAMES[status]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 6 },
  button: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  pressed: { opacity: 0.7 },
});
