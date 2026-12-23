import {
  addDays,
  weekStart,
  type Month,
  type MonthDay,
  type PlainDate,
  type Status,
} from "@precept-review/core";
import { Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Text } from "./controls";
import { dayColumn, dayHeading, monthName } from "./dates";
import { SQUARE_GIVE, usePress } from "./press";
import { isQuiet, isStatus, LETTER, STATE_NAMES, useStrength } from "./review-squares";
import { FONT, useTheme } from "./theme";

/** A calendar with one status for each day. Selecting a day opens it. */
export function MonthGrid({
  month,
  date,
  today,
  highlight,
  onOpen,
}: {
  month: Month;
  /** Any date in the month. */
  date: PlainDate;
  today: PlainDate;
  highlight: Status | null;
  onOpen: (date: PlainDate) => void;
}) {
  const monday = weekStart(date);
  return (
    <View role="table" aria-label={monthName(date, today)}>
      <View role="row" style={styles.row}>
        {Array.from({ length: 7 }, (_, i) => (
          <View key={i} role="columnheader" style={styles.cell}>
            <Text variant="small" muted numberOfLines={1} style={styles.weekday}>
              {dayColumn(addDays(monday, i)).weekday}
            </Text>
          </View>
        ))}
      </View>
      {month.weeks.map((days, week) => (
        <View key={week} role="row" style={styles.row}>
          {days.map((day, i) => (
            <View key={i} role="cell" style={styles.cell}>
              {day ? (
                <Day
                  day={day}
                  today={today}
                  strength={highlight && day.state !== highlight ? 0.25 : 1}
                  onPress={() => {
                    onOpen(day.date);
                  }}
                />
              ) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** One day. Days with nothing to see yet show only their number and can't be pressed. */
function Day({
  day,
  today,
  strength,
  onPress,
}: {
  day: MonthDay;
  today: PlainDate;
  strength: number;
  onPress: () => void;
}) {
  const theme = useTheme();
  const press = usePress(SQUARE_GIVE);
  const colour = useStrength(strength);
  const status = isStatus(day.state) ? day.state : null;
  const quiet = isQuiet(day.state);
  const partly = !status && day.assessed > 0;
  return (
    <Animated.View style={colour}>
      <Pressable
        role="button"
        aria-label={`${dayHeading(day.date, today)}: ${
          partly
            ? `${String(day.assessed)} of ${String(day.total)} assessed`
            : STATE_NAMES[day.state]
        }`}
        aria-disabled={quiet}
        disabled={quiet}
        onPress={onPress}
        {...press.handlers}
      >
        <Animated.View
          testID="day"
          style={[
            styles.square,
            status
              ? { backgroundColor: theme[status].background }
              : quiet
                ? null
                : { backgroundColor: theme.soft },
            press.style,
          ]}
        >
          <Text
            variant="small"
            aria-hidden
            color={status ? theme[status].ink : day.date === today ? theme.ink : theme.muted}
            style={day.date === today && styles.bold}
          >
            {dayColumn(day.date).day}
          </Text>
          <Text
            variant="label"
            aria-hidden
            color={status ? theme[status].ink : theme.muted}
            style={styles.letter}
          >
            {status
              ? LETTER[status]
              : partly
                ? `${String(day.assessed)}/${String(day.total)}`
                : quiet
                  ? ""
                  : "–"}
          </Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 3, paddingVertical: 1.5 },
  cell: { flex: 1 },
  weekday: { textAlign: "center" },
  square: { height: 56, paddingHorizontal: 6, paddingVertical: 3, justifyContent: "space-between" },
  letter: { textAlign: "right" },
  bold: { fontFamily: FONT.bold },
});
