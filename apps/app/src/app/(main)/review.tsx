import {
  addDays,
  buildMonth,
  buildWeek,
  exampleWeek,
  isFutureDay,
  monthDates,
  monthStart,
  todayIn,
  weekStart,
  type Assessment,
  type PlainDate,
  type Status,
} from "@precept-review/core";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useAccount } from "../../data/account";
import { loadAssessments } from "../../data/api";
import { explain } from "../../data/errors";
import { useReviewDraft } from "../../data/review-draft";
import { REVIEW_VIEWS, useDefaultView, type ReviewView } from "../../data/review-view";
import { useTour } from "../../data/tour";
import { Choice, choiceRow } from "../../ui/choice";
import { Button, IconButton, Problem, Stack, Text } from "../../ui/controls";
import { dayHeading, monthName, weekRange } from "../../ui/dates";
import { MONTH_WIDTH, MonthGrid } from "../../ui/month-grid";
import { SQUARE_GIVE } from "../../ui/press";
import { isQuiet, STATE_NAMES, StatusKey, type Selected } from "../../ui/review-squares";
import { Loading, PageTitle, Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";
import { TourTarget } from "../../ui/tour";
import { COMPACT_BELOW, WeekGrid } from "../../ui/week-grid";
import { blow } from "../../ui/wind";

interface Span {
  from: PlainDate;
  to: PlainDate;
}
type Loaded = (Span & { assessments: Assessment[] }) | (Span & { problem: string });

/** What differs between the two views. A week is known by its Thursday's month, as calendars do. */
const VIEWS: Record<
  ReviewView,
  {
    label: string;
    unit: string;
    start: (date: PlainDate) => PlainDate;
    dates: (start: PlainDate) => Span;
    title: (start: PlainDate, today: PlainDate) => string;
    /** The date that stands for this week or month when changing to the other view. */
    middle: (start: PlainDate) => PlainDate;
  }
> = {
  weekly: {
    label: "Weekly",
    unit: "week",
    start: weekStart,
    dates: (monday) => ({ from: monday, to: addDays(monday, 6) }),
    title: weekRange,
    middle: (monday) => addDays(monday, 3),
  },
  monthly: {
    label: "Monthly",
    unit: "month",
    start: monthStart,
    // Whole weeks, so that selecting any day has its week ready.
    dates: (first) => ({
      from: weekStart(first),
      to: addDays(weekStart(monthDates(first).at(-1) ?? first), 6),
    }),
    title: monthName,
    middle: (first) => addDays(first, 3),
  },
};

export default function ReviewTab() {
  const theme = useTheme();
  const router = useRouter();
  const compact = useWindowDimensions().width < COMPACT_BELOW;
  const touring = useTour().step?.example;
  const { versions, timeZone } = useAccount();
  const review = useReviewDraft();
  const defaultView = useDefaultView();
  // The tour shows a week, whichever view someone prefers.
  const view = touring ? "weekly" : (review.view ?? defaultView);
  const { unit, start: startOf, dates, title, middle } = VIEWS[view];
  const today = todayIn(timeZone ?? "UTC");
  const now = startOf(today);
  const start =
    review.around && !isFutureDay(startOf(review.around), today) ? startOf(review.around) : now;
  const { from, to } = dates(start);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [highlight, setHighlight] = useState<Status | null>(null);
  const [picked, setSelected] = useState<Selected | null>(null);

  useEffect(() => {
    let current = true;
    loadAssessments(from, to).then(
      (assessments) => {
        if (current) setLoaded({ from, to, assessments });
      },
      (error: unknown) => {
        if (current) setLoaded({ from, to, problem: explain(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [from, to, versions, attempt]);

  const go = (next: PlainDate | null) => {
    setSelected(null);
    blow((next ?? now) < start ? -1 : 1);
    review.setAround(next);
  };
  const show = (next: ReviewView) => {
    // The other view opens on the same time.
    review.setAround(picked?.date ?? (start === now ? null : middle(start)));
    review.setView(next);
    setSelected(null);
  };
  const beside = (days: PlainDate) => {
    const next = startOf(days);
    go(next === now ? null : middle(next));
  };

  // A month brings its weeks along, so a week opened from it is there at once.
  const ready = loaded && loaded.from <= from && loaded.to >= to ? loaded : null;
  return (
    <Screen underHeader>
      <Stack>
        <View>
          <PageTitle
            actions={
              <View style={styles.nav}>
                {start < now ? (
                  <View style={styles.now}>
                    <Button
                      label={`This ${unit}`}
                      onPress={() => {
                        go(null);
                      }}
                    />
                  </View>
                ) : null}
                <IconButton
                  points="left"
                  label={`Previous ${unit}`}
                  onPress={() => {
                    beside(addDays(start, -1));
                  }}
                />
                <IconButton
                  points="right"
                  label={`Next ${unit}`}
                  disabled={start >= now}
                  onPress={() => {
                    beside(addDays(start, view === "weekly" ? 7 : monthDates(start).length));
                  }}
                />
              </View>
            }
          >
            {title(start, today)}
          </PageTitle>
          <View style={styles.views}>
            <View role="group" aria-label="View" style={[choiceRow, styles.choices]}>
              {REVIEW_VIEWS.map((one) => (
                <Choice
                  key={one}
                  label={VIEWS[one].label}
                  colour={{ background: theme.action, ink: theme.onAction }}
                  on={view === one}
                  give={SQUARE_GIVE}
                  onPress={() => {
                    if (view !== one) show(one);
                  }}
                />
              ))}
            </View>
            <Button
              label="Change default"
              accessibilityLabel="Change default view, in Settings"
              end
              onPress={() => {
                router.replace("/settings");
              }}
            />
          </View>
        </View>
        {!ready ? (
          <Loading />
        ) : "problem" in ready ? (
          <>
            <Problem message={ready.problem} />
            <Button
              label="Try again"
              onPress={() => {
                setAttempt((n) => n + 1);
              }}
            />
          </>
        ) : view === "weekly" ? (
          weekly(ready.assessments)
        ) : (
          monthly(ready.assessments)
        )}
      </Stack>
    </Screen>
  );

  function weekly(assessments: Assessment[]) {
    const example = touring ? exampleWeek(versions, start) : null;
    const week = example?.week ?? buildWeek(versions, assessments, start, today);
    // The tour opens a square by itself.
    const selected = picked ?? (touring === "observation" ? (example?.pick ?? null) : null);
    return (
      <TourTarget name="week">
        <TourTarget name="observation" style={styles.sheet}>
          <StatusKey
            counts={week.counts}
            highlight={highlight}
            onHighlight={(status) => {
              // The key takes over from what is selected, so nothing stays selected behind it.
              setSelected(null);
              setHighlight(status);
            }}
          />
          {week.rows.length === 0 ? (
            <Text muted>No precepts on your list this week.</Text>
          ) : (
            <WeekGrid
              week={week}
              monday={start}
              today={today}
              highlight={highlight}
              selected={selected}
              onSelect={setSelected}
            />
          )}
          <View role="status" style={styles.details}>
            {selected ? details(week, selected) : null}
            {!selected && week.rows.some((row) => row.assessed > 0) ? (
              <Text variant="small" muted>
                Select a square for details. A dot marks an observation.
              </Text>
            ) : null}
          </View>
        </TourTarget>
      </TourTarget>
    );
  }

  /** What was written about one square. For a whole day, only which day it is. */
  function details(week: ReturnType<typeof buildWeek>, { versionId, date }: Selected) {
    const cells = week.rows
      .filter((row) => versionId === null || row.version.id === versionId)
      .flatMap((row) => row.cells.filter((c) => c.date === date));
    const [cell] = cells;
    if (!cell) return null;
    const observation = versionId === null ? null : cell.observation;
    return (
      <Stack gap={8}>
        <View style={styles.detailsTop}>
          {versionId === null ? (
            <Text variant="label" style={styles.grow}>
              {dayHeading(date, today)}
            </Text>
          ) : observation ? (
            <Text variant="label" style={styles.grow}>
              Observation
            </Text>
          ) : (
            <Text muted style={styles.grow}>
              {isQuiet(cell.state) ? STATE_NAMES[cell.state] : "No observation"}
            </Text>
          )}
          {cells.some((c) => c.canOpen) ? (
            <Button
              label="Open this day"
              end
              onPress={() => {
                review.setDay(date === today ? null : date);
                router.replace("/record");
              }}
            />
          ) : null}
        </View>
        {/* Even gaps between paragraphs, however many blank lines were typed. */}
        {observation?.split(/\n\s*\n/).map((paragraph, i) => (
          <Text key={i}>{paragraph}</Text>
        ))}
      </Stack>
    );
  }

  function monthly(assessments: Assessment[]) {
    const month = buildMonth(versions, assessments, start, today);
    const days = month.weeks.flat();
    const key = (
      <StatusKey
        counts={month.counts}
        highlight={highlight}
        stacked={!compact}
        onHighlight={setHighlight}
      />
    );
    const grid = (
      <MonthGrid
        month={month}
        date={start}
        today={today}
        highlight={highlight}
        onOpen={(date) => {
          review.setAround(date);
          review.setView("weekly");
          setHighlight(null);
          setSelected({ versionId: null, date });
        }}
      />
    );
    const hint = (
      <Text variant="small" muted>
        {days.some((day) => day && !isQuiet(day.state))
          ? "Select a day to see its precepts."
          : "No precepts on your list this month."}
      </Text>
    );
    // With room to spare, the key stands beside the calendar, so together they reach both edges.
    return compact ? (
      <View style={styles.sheet}>
        {key}
        {grid}
        {hint}
      </View>
    ) : (
      <View style={styles.spread}>
        <View style={styles.month}>{grid}</View>
        <View style={styles.side}>
          {key}
          {hint}
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  nav: { flexDirection: "row", alignItems: "center", marginRight: -14 },
  now: { marginRight: 8 },
  views: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 14,
    marginTop: 4,
  },
  grow: { flex: 1 },
  // Never narrower than its words, so on the smallest phones the link goes below.
  choices: { flexGrow: 1 },
  sheet: { gap: 16 },
  detailsTop: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 20 },
  details: { minHeight: 96 },
  spread: { flexDirection: "row", gap: 48, marginTop: 16 },
  month: { width: MONTH_WIDTH },
  side: { flex: 1, paddingTop: 22, gap: 16 },
});
