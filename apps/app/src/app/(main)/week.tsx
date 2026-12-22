import {
  buildWeek,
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
import { useAccount } from "../../data/account";
import { loadAssessments } from "../../data/api";
import { explain } from "../../data/errors";
import { useReviewDraft } from "../../data/review-draft";
import { Button, IconButton, Problem, Stack, Text } from "../../ui/controls";
import { dayColumn, dayHeading, shortDate, weekRange } from "../../ui/dates";
import { Loading, Screen } from "../../ui/screen";
import { STATUS_NAMES } from "../../ui/status-buttons";
import { FONT, useTheme, type Theme } from "../../ui/theme";

type Loaded =
  { monday: PlainDate; assessments: Assessment[] } | { monday: PlainDate; problem: string };

const LETTER: Record<Status, string> = { stable: "S", fragile: "F", breached: "B" };
const STATE_NAMES: Record<CellState, string> = {
  ...STATUS_NAMES,
  not_assessed: "Not assessed",
  not_yet_due: "Not yet due",
  not_in_effect: "Not in effect",
};
/** Narrower than this, the grid drops its dates and Stable column so the squares have room. */
const COMPACT_BELOW = 600;
const isStatus = (state: CellState): state is Status => state in LETTER;

export default function Week() {
  const theme = useTheme();
  const compact = useWindowDimensions().width < COMPACT_BELOW;
  const router = useRouter();
  const { versions, timeZone } = useAccount();
  const review = useReviewDraft();
  const today = todayIn(timeZone ?? "UTC");
  const thisWeek = weekStart(today);
  const monday =
    review.week && !isFutureWeek(review.week, today) ? weekStart(review.week) : thisWeek;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [highlight, setHighlight] = useState<Status | null>(null);
  const [selected, setSelected] = useState<{ versionId: string; date: PlainDate } | null>(null);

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
    review.setWeek(next);
  };

  const nav = (
    <View style={styles.nav}>
      <IconButton
        icon="‹"
        label="Previous week"
        onPress={() => {
          go(addDays(monday, -7));
        }}
      />
      <Text variant={compact ? "label" : "heading"} style={styles.grow}>
        {weekRange(monday, today)}
      </Text>
      {monday < thisWeek ? (
        <Button
          label="This week"
          onPress={() => {
            go(null);
          }}
        />
      ) : null}
      <IconButton
        icon="›"
        label="Next week"
        disabled={monday >= thisWeek}
        onPress={() => {
          go(addDays(monday, 7) === thisWeek ? null : addDays(monday, 7));
        }}
      />
    </View>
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

  const week = buildWeek(versions, loaded.assessments, monday, today);
  const pick = week.rows.flatMap((row) =>
    row.cells
      .filter((c) => selected?.versionId === row.version.id && selected.date === c.date)
      .map((cell) => ({ row, cell })),
  )[0];

  return (
    <Screen underHeader>
      <Stack>
        {nav}
        <View role="group" aria-label="Highlight a status" style={styles.key}>
          {(["stable", "fragile", "breached"] as const).map((status) => {
            const on = highlight === status;
            return (
              <Pressable
                key={status}
                role="button"
                aria-pressed={on}
                onPress={() => {
                  setHighlight(on ? null : status);
                }}
                style={[
                  styles.keyButton,
                  {
                    backgroundColor: theme[status].background,
                    borderColor: on ? theme.ink : "transparent",
                  },
                  highlight && !on && styles.dim,
                ]}
              >
                <Text variant="small" color={theme[status].ink} style={styles.bold}>
                  {STATUS_NAMES[status]} {week.counts[status]}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {week.rows.length === 0 ? (
          <Text muted>No precepts applied in this week.</Text>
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
                return (
                  <View
                    key={date}
                    role="columnheader"
                    aria-label={dayHeading(date, today)}
                    style={styles.dayCell}
                  >
                    <Text variant="small" muted numberOfLines={1} style={styles.headerText}>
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
              <View>
                <Text variant="label">
                  {pick.row.version.title}, {STATE_NAMES[pick.cell.state].toLowerCase()}
                </Text>
                <Text variant="small" muted>
                  {dayHeading(pick.cell.date, today)}
                  {pick.cell.observation ? ` · ${pick.cell.observation}` : ""}
                </Text>
                {compact && (pick.row.startsOn || pick.row.lastDay) ? (
                  <Text variant="small" muted>
                    Applies {effectiveDates(pick.row, today).join(", ")}
                  </Text>
                ) : null}
              </View>
              {pick.cell.canOpen ? (
                <View style={styles.start}>
                  <Button
                    label="Open this day"
                    onPress={() => {
                      review.setDay(pick.cell.date === today ? null : pick.cell.date);
                      router.replace("/day");
                    }}
                  />
                </View>
              ) : null}
            </Stack>
          ) : (
            <Text variant="small" muted>
              Select a square for details. A dot marks an observation.
            </Text>
          )}
        </View>
      </Stack>
    </Screen>
  );
}

/** "from Mon, Dec 21" and "until Wed, Dec 23", when they fall within the week. */
function effectiveDates(row: WeekRow, today: PlainDate): string[] {
  return [
    ...(row.startsOn ? [`from ${shortDate(row.startsOn, today)}`] : []),
    ...(row.lastDay ? [`until ${shortDate(row.lastDay, today)}`] : []),
  ];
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
  const label = [version.title, ...effectiveDates(row, today).map((d) => `(${d})`)].join(" ");
  return (
    <View role="row" style={styles.row}>
      <View
        role="rowheader"
        aria-label={label}
        style={[styles.nameCell, compact && styles.nameCellCompact]}
      >
        <Text variant="small" style={styles.bold}>
          {compact ? version.title : label}
        </Text>
      </View>
      {row.cells.map((cell) => {
        const status = isStatus(cell.state) ? cell.state : null;
        const isSelected = selected?.versionId === version.id && selected.date === cell.date;
        const quiet = cell.state === "not_in_effect" || cell.state === "not_yet_due";
        return (
          <View key={cell.date} role="cell" style={styles.dayCell}>
            <Pressable
              role="button"
              aria-pressed={isSelected}
              aria-label={`${version.title}, ${dayHeading(cell.date, today)}: ${STATE_NAMES[cell.state]}${
                cell.observation ? `, ${cell.observation}` : ""
              }`}
              onPress={() => {
                onSelect(cell);
              }}
              style={[
                styles.square,
                status
                  ? { backgroundColor: theme[status].background }
                  : quiet
                    ? null
                    : { borderWidth: 1, borderStyle: "dashed", borderColor: theme.outline },
                isSelected && { borderWidth: 3, borderStyle: "solid", borderColor: theme.ink },
                highlight && status !== highlight && styles.dim,
              ]}
            >
              <Text variant="label" aria-hidden color={status ? theme[status].ink : theme.muted}>
                {status ? LETTER[status] : cell.state === "not_assessed" ? "–" : ""}
              </Text>
              {cell.observation ? (
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: status ? theme[status].ink : theme.muted },
                  ]}
                />
              ) : null}
            </Pressable>
          </View>
        );
      })}
      {compact ? null : (
        <View role="cell" style={styles.countCell}>
          <Text variant="small" style={styles.right}>
            {row.assessed ? `${row.stable}/${row.assessed}` : "–"}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: "row", alignItems: "center", gap: 8 },
  grow: { flex: 1 },
  start: { alignItems: "flex-start" },
  key: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  keyButton: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 2,
    justifyContent: "center",
  },
  dim: { opacity: 0.25 },
  bold: { fontFamily: FONT.bold },
  row: { flexDirection: "row", alignItems: "center", gap: 2, paddingVertical: 2 },
  nameCell: { flexBasis: "28%", flexGrow: 0, flexShrink: 0, paddingRight: 4 },
  nameCellCompact: { flexBasis: "26%" },
  dayCell: { flex: 1 },
  countCell: { width: 44 },
  headerText: { fontSize: 12, lineHeight: 16, textAlign: "center" },
  center: { textAlign: "center" },
  right: { textAlign: "right" },
  square: {
    height: 44,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { position: "absolute", top: 5, right: 5, width: 6, height: 6, borderRadius: 3 },
  details: { minHeight: 96 },
});
