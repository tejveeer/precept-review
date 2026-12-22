import {
  addDays,
  currentEntry,
  isFutureDay,
  LIMITS,
  markAllStable,
  planDaySave,
  pressStatus,
  rebaseDraft,
  saveDayEntries,
  savedDay,
  summarizeDay,
  todayIn,
  versionsForDay,
  editEntry,
  type Assessment,
  type DayDraft,
  type PlainDate,
} from "@precept-review/core";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../../data/account";
import { loadAssessments, saveDay } from "../../data/api";
import { AppError, explain } from "../../data/errors";
import { useReviewDraft } from "../../data/review-draft";
import { Button, Field, IconButton, Problem, Stack, Text, useTask } from "../../ui/controls";
import { dayHeading } from "../../ui/dates";
import { Loading, PageTitle, Screen } from "../../ui/screen";
import { StatusButtons } from "../../ui/status-buttons";
import { blow, stir } from "../../ui/wind";

type Loaded = { day: PlainDate; assessments: Assessment[] } | { day: PlainDate; problem: string };

export default function Day() {
  const { versions, timeZone, reload } = useAccount();
  const review = useReviewDraft();
  const today = todayIn(timeZone ?? "UTC");
  // A day picked before midnight, or before a time zone change, may now be in the future.
  const day = review.day && !isFutureDay(review.day, today) ? review.day : today;
  const draft = review.draftFor(day);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { busy, problem, setProblem, run } = useTask(explain);

  const [attempt, setAttempt] = useState(0);
  /** Whether the statuses are filling in one after another, from marking them all at once. */
  const [cascade, setCascade] = useState(false);

  // Also reloads when the precepts do, for example after coming back to the app.
  useEffect(() => {
    let current = true;
    loadAssessments(day, day).then(
      (assessments) => {
        if (current) setLoaded({ day, assessments });
      },
      (error: unknown) => {
        if (current) setLoaded({ day, problem: explain(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [day, versions, attempt]);

  const go = (next: PlainDate | null) => {
    setNotice(null);
    setProblem(null);
    blow((next ?? today) < day ? -1 : 1);
    review.setDay(next);
  };

  const nav = (
    <PageTitle
      actions={
        <View style={styles.nav}>
          {day < today ? (
            <View style={styles.today}>
              <Button
                label="Today"
                disabled={busy}
                onPress={() => {
                  go(null);
                }}
              />
            </View>
          ) : null}
          <IconButton
            points="left"
            label="Previous day"
            disabled={busy}
            onPress={() => {
              go(addDays(day, -1));
            }}
          />
          <IconButton
            points="right"
            label="Next day"
            disabled={busy || day >= today}
            onPress={() => {
              go(addDays(day, 1) === today ? null : addDays(day, 1));
            }}
          />
        </View>
      }
    >
      {dayHeading(day, today)}
    </PageTitle>
  );

  if (loaded?.day !== day)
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

  const saved = savedDay(loaded.assessments, day);
  const shown = versionsForDay(versions, loaded.assessments, day);
  const ids = shown.map((v) => v.id);
  // Drafts for precepts that are no longer listed, for example after a change on another device.
  const kept: DayDraft = Object.fromEntries(
    Object.entries(draft).filter(([id]) => ids.includes(id)),
  );
  const summary = summarizeDay(kept, saved, ids);
  const name = (id: string) => shown.find((v) => v.id === id)?.title ?? "A precept";
  const names = (list: string[]) => list.map(name).join(", ");

  const change = (next: DayDraft) => {
    setNotice(null);
    setProblem(null);
    review.setDraft(day, next);
  };

  const save = async () => {
    setNotice(null);
    const latest = await loadAssessments(day, day);
    setLoaded({ day, assessments: latest });
    const plan = planDaySave(kept, savedDay(latest, day));
    if (!plan.ok) {
      if (plan.problem === "changed_elsewhere") {
        review.setDraft(day, plan.draft);
        throw new AppError(
          `${names(plan.versionIds)} changed on another device. The newer review is shown, with your edits on top. Save again to keep them.`,
        );
      }
      if (plan.problem === "status_missing")
        throw new AppError(
          `Choose a status for ${names(plan.versionIds)} to keep the observation.`,
        );
      throw new AppError(`Keep each observation to ${LIMITS.observation} characters.`);
    }
    if (plan.writes.length === 0) {
      review.setDraft(day, {});
      setNotice("Nothing had changed.");
      return;
    }
    try {
      const rows = await saveDay(day, saveDayEntries(plan.writes, kept));
      setLoaded({ day, assessments: rows });
      review.setDraft(day, {});
      setNotice("Saved.");
    } catch (error) {
      const code = (error as { message?: string }).message;
      if (code === "changed_elsewhere") {
        // Saved on another device in the moment between checking and saving.
        const newer = await loadAssessments(day, day);
        setLoaded({ day, assessments: newer });
        review.setDraft(day, rebaseDraft(kept, savedDay(newer, day)));
        throw new AppError(
          "Something changed on another device just now. The newer review is shown, with your edits on top. Save again to keep them.",
        );
      }
      if (code === "not_in_effect" || code === "stale") await reload();
      throw error;
    }
  };

  const footer = (
    <>
      <Problem message={problem} />
      <View style={styles.bar}>
        <View style={styles.grow}>
          {notice ? (
            <Text variant="small" role="status">
              {notice}
            </Text>
          ) : null}
          <Text variant="small" muted>
            {summary.unsaved
              ? `${summary.unsaved} unsaved ${summary.unsaved === 1 ? "change" : "changes"}`
              : summary.notAssessed
                ? `${summary.notAssessed} not assessed`
                : ids.length
                  ? "All saved"
                  : ""}
          </Text>
        </View>
        <Button
          kind="primary"
          label={busy ? "Saving…" : "Save review"}
          disabled={busy || summary.unsaved === 0}
          onPress={() => {
            run(save);
          }}
        />
      </View>
    </>
  );

  return (
    <Screen underHeader footer={footer}>
      <Stack>
        {nav}
        {shown.length ? (
          <Button
            label="Mark all stable"
            disabled={busy}
            onPress={() => {
              setCascade(true);
              stir();
              change(markAllStable(kept, saved, ids));
            }}
          />
        ) : (
          <Text muted>No precepts applied on this day.</Text>
        )}
        <View style={styles.list}>
          {shown.map((v, i) => {
            const entry = currentEntry(kept, saved, v.id);
            return (
              <View key={v.id} role="group" aria-label={v.title} style={styles.item}>
                <View>
                  <Text variant="item">{v.title}</Text>
                  {v.boundary ? <Text muted>{v.boundary}</Text> : null}
                </View>
                <StatusButtons
                  label={`${v.title} status`}
                  value={entry.status}
                  disabled={busy}
                  delay={cascade ? i * 70 : 0}
                  onPress={(status) => {
                    setCascade(false);
                    change(pressStatus(kept, saved, v.id, status));
                  }}
                />
                <Field
                  label={`${v.title} observation`}
                  labelHidden
                  ruled
                  placeholder="Write an observation"
                  value={entry.observation}
                  maxLength={LIMITS.observation}
                  multiline
                  editable={!busy}
                  onChangeText={(observation) => {
                    change(editEntry(kept, saved, v.id, { observation }));
                  }}
                />
              </View>
            );
          })}
        </View>
      </Stack>
    </Screen>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: "row", alignItems: "center", marginRight: -14 },
  grow: { flex: 1 },
  today: { marginRight: 8 },
  // Space does the grouping, so there are no lines or boxes.
  list: { gap: 32, marginTop: 8 },
  item: { gap: 8 },
  bar: { flexDirection: "row", alignItems: "center", gap: 12 },
});
