import { STATUSES, type CellState, type PlainDate, type Status } from "@precept-review/core";
import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Text } from "./controls";
import { STATUS_NAMES } from "./status-buttons";
import { FONT, useTheme } from "./theme";

/** A square. Without a precept it is a whole day, and without a date a precept's whole week. */
export interface Selected {
  versionId: string | null;
  date: PlainDate | null;
}
export const isSame = (a: Selected | null, b: Selected) =>
  a?.versionId === b.versionId && a.date === b.date;
/** Whether a square is what was selected, or part of it. */
export const covers = (selected: Selected, versionId: string, date: PlainDate) =>
  (selected.versionId ?? versionId) === versionId && (selected.date ?? date) === date;

export const LETTER: Record<Status, string> = { stable: "S", fragile: "F", breached: "B" };
export const STATE_NAMES: Record<CellState, string> = {
  ...STATUS_NAMES,
  not_assessed: "Not assessed",
  not_yet_due: "Not yet due",
  not_in_effect: "Not on your list",
};
/** These squares are blank, so selecting one says why. */
export const isQuiet = (state: CellState) => state === "not_in_effect" || state === "not_yet_due";
export const isStatus = (state: CellState): state is Status => state in LETTER;

/** Eases between full colour and pale. */
export function useStrength(strength: number) {
  const shown = useSharedValue(strength);
  useEffect(() => {
    shown.set(withTiming(strength, { duration: 260 }));
  }, [shown, strength]);
  return useAnimatedStyle(() => ({ opacity: shown.get() }));
}

/** What the colours mean, with a count for each. Pressing one highlights it. */
export function StatusKey({
  counts,
  highlight,
  stacked = false,
  onHighlight,
}: {
  counts: Record<Status, number>;
  highlight: Status | null;
  /** One above another, with the counts along the right edge. */
  stacked?: boolean;
  onHighlight: (status: Status | null) => void;
}) {
  const theme = useTheme();
  return (
    <View role="group" aria-label="Highlight a status" style={stacked ? null : styles.key}>
      {STATUSES.map((status) => {
        const on = highlight === status;
        return (
          <Pressable
            key={status}
            role="button"
            aria-pressed={on}
            onPress={() => {
              onHighlight(on ? null : status);
            }}
            style={[styles.keyButton, highlight && !on && styles.dim]}
          >
            <View style={[styles.swatch, { backgroundColor: theme[status].background }]} />
            <Text style={[on && styles.bold, stacked && styles.grow]}>
              {STATUS_NAMES[status]}
              {stacked ? "" : ` ${String(counts[status])}`}
            </Text>
            {stacked ? <Text style={on && styles.bold}>{counts[status]}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  key: { flexDirection: "row", flexWrap: "wrap", columnGap: 20 },
  keyButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  swatch: { width: 12, height: 12 },
  grow: { flex: 1 },
  dim: { opacity: 0.25 },
  bold: { fontFamily: FONT.bold },
});
