import type { PlainDate, Status, Week, WeekCell, WeekRow } from "@precept-review/core";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated from "react-native-reanimated";
import { Text } from "./controls";
import { dayColumn, dayHeading, weekRange } from "./dates";
import { SQUARE_GIVE, usePress } from "./press";
import {
  covers,
  isQuiet,
  isSame,
  isStatus,
  LETTER,
  STATE_NAMES,
  useStrength,
  type Selected,
} from "./review-squares";
import { FONT, useTheme, type Theme } from "./theme";

/** Narrower than this, the grid drops its dates and Stable column so the squares have room. */
export const COMPACT_BELOW = 600;

/** How tall the squares are. */
export const ROW = 46;

/** Precepts by day, Monday to Sunday. */
export function WeekGrid({
  week,
  monday,
  today,
  highlight,
  selected,
  rowHeight,
  onSelect,
}: {
  week: Week;
  monday: PlainDate;
  today: PlainDate;
  highlight: Status | null;
  selected: Selected | null;
  /** For lower rows than usual. */
  rowHeight?: number | undefined;
  onSelect: (selected: Selected | null) => void;
}) {
  const theme = useTheme();
  const compact = useWindowDimensions().width < COMPACT_BELOW;
  // What is selected points at its own day; otherwise the key points at every day it matches.
  const pointsAt = (date: PlainDate) =>
    selected
      ? selected.date === date
      : highlight !== null &&
        week.rows.some((row) => row.cells.some((c) => c.date === date && c.state === highlight));
  return (
    <View role="table" aria-label={`Week of ${weekRange(monday, today)}`}>
      <View role="row" style={styles.row}>
        <View role="columnheader" style={[styles.nameCell, compact && styles.nameCellCompact]}>
          <Text variant="small" muted>
            Precept
          </Text>
        </View>
        {week.dates.map((date) => {
          const { weekday, day } = dayColumn(date);
          const on = pointsAt(date);
          const whole = { versionId: null, date };
          const chosen = isSame(selected, whole);
          // There is nothing to read on a day that hasn't come, or with nothing on the list.
          const blank = week.rows.every((row) =>
            row.cells.some((c) => c.date === date && isQuiet(c.state)),
          );
          return (
            <View key={date} role="columnheader" style={styles.dayCell}>
              <Pressable
                role="button"
                aria-label={dayHeading(date, today)}
                aria-pressed={chosen}
                aria-disabled={blank}
                disabled={blank}
                onPress={() => {
                  onSelect(chosen ? null : whole);
                }}
                style={({ pressed }) => [
                  styles.day,
                  chosen && { backgroundColor: theme.action },
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  variant="small"
                  color={chosen ? theme.onAction : on ? theme.ink : theme.muted}
                  numberOfLines={1}
                  style={[styles.headerText, on && styles.bold]}
                >
                  {weekday}
                </Text>
                {compact ? null : (
                  <Text
                    variant="small"
                    color={chosen ? theme.onAction : theme.muted}
                    numberOfLines={1}
                    style={styles.headerText}
                  >
                    {day}
                  </Text>
                )}
              </Pressable>
            </View>
          );
        })}
        {compact ? null : (
          <View role="columnheader" style={styles.countCell}>
            <Text variant="small" muted numberOfLines={1} style={[styles.headerText, styles.right]}>
              Stable
            </Text>
          </View>
        )}
      </View>
      {week.rows.map((row) => (
        <Row
          key={row.version.id}
          row={row}
          today={today}
          compact={compact}
          theme={theme}
          highlight={highlight}
          selected={selected}
          rowHeight={rowHeight}
          onSelect={(next) => {
            onSelect(isSame(selected, next) ? null : next);
          }}
        />
      ))}
    </View>
  );
}

function Row({
  row,
  today,
  compact,
  theme,
  highlight,
  selected,
  rowHeight,
  onSelect,
}: {
  row: WeekRow;
  today: PlainDate;
  compact: boolean;
  theme: Theme;
  highlight: Status | null;
  selected: Selected | null;
  rowHeight: number | undefined;
  onSelect: (selected: Selected) => void;
}) {
  const { version } = row;
  const whole = { versionId: version.id, date: null };
  // Selecting a square, or a status in the key, also pales the names of the other precepts.
  const chosen = selected
    ? selected.versionId === null || selected.versionId === version.id
    : !highlight || row.cells.some((cell) => cell.state === highlight);
  const words = useStrength(chosen ? 1 : 0.5);
  return (
    <View role="row" style={styles.row}>
      <View role="rowheader" style={[styles.nameCell, compact && styles.nameCellCompact]}>
        <Pressable
          role="button"
          aria-pressed={isSame(selected, whole)}
          onPress={() => {
            onSelect(whole);
          }}
          style={({ pressed }) => [
            styles.name,
            rowHeight !== undefined && { minHeight: rowHeight },
            pressed && styles.pressed,
          ]}
        >
          <Animated.View style={words}>
            <Text variant={compact ? "small" : "body"}>{version.title}</Text>
          </Animated.View>
        </Pressable>
      </View>
      {row.cells.map((cell) => {
        const square = { versionId: version.id, date: cell.date };
        const lit = selected !== null && covers(selected, version.id, cell.date);
        return (
          <View key={cell.date} role="cell" style={styles.dayCell}>
            <Square
              cell={cell}
              label={`${version.title}, ${dayHeading(cell.date, today)}: ${STATE_NAMES[cell.state]}${
                cell.observation ? `, ${cell.observation}` : ""
              }`}
              theme={theme}
              selected={isSame(selected, square)}
              lit={lit}
              rowHeight={rowHeight}
              // Selecting leaves one square, day or precept in full colour and pales the rest.
              strength={lit ? 1 : highlight && cell.state !== highlight ? 0.25 : selected ? 0.5 : 1}
              onPress={() => {
                onSelect(square);
              }}
            />
          </View>
        );
      })}
      {compact ? null : (
        <View role="cell" style={styles.countCell}>
          <Animated.View style={words}>
            <Text variant="small" style={styles.right}>
              {row.assessed ? `${row.stable}/${row.assessed}` : "–"}
            </Text>
          </Animated.View>
        </View>
      )}
    </View>
  );
}

/**
 * One day of one precept. The square gives under a press; the dot of an observation stays still.
 * While it stands out, a square with no status still shows itself, in grey.
 */
function Square({
  cell,
  label,
  theme,
  selected,
  lit,
  rowHeight,
  strength,
  onPress,
}: {
  cell: WeekCell;
  label: string;
  theme: Theme;
  selected: boolean;
  /** Selected, or part of a selected day or precept. */
  lit: boolean;
  rowHeight: number | undefined;
  /** How much of its colour shows, 0 to 1. */
  strength: number;
  onPress: () => void;
}) {
  const press = usePress(SQUARE_GIVE);
  const colour = useStrength(strength);
  const status = isStatus(cell.state) ? cell.state : null;
  const quiet = isQuiet(cell.state);
  return (
    <Animated.View style={colour}>
      <Pressable
        role="button"
        aria-pressed={selected}
        aria-label={label}
        onPress={onPress}
        {...press.handlers}
      >
        <Animated.View
          testID="square"
          style={[
            styles.square,
            rowHeight !== undefined && { height: rowHeight },
            status
              ? { backgroundColor: theme[status].background }
              : lit
                ? { backgroundColor: theme.chosen }
                : quiet
                  ? null
                  : { backgroundColor: theme.soft },
            press.style,
          ]}
        >
          <Text
            variant="label"
            aria-hidden
            color={status ? theme[status].ink : lit ? theme.ink : theme.muted}
          >
            {status ? LETTER[status] : cell.state === "not_assessed" ? "–" : ""}
          </Text>
        </Animated.View>
        {cell.observation ? (
          <View
            testID="observation-dot"
            style={[styles.dot, { backgroundColor: status ? theme[status].ink : theme.muted }]}
          />
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bold: { fontFamily: FONT.bold },
  row: { flexDirection: "row", alignItems: "center", gap: 3, paddingVertical: 1.5 },
  nameCell: { flexBasis: "28%", flexGrow: 0, flexShrink: 0, paddingRight: 8 },
  nameCellCompact: { flexBasis: "29%", paddingRight: 0 },
  name: { minHeight: 44, justifyContent: "center" },
  day: { minHeight: 44, justifyContent: "center" },
  pressed: { opacity: 0.6 },
  dayCell: { flex: 1 },
  countCell: { width: 44 },
  headerText: { textAlign: "center" },
  right: { textAlign: "right" },
  square: { height: ROW, alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute", top: 6, right: 6, width: 5, height: 5, borderRadius: 3 },
});
