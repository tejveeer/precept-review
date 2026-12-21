import {
  addDays,
  currentPreceptIds,
  currentVersions,
  defaultApplyFrom,
  isCancelled,
  isOrderCurrent,
  LIMITS,
  planChanges,
  todayIn,
  type Assessment,
  type ChangeProblem,
  type PreceptEdit,
  type PreceptVersion,
} from "@precept-review/core";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../../data/account";
import { loadAssessmentsFrom } from "../../data/api";
import { AppError, explain } from "../../data/errors";
import {
  EMPTY_DRAFT,
  usePreceptDraft,
  type PreceptText,
  type VersionDraft,
} from "../../data/precept-draft";
import { Button, Checkbox, Field, Notice, Problem, Stack, Text, useTask } from "../../ui/controls";
import { DateField } from "../../ui/date-field";
import { shortDate } from "../../ui/dates";
import { ReorderList } from "../../ui/reorder-list";
import { Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";

export default function Precepts() {
  const { draft } = usePreceptDraft();
  return draft.order ? <Reorder order={draft.order} /> : <Edit />;
}

/** What the user must settle before a save can go ahead. */
type Question = Extract<
  ChangeProblem,
  { type: "change_has_assessments" | "removal_has_assessments" }
>;

function Edit() {
  const { versions, timeZone, changePrecepts } = useAccount();
  const { draft, update } = usePreceptDraft();
  const { busy, problem, setProblem, run } = useTask(explain);
  const [saved, setSaved] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [recent, setRecent] = useState<Assessment[]>([]);
  const nextKey = useRef(draft.added.length);

  const today = todayIn(timeZone ?? "UTC");
  const shown = currentVersions(versions, today);
  const editable = shown.filter((v) => v.retiredOn === null);
  const drafts = editable.filter((v) => draft.versions[v.id]);
  const dirty = drafts.length > 0 || draft.added.length > 0;
  const applyFrom = draft.applyFrom ?? defaultApplyFrom(recent, today);
  const canReorder = currentPreceptIds(versions, today).length > 1;
  const name = (id: string) => versions.find((v) => v.id === id)?.title ?? "A precept";
  const date = (d: string) => shortDate(d, today);

  // Only decides which date to suggest. Saving checks again.
  useEffect(() => {
    loadAssessmentsFrom(today).then(setRecent, () => undefined);
  }, [today]);

  const clear = () => {
    setSaved(null);
    setProblem(null);
    setQuestion(null);
  };
  const setVersion = (id: string, next: VersionDraft | null) => {
    clear();
    const rest = Object.fromEntries(Object.entries(draft.versions).filter(([key]) => key !== id));
    update({ versions: next ? { ...rest, [id]: next } : rest });
  };
  const setAdded = (key: number, text: PreceptText | null) => {
    clear();
    update({
      added: text
        ? draft.added.map((a) => (a.key === key ? { key, ...text } : a))
        : draft.added.filter((a) => a.key !== key),
    });
  };

  const save = async (options: { from?: string; move?: boolean } = {}) => {
    clear();
    const chosen = options.from ?? draft.applyFrom;
    const assessments = await loadAssessmentsFrom(chosen && chosen < today ? chosen : today);
    setRecent(assessments.filter((a) => a.date >= today));
    const from = chosen ?? defaultApplyFrom(assessments, today);
    // Never save with a date other than the one on screen.
    if (!options.from && from !== applyFrom)
      throw new AppError(
        `Today has been reviewed since, so changes now apply from ${date(from)}. Save again to confirm.`,
      );
    const edits: PreceptEdit[] = drafts.map((v): PreceptEdit => {
      const change = draft.versions[v.id];
      return change?.type === "edit"
        ? { ...change, versionId: v.id }
        : { type: "remove", versionId: v.id };
    });
    edits.push(
      ...draft.added.map(({ title, boundary }) => ({ type: "add" as const, title, boundary })),
    );
    const plan = planChanges({
      versions,
      assessments,
      today,
      applyFrom: from,
      edits,
      moveAssessments: options.move ?? false,
    });
    if (!plan.ok) {
      const { problem: found } = plan;
      switch (found.type) {
        case "change_has_assessments":
        case "removal_has_assessments":
          // Keeps the date the question is about.
          update({ applyFrom: from });
          setQuestion(found);
          return;
        case "before_start":
          throw new AppError(
            `${name(found.versionId)} started on ${date(found.startsOn)}. Choose that date or later.`,
          );
        case "title_missing":
          throw new AppError("Enter a title for each precept.");
        case "too_long":
          throw new AppError(`Keep each ${found.field} to ${found.limit} characters.`);
        case "title_taken":
          throw new AppError(`Two precepts would be called “${found.title}”.`);
        case "invalid_date":
          throw new AppError("Choose a valid date.");
        case "not_editable":
          throw new AppError("A precept changed on another device. Check it and try again.");
      }
    }
    if (plan.operations.length === 0) {
      update(EMPTY_DRAFT);
      setSaved("Nothing had changed.");
      return;
    }
    await changePrecepts(plan.operations);
    update(EMPTY_DRAFT);
    const dated = plan.operations.some((op) => op.type !== "update" && op.type !== "cancel");
    setSaved(dated ? `Saved. Changes apply from ${date(from)}.` : "Saved.");
  };

  const footer = dirty ? (
    <>
      <Problem message={problem} />
      {question ? (
        <QuestionPanel
          question={question}
          from={applyFrom}
          name={name}
          date={date}
          disabled={busy}
          onMove={() => {
            run(() => save({ move: true }));
          }}
          onDate={(next) => {
            update({ applyFrom: next });
            run(() => save({ from: next }));
          }}
        />
      ) : (
        <View style={styles.bar}>
          <View style={styles.grow}>
            <Text variant="small" muted>
              Changes apply from
            </Text>
            <DateField
              label="Changes apply from"
              value={applyFrom}
              today={today}
              disabled={busy}
              onChange={(next) => {
                clear();
                update({ applyFrom: next });
              }}
            />
          </View>
          <Button
            kind="primary"
            label={busy ? "Saving…" : "Save changes"}
            disabled={busy}
            onPress={() => {
              run(save);
            }}
          />
        </View>
      )}
    </>
  ) : undefined;

  return (
    <Screen underHeader footer={footer}>
      <Stack>
        {saved ? (
          <Notice>
            <Text>{saved}</Text>
          </Notice>
        ) : null}
        <View style={[styles.top, styles.center]}>
          <Text variant="heading" style={styles.grow}>
            Precepts in effect
          </Text>
          {canReorder && !dirty ? (
            <Button
              label="Reorder"
              onPress={() => {
                clear();
                update({ order: currentPreceptIds(versions, today) });
              }}
            />
          ) : null}
          <Button
            label="Add"
            accessibilityLabel="Add precept"
            disabled={busy}
            onPress={() => {
              clear();
              const key = nextKey.current++;
              update({ added: [...draft.added, { key, title: "", boundary: "" }] });
            }}
          />
        </View>
        <View>
          {draft.added.map(({ key, ...text }) => (
            <Item key={`new-${key}`} label="New precept">
              <View style={styles.top}>
                <Text variant="label" style={styles.grow}>
                  New precept
                </Text>
                <Button
                  label="Discard"
                  disabled={busy}
                  onPress={() => {
                    setAdded(key, null);
                  }}
                />
              </View>
              <Fields
                text={text}
                disabled={busy}
                focus
                onChange={(next) => {
                  setAdded(key, next);
                }}
              />
            </Item>
          ))}
          {shown.map((v) => (
            <VersionItem
              key={v.id}
              version={v}
              replaces={
                v.effectiveFrom !== null &&
                v.effectiveFrom > today &&
                versions.some(
                  (o) =>
                    o.preceptId === v.preceptId &&
                    o.retiredOn === v.effectiveFrom &&
                    !isCancelled(o),
                )
              }
              when={describeDates(v, today, date)}
              draft={draft.versions[v.id]}
              disabled={busy}
              onChange={(next) => {
                setVersion(v.id, next);
              }}
            />
          ))}
          {shown.length === 0 && draft.added.length === 0 ? (
            <Text muted>You have no precepts. Add one to start reviewing.</Text>
          ) : null}
        </View>
      </Stack>
    </Screen>
  );
}

function describeDates(v: PreceptVersion, today: string, date: (d: string) => string) {
  // It stops applying on `retiredOn`, so the last day is the one before.
  if (v.retiredOn) return `Until ${date(addDays(v.retiredOn, -1))}`;
  if (!v.effectiveFrom) return null;
  return `${v.effectiveFrom > today ? "Starts" : "Since"} ${date(v.effectiveFrom)}`;
}

function VersionItem({
  version: v,
  replaces,
  when,
  draft,
  disabled,
  onChange,
}: {
  version: PreceptVersion;
  /** Whether this is an upcoming change to a precept already in effect. */
  replaces: boolean;
  when: string | null;
  draft: VersionDraft | undefined;
  disabled: boolean;
  onChange: (draft: VersionDraft | null) => void;
}) {
  const removing = draft?.type === "remove";
  const text = { title: v.title, boundary: v.boundary ?? "" };
  return (
    <Item label={v.title}>
      <View style={styles.top}>
        <View style={styles.grow}>
          <Text variant="label" style={removing && styles.struck}>
            {v.title}
          </Text>
          <Text variant="small" muted>
            {v.boundary ?? "No boundary set"}
          </Text>
          {when ? (
            <Text variant="small" muted>
              {when}
            </Text>
          ) : null}
        </View>
        {v.retiredOn ? null : draft ? (
          <Button
            label={removing ? "Undo" : "Cancel"}
            disabled={disabled}
            onPress={() => {
              onChange(null);
            }}
          />
        ) : (
          <>
            <Button
              label="Edit"
              accessibilityLabel={`Edit ${v.title}`}
              disabled={disabled}
              onPress={() => {
                onChange({ type: "edit", wordingOnly: false, ...text });
              }}
            />
            <Button
              label="Remove"
              accessibilityLabel={`Remove ${v.title}`}
              disabled={disabled}
              onPress={() => {
                onChange({ type: "remove" });
              }}
            />
          </>
        )}
      </View>
      {removing ? (
        <Text variant="small">
          {replaces
            ? "This upcoming change will be cancelled, and the current version will carry on."
            : "This will be removed when you save. Past reviews are kept."}
        </Text>
      ) : null}
      {draft?.type === "edit" ? (
        <>
          <Fields
            text={draft}
            disabled={disabled}
            onChange={(next) => {
              onChange({ ...draft, ...next });
            }}
          />
          <Checkbox
            label="Only fixing the wording, same meaning"
            checked={draft.wordingOnly}
            disabled={disabled}
            onChange={(wordingOnly) => {
              onChange({ ...draft, wordingOnly });
            }}
          />
        </>
      ) : null}
    </Item>
  );
}

function Fields({
  text,
  onChange,
  disabled,
  focus = false,
}: {
  text: PreceptText;
  onChange: (text: PreceptText) => void;
  disabled: boolean;
  focus?: boolean;
}) {
  return (
    <Stack gap={12}>
      <Field
        label="Title"
        value={text.title}
        maxLength={LIMITS.title}
        editable={!disabled}
        autoFocus={focus}
        onChangeText={(title) => {
          onChange({ title, boundary: text.boundary });
        }}
      />
      <Field
        label="Boundary (optional)"
        value={text.boundary}
        maxLength={LIMITS.boundary}
        editable={!disabled}
        multiline
        onChangeText={(boundary) => {
          onChange({ title: text.title, boundary });
        }}
      />
    </Stack>
  );
}

function QuestionPanel({
  question,
  from,
  name,
  date,
  disabled,
  onMove,
  onDate,
}: {
  question: Question;
  from: string;
  name: (id: string) => string;
  date: (d: string) => string;
  disabled: boolean;
  onMove: () => void;
  onDate: (date: string) => void;
}) {
  if (question.type === "removal_has_assessments")
    return (
      <Notice>
        <Text>
          You have already reviewed {question.versionIds.map(name).join(", ")} on or after{" "}
          {date(from)}. To keep those reviews, the removal can start on{" "}
          {date(question.earliestDate)}. Nothing is saved yet.
        </Text>
        <Button
          kind="primary"
          label={`Remove from ${date(question.earliestDate)}`}
          disabled={disabled}
          onPress={() => {
            onDate(question.earliestDate);
          }}
        />
      </Notice>
    );
  const affected = question.versions
    .map(
      ({ versionId, count }) => `${name(versionId)} (${count === 1 ? "1 day" : `${count} days`})`,
    )
    .join(", ");
  return (
    <Notice>
      <Text>
        Already reviewed on or after {date(from)}: {affected}. Did you judge those days by the new
        meaning? Nothing is saved yet.
      </Text>
      <Button
        kind="primary"
        label="Yes, move them to the new version"
        disabled={disabled}
        onPress={onMove}
      />
      <Button
        label={`No, start on ${date(question.dateAfterLast)}`}
        disabled={disabled}
        onPress={() => {
          onDate(question.dateAfterLast);
        }}
      />
    </Notice>
  );
}

function Reorder({ order }: { order: readonly string[] }) {
  const { versions, timeZone, reorderPrecepts } = useAccount();
  const { update } = usePreceptDraft();
  const { busy, problem, run } = useTask(explain);
  const today = todayIn(timeZone ?? "UTC");
  const ids = currentPreceptIds(versions, today);
  // Precepts added or removed on another device make this list out of date.
  const list = isOrderCurrent(order, ids) ? order : ids;
  const shown = currentVersions(versions, today);
  return (
    <Screen
      underHeader
      footer={
        <>
          <Problem message={problem} />
          <View style={styles.bar}>
            <View style={styles.grow}>
              <Button
                label="Cancel"
                disabled={busy}
                onPress={() => {
                  update({ order: null });
                }}
              />
            </View>
            <View style={styles.grow}>
              <Button
                kind="primary"
                label={busy ? "Saving…" : "Save order"}
                disabled={busy}
                onPress={() => {
                  run(async () => {
                    await reorderPrecepts(list);
                    update({ order: null });
                  });
                }}
              />
            </View>
          </View>
        </>
      }
    >
      <Stack>
        <Text variant="heading">Reorder precepts</Text>
        <ReorderList
          disabled={busy}
          items={list.map((id) => ({
            id,
            title: shown.find((v) => v.preceptId === id)?.title ?? "",
          }))}
          onChange={(next) => {
            update({ order: next });
          }}
        />
      </Stack>
    </Screen>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View role="group" aria-label={label} style={[styles.item, { borderColor: theme.line }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  center: { alignItems: "center" },
  bar: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  grow: { flex: 1 },
  item: { borderTopWidth: 1, paddingVertical: 14, gap: 10 },
  struck: { textDecorationLine: "line-through" },
});
