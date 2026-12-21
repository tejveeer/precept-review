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
import {
  Button,
  Field,
  IconButton,
  Notice,
  Problem,
  Stack,
  Text,
  useTask,
} from "../../ui/controls";
import { dayHeading } from "../../ui/dates";
import { Loading, Screen } from "../../ui/screen";
import { StatusButtons } from "../../ui/status-buttons";
import { useTheme } from "../../ui/theme";

type Loaded = { day: PlainDate; assessments: Assessment[] } | { day: PlainDate; problem: string };

export default function Day() {
  const theme = useTheme();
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
    review.setDay(next);
  };

  const nav = (
    <View style={styles.nav}>
      <IconButton
        icon="‹"
        label="Previous day"
        disabled={busy}
        onPress={() => {
          go(addDays(day, -1));
        }}
      />
      <Text variant="heading" style={styles.grow}>
        {dayHeading(day, today)}
      </Text>
      {day < today ? (
        <Button
          label="Today"
          disabled={busy}
          onPress={() => {
            go(null);
          }}
        />
      ) : null}
      <IconButton
        icon="›"
        label="Next day"
        disabled={busy || day >= today}
        onPress={() => {
          go(addDays(day, 1) === today ? null : addDays(day, 1));
        }}
      />
    </View>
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
        <Text variant="small" muted style={styles.grow}>
          {summary.unsaved
            ? `${summary.unsaved} unsaved ${summary.unsaved === 1 ? "change" : "changes"}`
            : summary.notAssessed
              ? `${summary.notAssessed} not assessed`
              : ids.length
                ? "All saved"
                : ""}
        </Text>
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
        {notice ? (
          <Notice>
            <Text>{notice}</Text>
          </Notice>
        ) : null}
        {shown.length ? (
          <View style={styles.start}>
            <Button
              label="Mark all stable"
              disabled={busy}
              onPress={() => {
                change(markAllStable(kept, saved, ids));
              }}
            />
          </View>
        ) : (
          <Text muted>No precepts applied on this day.</Text>
        )}
        <View>
          {shown.map((v) => {
            const entry = currentEntry(kept, saved, v.id);
            return (
              <View
                key={v.id}
                role="group"
                aria-label={v.title}
                style={[styles.item, { borderColor: theme.line }]}
              >
                <View>
                  <Text variant="label">{v.title}</Text>
                  {v.boundary ? (
                    <Text variant="small" muted>
                      {v.boundary}
                    </Text>
                  ) : null}
                </View>
                <StatusButtons
                  label={`${v.title} status`}
                  value={entry.status}
                  disabled={busy}
                  onPress={(status) => {
                    change(pressStatus(kept, saved, v.id, status));
                  }}
                />
                <Field
                  label={`${v.title} observation`}
                  labelHidden
                  placeholder="Observation (optional)"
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
  nav: { flexDirection: "row", alignItems: "center", gap: 8 },
  grow: { flex: 1 },
  start: { alignItems: "flex-start" },
  item: { borderTopWidth: 1, paddingVertical: 14, gap: 10 },
  bar: { flexDirection: "row", alignItems: "center", gap: 12 },
});
