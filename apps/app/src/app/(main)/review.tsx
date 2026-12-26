import {
  addDays,
  buildMonth,
  buildWeek,
  exampleHistory,
  exampleMonth,
  exampleWeek,
  isFutureDay,
  monthDates,
  monthStart,
  monthsUntil,
  monthTallies,
  preceptTallies,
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
import { explain } from "../../data/errors";
import { useReviewDraft } from "../../data/review-draft";
import { REVIEW_VIEWS, useDefaultView, type ReviewView } from "../../data/review-view";
import { useTour } from "../../data/tour";
import { Choice, choiceRow } from "../../ui/choice";
import { Button, IconButton, Problem, Stack, Text } from "../../ui/controls";
import { monthName, weekRange } from "../../ui/dates";
import { MONTH_WIDTH, MonthGrid } from "../../ui/month-grid";
import { MonthPrecepts, MonthTrend } from "../../ui/month-practice";
import { SQUARE_GIVE } from "../../ui/press";
import { isQuiet, StatusKey, type Selected } from "../../ui/review-squares";
import { Loading, PageTitle, Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";
import { TourTarget } from "../../ui/tour";
import { WeekDetails } from "../../ui/week-details";
import { COMPACT_BELOW, ROW, WeekGrid } from "../../ui/week-grid";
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
    // Whole weeks, so that selecting any day has its week ready, and the months it is compared with.
    dates: (first) => ({
      from: monthsUntil(first)[0] ?? first,
      to: addDays(weekStart(monthDates(first).at(-1) ?? first), 6),
    }),
    title: monthName,
    middle: (first) => addDays(first, 3),
  },
};

export default function ReviewTab() {
  const theme = useTheme();
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const compact = width < COMPACT_BELOW;
  /** Low enough that the tour's words, the whole week and what is read below it fit together. */
  const tourRow = (rows: number) =>
    Math.max(26, Math.min(ROW, Math.floor((height - (compact ? 450 : 405)) / rows) - 3));
  const touring = useTour().step?.example;
  const {
    versions,
    timeZone,
    store: { loadAssessments },
  } = useAccount();
  const review = useReviewDraft();
  const defaultView = useDefaultView();
  // The tour shows both views in turn, whichever someone prefers.
  const view = touring
    ? touring === "month" || touring === "months"
      ? "monthly"
      : "weekly"
    : (review.view ?? defaultView);
  const { unit, start: startOf, dates, title, middle } = VIEWS[view];
  const today = todayIn(timeZone ?? "UTC");
  const now = startOf(today);
  const start =
    review.around && !isFutureDay(startOf(review.around), today) ? startOf(review.around) : now;
  const { from, to } = dates(start);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [highlight, setHighlight] = useState<Status | null>(null);
  /** Undefined until something is selected or deselected, which leaves it to the tour. */
  const [picked, setSelected] = useState<Selected | null>();
  /** The precept followed from month to month. It stays while moving between months. */
  const [followed, setFollowed] = useState<string | null>(null);
  const [toured, setToured] = useState(touring);
  if (touring !== toured) {
    setToured(touring);
    setSelected(undefined);
    setHighlight(null);
    setFollowed(null);
  }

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
  }, [from, to, versions, attempt, loadAssessments]);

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
              kind="quiet"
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
    // The tour selects something by itself.
    const suggested =
      touring === "square" || touring === "day" || touring === "precept"
        ? example?.[touring]
        : null;
    const selected = (picked === undefined ? suggested : picked) ?? null;
    return (
      <TourTarget name="week" style={styles.sheet}>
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
            rowHeight={touring ? tourRow(week.rows.length) : undefined}
            onSelect={setSelected}
          />
        )}
        <View role="status" style={styles.details}>
          {selected ? (
            <WeekDetails
              week={week}
              selected={selected}
              today={today}
              compact={compact}
              onOpenDay={(date) => {
                review.setDay(date === today ? null : date);
                router.replace("/record");
              }}
              onClear={() => {
                setSelected(null);
              }}
            />
          ) : null}
          {!selected && week.rows.some((row) => row.assessed > 0) ? (
            <Text variant="small" muted>
              Select a square, precept or day to read more. A dot marks an observation.
            </Text>
          ) : null}
        </View>
      </TourTarget>
    );
  }

  function monthly(assessments: Assessment[]) {
    const month = touring
      ? exampleMonth(versions, start)
      : buildMonth(versions, assessments, start, today);
    const days = month.weeks.flat();
    const history = touring ? exampleHistory(versions, start) : assessments;
    const precepts = preceptTallies(versions, history, start, today);
    // With only one month reviewed there is nothing to compare.
    const comparable =
      monthTallies(history, start, null).filter(({ assessed }) => assessed > 0).length > 1;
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
          // An example day has no week of its own to open.
          if (touring) return;
          review.setAround(date);
          review.setView("weekly");
          setHighlight(null);
          setSelected({ versionId: null, date });
        }}
      />
    );
    const hint = touring ? null : (
      <Text variant="small" muted>
        {days.some((day) => day && !isQuiet(day.state))
          ? "Select a day to see its precepts."
          : "No precepts on your list this month."}
      </Text>
    );
    // With room to spare, the key stands beside the calendar, so together they reach both edges.
    return (
      <Stack gap={32}>
        <TourTarget name="month" style={compact ? styles.sheet : styles.spread}>
          {compact ? (
            <>
              {key}
              {grid}
              {hint}
            </>
          ) : (
            <>
              <View style={styles.month}>{grid}</View>
              <View style={styles.side}>
                {key}
                {hint}
              </View>
            </>
          )}
        </TourTarget>
        {comparable ? (
          <TourTarget name="months">
            <MonthTrend
              months={monthTallies(history, start, followed)}
              open={start}
              name={versions.find(({ id }) => id === followed)?.title ?? null}
              highlight={highlight}
              onClear={() => {
                setFollowed(null);
              }}
            />
          </TourTarget>
        ) : null}
        {precepts.some(({ assessed }) => assessed > 0) ? (
          <MonthPrecepts
            rows={precepts}
            label={`Precepts in ${title(start, today)}`}
            compact={compact}
            highlight={highlight}
            followed={comparable ? followed : null}
            onFollow={comparable ? setFollowed : null}
          />
        ) : null}
      </Stack>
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
  // Never narrower than its words, so on the smallest phones the link goes below.
  choices: { flexGrow: 1 },
  sheet: { gap: 16 },
  details: { minHeight: 96 },
  spread: { flexDirection: "row", gap: 48, marginTop: 16 },
  month: { width: MONTH_WIDTH },
  side: { flex: 1, paddingTop: 22, gap: 16 },
});
