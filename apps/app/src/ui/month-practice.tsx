import {
  keptPercent,
  STATUSES,
  type MonthTally,
  type PlainDate,
  type PreceptTally,
  type Status,
  type Tally,
} from "@precept-review/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Button, Stack, Text } from "./controls";
import { monthColumn } from "./dates";
import { useStrength } from "./review-squares";
import { STATUS_NAMES } from "./status-buttons";
import { FONT, useTheme } from "./theme";

const HEIGHT = 96;
/** Room for the longest amount. */
const AMOUNT = 160;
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
          {months.map((one, i) => (
            <Parts
              key={one.month}
              tally={one}
              highlight={highlight}
              upright
              side={i === 0 ? "left" : i === months.length - 1 ? "right" : "middle"}
              style={[
                styles.month,
                styles.column,
                { borderColor: theme.outline },
                one.month === open && { backgroundColor: theme.soft },
              ]}
            />
          ))}
        </View>
        <Line name="Month" hidden>
          {months.map(({ month }) => (
            <Cell key={month} header open={month === open}>
              {monthColumn(month)}
            </Cell>
          ))}
        </Line>
        <Line name="Kept">
          {months.map((one) => (
            <Cell key={one.month} open={one.month === open}>
              {percent(one)}
            </Cell>
          ))}
        </Line>
        <Line name="Breached">
          {months.map((one) => (
            <Cell key={one.month} open={one.month === open}>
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
    <Parts tally={row} highlight={highlight} style={compact ? styles.under : styles.beside} />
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

/** How long an amount stays after a tap, which has no end as pointing does. */
const READ_FOR = 3000;

/**
 * A bar divided into its statuses. Pointing at one, or tapping it, shows its amount. Screen readers
 * have the numbers beside the bar.
 */
function Parts({
  tally: { counts, assessed },
  highlight,
  upright = false,
  side,
  style,
}: {
  tally: Tally;
  highlight: Status | null;
  upright?: boolean;
  /** Which edge of an upright bar the amount lines up with, so that it stays on the page. */
  side?: Side;
  style: StyleProp<ViewStyle>;
}) {
  const [pointed, setPointed] = useState<Status | null>(null);
  const hiding = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(hiding.current);
    },
    [],
  );
  const point = (status: Status | null) => {
    clearTimeout(hiding.current);
    setPointed(status);
  };
  const share = (status: Status) => (assessed ? counts[status] / assessed : 0);
  const before = (status: Status) =>
    FROM_THE_LINE.slice(0, FROM_THE_LINE.indexOf(status)).reduce((sum, s) => sum + share(s), 0);
  // It lies over the bars around it.
  return (
    <View aria-hidden style={[style, pointed && styles.over]}>
      {assessed ? (
        <View style={upright ? styles.upright : styles.flat}>
          {FROM_THE_LINE.map((status) => (
            <Part
              key={status}
              status={status}
              share={share(status)}
              upright={upright}
              strength={
                pointed
                  ? pointed === status
                    ? 1
                    : 0.5
                  : highlight !== null && highlight !== status
                    ? 0.25
                    : 1
              }
              onPoint={(on) => {
                point(on ? status : null);
              }}
              onTap={() => {
                // A mouse is already pointing at it.
                if (pointed === status) return;
                point(status);
                hiding.current = setTimeout(() => {
                  setPointed(null);
                }, READ_FOR);
              }}
            />
          ))}
        </View>
      ) : null}
      {pointed && counts[pointed] > 0 ? (
        <Amount
          words={`${STATUS_NAMES[pointed]} ${String(counts[pointed])} (${shareOf(counts[pointed], assessed)})`}
          along={upright ? null : before(pointed) + share(pointed) / 2}
          up={upright ? before(pointed) + share(pointed) : 1}
          side={side}
        />
      ) : null}
    </View>
  );
}

/** Rounded, but never to all or nothing when it is neither. */
const shareOf = (count: number, all: number) =>
  `${String(count === all ? 100 : Math.min(99, Math.max(1, Math.round((count / all) * 100))))}%`;

type Side = "left" | "middle" | "right";

/** A small label over a part of a bar. */
function Amount({
  words,
  along,
  up,
  side,
}: {
  words: string;
  /** The middle of the part, from 0 to 1 along a flat bar. */
  along: number | null;
  /** Its top, from 0 to 1 up the bar. */
  up: number;
  side: Side | undefined;
}) {
  const theme = useTheme();
  const at =
    side ??
    (along === null || (along > 0.25 && along < 0.75) ? "middle" : along > 0.5 ? "right" : "left");
  return (
    <View
      style={[
        styles.amount,
        { bottom: `${up * 100}%` },
        at === "left"
          ? styles.fromLeft
          : at === "right"
            ? styles.fromRight
            : [styles.fromMiddle, { left: `${(along ?? 0.5) * 100}%` }],
      ]}
    >
      <View style={[styles.words, { backgroundColor: theme.action }]}>
        <Text variant="small" color={theme.onAction} numberOfLines={1} style={styles.figures}>
          {words}
        </Text>
      </View>
    </View>
  );
}

function Part({
  status,
  share,
  upright,
  strength,
  onPoint,
  onTap,
}: {
  status: Status;
  share: number;
  upright: boolean;
  strength: number;
  onPoint: (on: boolean) => void;
  onTap: () => void;
}) {
  const theme = useTheme();
  const colour = useStrength(strength);
  const shown = useSharedValue(share);
  useEffect(() => {
    shown.set(withTiming(share, { duration: 260 }));
  }, [shown, share]);
  const size = useAnimatedStyle(() => ({ flexGrow: shown.get() }));
  return (
    <Animated.View style={[styles.part, size]}>
      <Pressable
        testID="part"
        tabIndex={-1}
        onHoverIn={() => {
          onPoint(true);
        }}
        onHoverOut={() => {
          onPoint(false);
        }}
        onPress={onTap}
        // A flat bar is thin, so there is more to point at than its colour.
        style={upright ? styles.fill : styles.reach}
      >
        <Animated.View
          style={[styles.fill, { backgroundColor: theme[status].background }, colour]}
        />
      </Pressable>
    </Animated.View>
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

/** The month that is open is one tinted column, with its name on a solid block, like a day in Weekly. */
function Cell({
  header = false,
  open,
  children,
}: {
  header?: boolean;
  open: boolean;
  children: string;
}) {
  const theme = useTheme();
  const block = header && open;
  return (
    <View
      role={header ? "columnheader" : "cell"}
      style={[
        styles.month,
        styles.cell,
        open && { backgroundColor: block ? theme.action : theme.soft },
      ]}
    >
      <Text
        variant="small"
        color={block ? theme.onAction : open ? theme.ink : theme.muted}
        style={[styles.centre, open && styles.bold]}
      >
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
  months: { flexDirection: "row", gap: 3 },
  side: { width: 62, justifyContent: "center" },
  cell: { paddingVertical: 2 },
  month: { flex: 1, minWidth: 0 },
  column: { height: HEIGHT, borderBottomWidth: 1 },
  flat: { flex: 1, flexDirection: "row" },
  over: { zIndex: 1 },
  fill: { flex: 1 },
  reach: { flex: 1, marginVertical: -12, paddingVertical: 12 },
  amount: { position: "absolute", width: AMOUNT, paddingBottom: 4, pointerEvents: "none" },
  fromLeft: { left: 0, alignItems: "flex-start" },
  fromMiddle: { marginLeft: -AMOUNT / 2, alignItems: "center" },
  fromRight: { right: 0, alignItems: "flex-end" },
  words: { paddingHorizontal: 8, paddingVertical: 2 },
  figures: { fontVariant: ["tabular-nums"] },
  upright: { flex: 1, flexDirection: "column-reverse", alignSelf: "center", width: "70%" },
  part: { flexBasis: 0, flexShrink: 1 },
  unseen: { opacity: 0 },
});
