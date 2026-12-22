import {
  currentPreceptIds,
  currentVersions,
  isOrderCurrent,
  LIMITS,
  planChanges,
  todayIn,
  type PreceptEdit,
  type PreceptVersion,
} from "@precept-review/core";
import { useRef, useState } from "react";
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
import { Button, Field, Notice, Problem, Stack, Text, useTask } from "../../ui/controls";
import { ReorderList } from "../../ui/reorder-list";
import { PageTitle, Screen } from "../../ui/screen";

export default function Precepts() {
  const { draft } = usePreceptDraft();
  return draft.order ? <Reorder order={draft.order} /> : <Edit />;
}

function Edit() {
  const { versions, timeZone, changePrecepts } = useAccount();
  const { draft, update } = usePreceptDraft();
  const { busy, problem, setProblem, run } = useTask(explain);
  const [saved, setSaved] = useState<string | null>(null);
  const nextKey = useRef(draft.added.length);

  const today = todayIn(timeZone ?? "UTC");
  const shown = currentVersions(versions);
  const drafts = shown.filter((v) => draft.versions[v.id]);
  const unsaved = drafts.length + draft.added.length;
  const dirty = unsaved > 0;
  const canReorder = currentPreceptIds(versions).length > 1;

  const clear = () => {
    setSaved(null);
    setProblem(null);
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

  const save = async () => {
    clear();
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
      assessments: await loadAssessmentsFrom(today),
      today,
      edits,
    });
    if (!plan.ok) {
      const { problem: found } = plan;
      switch (found.type) {
        case "title_missing":
          throw new AppError("Enter a title for each precept.");
        case "too_long":
          throw new AppError(
            `Keep each ${found.field === "title" ? "title" : "line"} to ${found.limit} characters.`,
          );
        case "title_taken":
          throw new AppError(`Two precepts would be called “${found.title}”.`);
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
    setSaved("Saved.");
  };

  const footer = dirty ? (
    <>
      <Problem message={problem} />
      <View style={styles.bar}>
        <Text variant="small" muted style={styles.grow}>
          {unsaved === 1 ? "1 unsaved change" : `${unsaved} unsaved changes`}
        </Text>
        <Button
          kind="primary"
          label={busy ? "Saving…" : "Save changes"}
          disabled={busy}
          onPress={() => {
            run(save);
          }}
        />
      </View>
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
        <PageTitle
          actions={
            <View style={styles.top}>
              {" "}
              {canReorder && !dirty ? (
                <Button
                  label="Reorder"
                  onPress={() => {
                    clear();
                    update({ order: currentPreceptIds(versions) });
                  }}
                />
              ) : null}
              <Button
                label="Add"
                end
                accessibilityLabel="Add precept"
                disabled={busy}
                onPress={() => {
                  clear();
                  const key = nextKey.current++;
                  update({ added: [...draft.added, { key, title: "", boundary: "" }] });
                }}
              />
            </View>
          }
        >
          Your precepts
        </PageTitle>
        <View style={styles.list}>
          {draft.added.map(({ key, ...text }) => (
            <Item key={`new-${key}`} label="New precept">
              <View style={styles.top}>
                <Text variant="item" style={styles.grow}>
                  New precept
                </Text>
                <Button
                  label="Discard"
                  end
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

function VersionItem({
  version: v,
  draft,
  disabled,
  onChange,
}: {
  version: PreceptVersion;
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
          <Text variant="item" style={removing && styles.struck}>
            {v.title}
          </Text>
          {draft?.type === "edit" ? null : (
            <Text muted>{v.boundary ? `Your line: ${v.boundary}` : "No line written"}</Text>
          )}
        </View>
        {draft ? (
          <Button
            label={removing ? "Undo" : "Cancel"}
            end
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
                onChange({ type: "edit", ...text });
              }}
            />
            <Button
              label="Remove"
              end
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
        <Text variant="small">This will be removed when you save. Past reviews are kept.</Text>
      ) : null}
      {draft?.type === "edit" ? (
        <Fields
          text={draft}
          disabled={disabled}
          onChange={(next) => {
            onChange({ type: "edit", ...next });
          }}
        />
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
        label="Your line (optional)"
        hint="What would count as breaching this precept, in your own words. You’ll see it each day as you choose a status."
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

function Reorder({ order }: { order: readonly string[] }) {
  const { versions, reorderPrecepts } = useAccount();
  const { update } = usePreceptDraft();
  const { busy, problem, run } = useTask(explain);
  const ids = currentPreceptIds(versions);
  // Precepts added or removed on another device make this list out of date.
  const list = isOrderCurrent(order, ids) ? order : ids;
  const shown = currentVersions(versions);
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
        </>
      }
    >
      <Stack>
        <PageTitle>Reorder precepts</PageTitle>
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
  return (
    <View role="group" aria-label={label} style={styles.item}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "flex-start", gap: 20 },
  bar: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  list: { gap: 36, marginTop: 8 },
  item: { gap: 12 },
  struck: { textDecorationLine: "line-through" },
});
