import {
  buildWeek,
  exampleWeek,
  isFutureWeek,
  todayIn,
  weekStart,
  addDays,
  type Assessment,
  type CellState,
  type PlainDate,
  type Status,
  type WeekCell,
  type WeekRow,
} from "@precept-review/core";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useAccount } from "../../data/account";
import { loadAssessments } from "../../data/api";
import { explain } from "../../data/errors";
import { useReviewDraft } from "../../data/review-draft";
import { useTour } from "../../data/tour";
import { Button, IconButton, Problem, Stack, Text } from "../../ui/controls";
import { dayColumn, dayHeading, weekRange } from "../../ui/dates";
import { SQUARE_GIVE, usePress } from "../../ui/press";
import { Loading, PageTitle, Screen } from "../../ui/screen";
import { STATUS_NAMES } from "../../ui/status-buttons";
import { FONT, useTheme, type Theme } from "../../ui/theme";
import { TourTarget } from "../../ui/tour";
import { blow } from "../../ui/wind";

type Loaded =
  { monday: PlainDate; assessments: Assessment[] } | { monday: PlainDate; problem: string };

const LETTER: Record<Status, string> = { stable: "S", fragile: "F", breached: "B" };
const STATE_NAMES: Record<CellState, string> = {
  ...STATUS_NAMES,
  not_assessed: "Not assessed",
  not_yet_due: "Not yet due",
  not_in_effect: "Not on your list",
};
/** Narrower than this, the grid drops its dates and Stable column so the squares have room. */
const COMPACT_BELOW = 600;
/** These squares are blank, so selecting one says why. */
const isQuiet = (state: CellState) => state === "not_in_effect" || state === "not_yet_due";
const isStatus = (state: CellState): state is Status => state in LETTER;

