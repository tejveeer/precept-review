import type { PlainDate } from "@precept-review/core";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "./controls";
import { dayColumn } from "./dates";
import { useTheme } from "./theme";

const HEIGHT = 120;

/** The first of 1, 2, 5, 10, 20, 50 and so on that is not below the value. */
function roundUp(value: number): number {
  for (let ten = 1; ; ten *= 10)
    for (const step of [1, 2, 5]) if (step * ten >= value) return step * ten;
}

/**
 * A count for each day, oldest first. The line above it reads out the last day, or the one that is
 * pointed at or pressed. Screen readers get the label only, so show the same numbers in a table too.
 */
export function BarGraph({
  label,
  bars,
  today,
  describe,
}: {
  label: string;
  bars: { date: PlainDate; value: number }[];
  today: PlainDate;
  /** Follows the number in the line above, such as "joined today". */
  describe: (date: PlainDate) => string;
}) {
  const theme = useTheme();
  const [chosen, setChosen] = useState<PlainDate | null>(null);
  const shown = bars.find((b) => b.date === chosen) ?? bars.at(-1);
  if (!shown) return null;
  const top = roundUp(Math.max(...bars.map((b) => b.value)));
  return (
    <View style={styles.graph}>
      <Text>
        <Text variant="item">{shown.value}</Text> {describe(shown.date)}
      </Text>
      <View role="img" aria-label={label} style={styles.plot}>
        <View aria-hidden style={styles.scale}>
          <Text variant="small" muted style={styles.tick}>
            {top}
          </Text>
          <Text variant="small" muted style={styles.tick}>
            0
          </Text>
        </View>
        <View aria-hidden style={styles.bars}>
          <View style={[styles.line, { top: 0, backgroundColor: theme.line }]} />
          <View style={[styles.line, { top: HEIGHT, backgroundColor: theme.outline }]} />
          {bars.map(({ date, value }) => {
            const on = date === shown.date;
            return (
              <Pressable
                key={date}
                testID="bar"
                tabIndex={-1}
                onPress={() => {
                  setChosen(date);
                }}
                onHoverIn={() => {
                  setChosen(date);
                }}
                onHoverOut={() => {
                  setChosen(null);
                }}
                style={styles.day}
              >
                <View style={styles.column}>
                  <View
                    style={[
                      styles.bar,
                      {
                        height: (value / top) * HEIGHT,
                        backgroundColor: on ? theme.ink : theme.outline,
                      },
                    ]}
                  />
                </View>
                <Text
                  variant="small"
                  color={on || date === today ? theme.ink : theme.muted}
                  numberOfLines={1}
                  style={styles.date}
                >
                  {dayColumn(date).day}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** Named counts, each a bar for its share of the whole. Every number is written out. */
export function ShareBars({
  bars,
  whole,
}: {
  bars: { name: string; value: number }[];
  whole: number;
}) {
  const theme = useTheme();
  return (
    <View role="list" style={styles.shares}>
      {bars.map(({ name, value }) => {
        const share = whole > 0 ? Math.min(1, value / whole) : 0;
        return (
          <View key={name} role="listitem" style={styles.share}>
            <View style={styles.named}>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.number}>
                <Text variant="item">{value}</Text>
                {whole > 0 ? ` · ${String(Math.round(share * 100))}%` : ""}
              </Text>
            </View>
            <View aria-hidden style={[styles.track, { backgroundColor: theme.line }]}>
              <View
                style={[
                  styles.part,
                  { width: `${String(share * 100)}%` as `${number}%`, backgroundColor: theme.ink },
                ]}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  graph: { gap: 16 },
  shares: { gap: 16 },
  share: { gap: 6 },
  named: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  name: { flex: 1 },
  number: { fontVariant: ["tabular-nums"] },
  track: { height: 8 },
  part: { height: 8, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  plot: { flexDirection: "row", gap: 8 },
  // The numbers sit level with their lines.
  scale: { height: HEIGHT + 21, marginTop: -10.5, justifyContent: "space-between" },
  tick: { textAlign: "right", fontVariant: ["tabular-nums"] },
  bars: { flex: 1, flexDirection: "row" },
  line: { position: "absolute", right: 0, left: 0, height: 1 },
  day: { flex: 1, minWidth: 0 },
  column: { height: HEIGHT, alignItems: "center", justifyContent: "flex-end" },
  bar: { width: "64%", maxWidth: 24, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  date: { marginTop: 4, textAlign: "center", fontVariant: ["tabular-nums"] },
});
