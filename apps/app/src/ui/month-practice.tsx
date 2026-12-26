import {
  keptPercent,
  STATUSES,
  type MonthTally,
  type PlainDate,
  type PreceptTally,
  type Status,
  type Tally,
} from "@precept-review/core";
import { useEffect, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Button, Stack, Text } from "./controls";
import { monthColumn } from "./dates";
import { useStrength } from "./review-squares";
import { FONT, useTheme } from "./theme";

const HEIGHT = 96;
/** Breached comes first, so that it starts from the same line in every bar and can be compared. */
const FROM_THE_LINE = [...STATUSES].reverse();

const percent = (tally: Tally) => {
  const kept = keptPercent(tally);
  return kept === null ? "–" : `${String(kept)}%`;
};
const breaches = ({ counts, assessed }: Tally) => (assessed ? String(counts.breached) : "–");

/** How the months compare, for one precept or for all of them together. */
export function MonthTrend({
  months,
  open,
  name,
  highlight,
  onClear,
}: {
  months: readonly MonthTally[];
  /** The month that is open, which stands out. */
  open: PlainDate;
  /** The one precept that is compared, or null for all of them. */
  name: string | null;
  highlight: Status | null;
  onClear: () => void;
}) {
  const theme = useTheme();
  return (
    <View>
      <View style={styles.top}>
        <Text variant="label" style={styles.grow}>
          {name === null ? "By month" : `By month: ${name}`}
        </Text>
        {name === null ? null : (
          <Button
            kind="quiet"
            label="Clear"
            end
            accessibilityLabel="Clear, to compare all precepts"
            onPress={onClear}
          />
        )}
      </View>
      <View role="table" aria-label={`${name ?? "All precepts"}, month by month`}>
        <View aria-hidden style={styles.months}>
          <View style={styles.side} />
          {months.map((one) => (
            <View
              key={one.month}
              style={[styles.month, styles.column, { borderColor: theme.outline }]}
            >
              <Parts tally={one} highlight={highlight} upright />
            </View>
          ))}
        </View>
        <Line name="Month" hidden>
          {months.map(({ month }) => (
            <Cell key={month} header bold={month === open}>
              {monthColumn(month)}
            </Cell>
          ))}
        </Line>
        <Line name="Kept">
          {months.map((one) => (
            <Cell key={one.month} bold={one.month === open}>
              {percent(one)}
            </Cell>
          ))}
        </Line>
        <Line name="Breached">
          {months.map((one) => (
            <Cell key={one.month} bold={one.month === open}>
              {breaches(one)}
            </Cell>
          ))}
        </Line>
      </View>
    </View>
  );
}

/** Each precept's month, the most breached first. */
export function MonthPrecepts({
  rows,
  label,
  compact,
  highlight,
  followed,
  onFollow,
}: {
  rows: readonly PreceptTally[];
  /** For screen readers. */
  label: string;
  compact: boolean;
  highlight: Status | null;
  /** The one whose months are compared. */
  followed: string | null;
  /** Null if there are no months to compare. */
  onFollow: ((versionId: string | null) => void) | null;
}) {
  return (
    <Stack gap={8}>
      <View role="table" aria-label={label}>
        <View role="row" style={styles.row}>
          <View role="columnheader" style={styles.grow}>
            <Text variant="label">By precept</Text>
          </View>
          <Heading>Kept</Heading>
          <Heading>Breached</Heading>
        </View>
        {rows.map((row) => {
          const { id } = row.version;
          return (
            <Precept
              key={id}
              row={row}
              compact={compact}
              highlight={highlight}
              on={id === followed}
              pale={followed !== null && id !== followed}
              onPress={
                onFollow
                  ? () => {
                      onFollow(id === followed ? null : id);
                    }
                  : null
              }
            />
          );
        })}
      </View>
      <Text variant="small" muted>
        Kept is Stable or Fragile, out of the days assessed.
        {onFollow ? " Select a precept to compare its months." : ""}
      </Text>
    </Stack>
  );
}

const Heading = ({ children }: { children: string }) => (
  <View role="columnheader" style={styles.number}>
    <Text variant="small" muted numberOfLines={1} style={styles.right}>
      {children}
    </Text>
  </View>
);

