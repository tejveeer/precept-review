import { STATUSES, type Status } from "@precept-review/core";
import * as Haptics from "expo-haptics";
import { Platform, View } from "react-native";
import { Choice, choiceRow } from "./choice";
import { useTheme } from "./theme";
import { stir } from "./wind";

export const STATUS_NAMES: Record<Status, string> = {
  stable: "Stable",
  fragile: "Fragile",
  breached: "Breached",
};

/** Three words, the chosen one on a block of its colour. */
export function StatusButtons({
  label,
  value,
  onPress,
  disabled = false,
  delay = 0,
}: {
  label: string;
  value: Status | null;
  onPress: (status: Status) => void;
  disabled?: boolean;
  /** How long to wait before showing a change, in milliseconds, so a list can fill in turn. */
  delay?: number;
}) {
  const theme = useTheme();
  return (
    <View role="group" aria-label={label} style={choiceRow}>
      {STATUSES.map((status) => (
        <Choice
          key={status}
          label={STATUS_NAMES[status]}
          colour={theme[status]}
          on={value === status}
          disabled={disabled}
          delay={delay}
          onPress={() => {
            if (Platform.OS !== "web") void Haptics.selectionAsync();
            // The same for every status: the picture never reflects how a review went.
            stir();
            onPress(status);
          }}
        />
      ))}
    </View>
  );
}
