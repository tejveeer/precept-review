import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "./controls";
import { useTheme } from "./theme";

const HEIGHT = 120;

/** The first of 1, 2, 5, 10, 20, 50 and so on that is not below the value. */
function roundUp(value: number): number {
  for (let ten = 1; ; ten *= 10)
    for (const step of [1, 2, 5]) if (step * ten >= value) return step * ten;
}

export interface Bar {
  key: string;
  value: number;
  /** Written under the bar. It may be wider than the bar when its neighbours have none. */
  tick?: string;
  /** Follows the number in the line above, such as "joined today". */
  words: string;
}

/**
 * A count for each day or hour, oldest first. The line above it reads out the one that is pointed at
 * or pressed, and otherwise the whole, or the last one if no whole is given. Screen readers get the
 * label only, so say the numbers there or in a table.
 */
export function BarGraph({
  label,
  bars,
  whole,
}: {
  label: string;
  bars: Bar[];
  whole?: { value: number; words: string };
}) {
  const theme = useTheme();
  const [chosen, setChosen] = useState<string | null>(null);
  const last = bars.at(-1);
  const pointed = bars.find((b) => b.key === chosen) ?? (whole ? undefined : last);
  const shown = pointed ?? whole;
  if (!shown) return null;
  const top = roundUp(Math.max(...bars.map((b) => b.value)));
  return (
    <View style={styles.graph}>
      <Text>
        <Text variant="item">{shown.value}</Text> {shown.words}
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
          {bars.map(({ key, value, tick }) => {
            const on = key === pointed?.key;
            return (
              <Pressable
                key={key}
                testID="bar"
                tabIndex={-1}
                onPress={() => {
                  setChosen(key);
                }}
                onHoverIn={() => {
                  setChosen(key);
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
                  color={on || key === last?.key ? theme.ink : theme.muted}
                  style={styles.date}
                >
                  {tick ?? " "}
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
  // Room for "12 AM" even under a thin bar, and centred on it.
  date: {
    alignSelf: "center",
    width: 56,
    marginTop: 4,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
});
