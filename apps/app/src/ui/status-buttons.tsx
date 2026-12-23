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

/** Three words, the chosen one on a block of its own look. They are coral where `next` is set, else grey. */
export function StatusButtons({
  label,
  value,
  next,
  onPress,
  disabled = false,
}: {
  label: string;
  value: Status | null;
  /** Whether this is the next precept to assess. */
  next: boolean;
  onPress: (status: Status) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View role="group" aria-label={label} style={choiceRow}>
      {STATUSES.map((status) => (
        <Choice
          key={status}
          label={STATUS_NAMES[status]}
          colour={theme[status]}
          next={next}
          on={value === status}
          disabled={disabled}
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