/** One precept's month. Selecting it compares its months. */
function Precept({
  row,
  compact,
  highlight,
  on,
  pale,
  onPress,
}: {
  row: PreceptTally;
  compact: boolean;
  highlight: Status | null;
  on: boolean;
  pale: boolean;
  /** Null if there are no months to compare. */
  onPress: (() => void) | null;
}) {
  const strength = useStrength(pale ? 0.5 : 1);
  const bar = (
    <View aria-hidden style={compact ? styles.under : styles.beside}>
      <Parts tally={row} highlight={highlight} />
    </View>
  );
  const title = <Text style={on && styles.bold}>{row.version.title}</Text>;
  return (
    <Animated.View role="row" style={[styles.precept, strength]}>
      <View style={styles.row}>
        <View role="rowheader" style={compact ? styles.grow : styles.name}>
          {onPress ? (
            <Pressable
              role="button"
              aria-pressed={on}
              onPress={onPress}
              style={({ pressed }) => [styles.press, pressed && styles.pressed]}
            >
              {title}
            </Pressable>
          ) : (
            <View style={styles.press}>{title}</View>
          )}
        </View>
        {compact ? null : bar}
        <View role="cell" style={styles.number}>
          <Text style={styles.right}>{percent(row)}</Text>
        </View>
        <View role="cell" style={styles.number}>
          <Text style={styles.right}>{breaches(row)}</Text>
        </View>
      </View>
      {compact ? bar : null}
    </Animated.View>
  );
}

/** A bar divided into its statuses. The numbers beside it say the same in words. */
function Parts({
  tally: { counts, assessed },
  highlight,
  upright = false,
}: {
  tally: Tally;
  highlight: Status | null;
  upright?: boolean;
}) {
  if (!assessed) return null;
  return (
    <View style={upright ? styles.upright : styles.flat}>
      {FROM_THE_LINE.map((status) => (
        <Part
          key={status}
          status={status}
          share={counts[status] / assessed}
          pale={highlight !== null && highlight !== status}
        />
      ))}
    </View>
  );
}

function Part({ status, share, pale }: { status: Status; share: number; pale: boolean }) {
  const theme = useTheme();
  const strength = useStrength(pale ? 0.25 : 1);
  const shown = useSharedValue(share);
  useEffect(() => {
    shown.set(withTiming(share, { duration: 260 }));
  }, [shown, share]);
  const size = useAnimatedStyle(() => ({ flexGrow: shown.get() }));
  return (
    <Animated.View
      style={[styles.part, { backgroundColor: theme[status].background }, strength, size]}
    />
  );
}

/** One line of numbers under the months. */
const Line = ({
  name,
  hidden = false,
  children,
}: {
  name: string;
  /** Whether only screen readers need its name. */
  hidden?: boolean;
  children: ReactNode;
}) => (
  <View role="row" style={styles.months}>
    <View role="rowheader" style={styles.side}>
      <Text variant="small" muted numberOfLines={1} style={hidden && styles.unseen}>
        {name}
      </Text>
    </View>
    {children}
  </View>
);

/** The month that is open stands out. */
function Cell({
  header = false,
  bold,
  children,
}: {
  header?: boolean;
  bold: boolean;
  children: string;
}) {
  return (
    <View role={header ? "columnheader" : "cell"} style={styles.month}>
      <Text variant="small" muted={!bold} style={[styles.centre, bold && styles.bold]}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bold: { fontFamily: FONT.bold },
  grow: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  precept: { paddingBottom: 2 },
  // As wide as the names in Weekly.
  name: { flexBasis: "28%", flexGrow: 0, flexShrink: 0 },
  press: { minHeight: 44, justifyContent: "center" },
  pressed: { opacity: 0.6 },
  beside: { flex: 1, height: 12 },
  under: { height: 8, marginBottom: 8 },
  number: { width: 62 },
  right: { textAlign: "right", fontVariant: ["tabular-nums"] },
  centre: { textAlign: "center", fontVariant: ["tabular-nums"] },
  top: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 20 },
  months: { flexDirection: "row", gap: 3, marginTop: 4 },
  side: { width: 62 },
  month: { flex: 1, minWidth: 0 },
  column: { height: HEIGHT, borderBottomWidth: 1 },
  flat: { flex: 1, flexDirection: "row" },
  upright: { flex: 1, flexDirection: "column-reverse", alignSelf: "center", width: "70%" },
  part: { flexBasis: 0, flexShrink: 1 },
  unseen: { opacity: 0 },
});