export default function Week() {
  const theme = useTheme();
  const compact = useWindowDimensions().width < COMPACT_BELOW;
  const router = useRouter();
  const touring = useTour().step?.example;
  const { versions, timeZone } = useAccount();
  const review = useReviewDraft();
  const today = todayIn(timeZone ?? "UTC");
  const thisWeek = weekStart(today);
  const monday =
    review.week && !isFutureWeek(review.week, today) ? weekStart(review.week) : thisWeek;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [highlight, setHighlight] = useState<Status | null>(null);
  const [picked, setSelected] = useState<{ versionId: string; date: PlainDate } | null>(null);

  useEffect(() => {
    let current = true;
    loadAssessments(monday, addDays(monday, 6)).then(
      (assessments) => {
        if (current) setLoaded({ monday, assessments });
      },
      (error: unknown) => {
        if (current) setLoaded({ monday, problem: explain(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [monday, versions, attempt]);

  const go = (next: PlainDate | null) => {
    setSelected(null);
    blow((next ?? thisWeek) < monday ? -1 : 1);
    review.setWeek(next);
  };

  const nav = (
    <PageTitle
      actions={
        <View style={styles.nav}>
          {monday < thisWeek ? (
            <View style={styles.thisWeek}>
              <Button
                label="This week"
                onPress={() => {
                  go(null);
                }}
              />
            </View>
          ) : null}
          <IconButton
            points="left"
            label="Previous week"
            onPress={() => {
              go(addDays(monday, -7));
            }}
          />
          <IconButton
            points="right"
            label="Next week"
            disabled={monday >= thisWeek}
            onPress={() => {
              go(addDays(monday, 7) === thisWeek ? null : addDays(monday, 7));
            }}
          />
        </View>
      }
    >
      {weekRange(monday, today)}
    </PageTitle>
  );

  if (loaded?.monday !== monday)
    return (
      <Screen underHeader>
        {nav}
        <Loading />
      </Screen>
    );
  if ("problem" in loaded)
    return (
      <Screen underHeader>
        <Stack>
          {nav}
          <Problem message={loaded.problem} />
          <Button
            label="Try again"
            onPress={() => {
              setAttempt((n) => n + 1);
            }}
          />
        </Stack>
      </Screen>
    );

  const example = touring ? exampleWeek(versions, monday) : null;
  const week = example?.week ?? buildWeek(versions, loaded.assessments, monday, today);
  // The tour opens a square by itself.
  const selected = picked ?? (touring === "observation" ? (example?.pick ?? null) : null);
  const pick = week.rows.flatMap((row) =>
    row.cells
      .filter((c) => selected?.versionId === row.version.id && selected.date === c.date)
      .map((cell) => ({ row, cell })),
  )[0];
  // A selected square points at its own day; otherwise the key points at every day it matches.
  const pointsAt = (date: PlainDate) =>
    selected
      ? selected.date === date
      : highlight !== null &&
        week.rows.some((row) => row.cells.some((c) => c.date === date && c.state === highlight));

  return (
    <Screen underHeader>
      <Stack>
        {nav}
        <TourTarget name="week">
          <TourTarget name="observation" style={styles.sheet}>
            <View role="group" aria-label="Highlight a status" style={styles.key}>
              {(["stable", "fragile", "breached"] as const).map((status) => {
                const on = highlight === status;
                return (
                  <Pressable
                    key={status}
                    role="button"
                    aria-pressed={on}
                    onPress={() => {
                      // The key takes over from a selected square, so nothing stays selected behind it.
                      setSelected(null);
                      setHighlight(on ? null : status);
                    }}
                    style={[styles.keyButton, highlight && !on && styles.dim]}
                  >
                    <View style={[styles.swatch, { backgroundColor: theme[status].background }]} />
                    <Text style={on && styles.bold}>
                      {STATUS_NAMES[status]} {week.counts[status]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {week.rows.length === 0 ? (
              <Text muted>No precepts on your list this week.</Text>
            ) : (
              <View role="table" aria-label={`Week of ${weekRange(monday, today)}`}>
                <View role="row" style={styles.row}>
                  <View
                    role="columnheader"
                    style={[styles.nameCell, compact && styles.nameCellCompact]}
                  >
                    <Text variant="small" muted>
                      Precept
                    </Text>
                  </View>
                  {week.dates.map((date) => {
                    const { weekday, day } = dayColumn(date);
                    const on = pointsAt(date);
                    return (
                      <View
                        key={date}
                        role="columnheader"
                        aria-label={dayHeading(date, today)}
                        style={styles.dayCell}
                      >
                        <Text
                          variant="small"
                          muted={!on}
                          numberOfLines={1}
                          style={[styles.headerText, on && styles.bold]}
                        >
                          {weekday}
                        </Text>
                        {compact ? null : (
                          <Text variant="small" muted numberOfLines={1} style={styles.headerText}>
                            {day}
                          </Text>
                        )}
                      </View>
                    );
                  })}
                  {compact ? null : (
                    <View role="columnheader" style={styles.countCell}>
                      <Text
                        variant="small"
                        muted
                        numberOfLines={1}
                        style={[styles.headerText, styles.right]}
                      >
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
                    onSelect={(cell) => {
                      setSelected(
                        selected?.versionId === row.version.id && selected.date === cell.date
                          ? null
                          : { versionId: row.version.id, date: cell.date },
                      );
                    }}
                  />
                ))}
              </View>
            )}
            <View role="status" style={styles.details}>
              {pick ? (
                <Stack gap={8}>
                  <View style={styles.detailsTop}>
                    {pick.cell.observation ? (
                      <Text variant="label" style={styles.grow}>
                        Observation
                      </Text>
                    ) : (
                      <Text muted style={styles.grow}>
                        {isQuiet(pick.cell.state) ? STATE_NAMES[pick.cell.state] : "No observation"}
                      </Text>
                    )}
                    {pick.cell.canOpen ? (
                      <Button
                        label="Open this day"
                        end
                        onPress={() => {
                          review.setDay(pick.cell.date === today ? null : pick.cell.date);
                          router.replace("/day");
                        }}
                      />
                    ) : null}
                  </View>
                  {/* Even gaps between paragraphs, however many blank lines were typed. */}
                  {pick.cell.observation?.split(/\n\s*\n/).map((paragraph, i) => (
                    <Text key={i}>{paragraph}</Text>
                  ))}
                </Stack>
              ) : week.rows.some((row) => row.assessed > 0) ? (
                <Text variant="small" muted>
                  Select a square for details. A dot marks an observation.
                </Text>
              ) : null}
            </View>
          </TourTarget>
        </TourTarget>
      </Stack>
    </Screen>
  );
}

function Row({
  row,
  today,
  compact,
  theme,
  highlight,
  selected,
  onSelect,
}: {
  row: WeekRow;
  today: PlainDate;
  compact: boolean;
  theme: Theme;
  highlight: Status | null;
  selected: { versionId: string; date: PlainDate } | null;
  onSelect: (cell: WeekCell) => void;
}) {
  const { version } = row;
  // Selecting a square, or a status in the key, also pales the names of the other precepts.
  const chosen = selected
    ? selected.versionId === version.id
    : !highlight || row.cells.some((cell) => cell.state === highlight);
  const words = useStrength(chosen ? 1 : 0.5);
  return (
    <View role="row" style={styles.row}>
      <View role="rowheader" style={[styles.nameCell, compact && styles.nameCellCompact]}>
        <Animated.View style={words}>
          <Text variant={compact ? "small" : "body"}>{version.title}</Text>
        </Animated.View>
      </View>
      {row.cells.map((cell) => {
        return (
          <View key={cell.date} role="cell" style={styles.dayCell}>
            <Square
              cell={cell}
              label={`${version.title}, ${dayHeading(cell.date, today)}: ${STATE_NAMES[cell.state]}${
                cell.observation ? `, ${cell.observation}` : ""
              }`}
              theme={theme}
              selected={selected?.versionId === version.id && selected.date === cell.date}
              // Selecting leaves one square in full colour and pales the rest.
              strength={
                selected?.versionId === version.id && selected.date === cell.date
                  ? 1
                  : highlight && cell.state !== highlight
                    ? 0.25
                    : selected
                      ? 0.5
                      : 1
              }
              onPress={() => {
                onSelect(cell);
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

/** Eases between full colour and pale. */
function useStrength(strength: number) {
  const shown = useSharedValue(strength);
  useEffect(() => {
    shown.set(withTiming(strength, { duration: 260 }));
  }, [shown, strength]);
  return useAnimatedStyle(() => ({ opacity: shown.get() }));
}

/**
 * One day of one precept. The square gives under a press; the dot of an observation stays still.
 * While selected, a square with no status still shows itself, in grey.
 */
function Square({
  cell,
  label,
  theme,
  selected,
  strength,
  onPress,
}: {
  cell: WeekCell;
  label: string;
  theme: Theme;
  selected: boolean;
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
            status
              ? { backgroundColor: theme[status].background }
              : selected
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
            color={status ? theme[status].ink : selected ? theme.ink : theme.muted}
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
  nav: { flexDirection: "row", alignItems: "center", marginRight: -14 },
  thisWeek: { marginRight: 8 },
  grow: { flex: 1 },
  sheet: { gap: 16 },
  key: { flexDirection: "row", flexWrap: "wrap", columnGap: 20 },
  keyButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  swatch: { width: 12, height: 12 },
  dim: { opacity: 0.25 },
  bold: { fontFamily: FONT.bold },
  row: { flexDirection: "row", alignItems: "center", gap: 3, paddingVertical: 1.5 },
  nameCell: { flexBasis: "28%", flexGrow: 0, flexShrink: 0, paddingRight: 8 },
  nameCellCompact: { flexBasis: "27%" },
  dayCell: { flex: 1 },
  countCell: { width: 44 },
  headerText: { textAlign: "center" },
  right: { textAlign: "right" },
  square: { height: 46, alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute", top: 6, right: 6, width: 5, height: 5, borderRadius: 3 },
  detailsTop: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 20 },
  details: { minHeight: 96 },
});
