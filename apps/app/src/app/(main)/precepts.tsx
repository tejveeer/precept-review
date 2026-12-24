import {
  currentPreceptIds,
  currentVersions,
  isOrderCurrent,
  planChanges,
  todayIn,
  type PreceptEdit,
  type PreceptVersion,
} from "@precept-review/core";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../../data/account";
import { explain } from "../../data/errors";
import { LAST_DAY } from "../../data/journal-store";
import {
  EMPTY_DRAFT,
  usePreceptDraft,
  type PreceptText,
  type VersionDraft,
} from "../../data/precept-draft";
import { Button, Notice, Problem, Stack, Text, useTask } from "../../ui/controls";
import { explainChange, PreceptFields } from "../../ui/precept-fields";
import { PageTitle, Screen } from "../../ui/screen";
import { Sortable } from "../../ui/sortable";
import { useTheme } from "../../ui/theme";
import { TourTarget } from "../../ui/tour";

export default function Precepts() {
  const { versions, timeZone, store, changePrecepts, reorderPrecepts } = useAccount();
  const { draft, update } = usePreceptDraft();
  const { busy, problem, setProblem, run } = useTask(explain);
  const [saved, setSaved] = useState<string | null>(null);
  const [orderProblem, setOrderProblem] = useState<string | null>(null);
  const nextKey = useRef(draft.added.length);

  const today = todayIn(timeZone ?? "UTC");
  const shown = currentVersions(versions);
  const drafts = shown.filter((v) => draft.versions[v.id]);
  const unsaved = drafts.length + draft.added.length;
  const dirty = unsaved > 0;

  const ids = currentPreceptIds(versions);
  // Precepts added or removed on another device make a moved list out of date.
  const order = draft.order && isOrderCurrent(draft.order, ids) ? draft.order : ids;
  const listed = order.flatMap((id) => {
    const version = shown.find((v) => v.preceptId === id);
    return version ? [{ id, title: version.title, version }] : [];
  });
  // The order they had when the page opened, with newer ones after.
  const [first] = useState(ids);
  const place = (id: string) => (first.includes(id) ? first.indexOf(id) : first.length);
  const drawn = [...listed].sort((a, b) => place(a.id) - place(b.id) || (a.id < b.id ? -1 : 1));

  /** The newest order, and whether one is being saved. An order that is overtaken is not sent. */
  const moved = useRef<{ order: readonly string[] | null; saving: boolean }>({
    order: null,
    saving: false,
  });
  const saveOrder = async () => {
    const latest = moved.current;
    if (latest.saving) return;
    latest.saving = true;
    try {
      while (latest.order) {
        const next = latest.order;
        latest.order = null;
        await reorderPrecepts(next);
      }
    } catch (error) {
      latest.order = null;
      setOrderProblem(explain(error));
    }
    latest.saving = false;
    update({ order: null });
  };

  const clear = () => {
    setSaved(null);
    setProblem(null);
    setOrderProblem(null);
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
      assessments: await store.loadAssessments(today, LAST_DAY),
      today,
      edits,
    });
    if (!plan.ok) throw explainChange(plan.problem);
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
              <Button
                label="Add"
                next={!dirty}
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
                  kind="quiet"
                  label="Discard"
                  end
                  disabled={busy}
                  onPress={() => {
                    setAdded(key, null);
                  }}
                />
              </View>
              <PreceptFields
                text={text}
                disabled={busy}
                focus
                onChange={(next) => {
                  setAdded(key, next);
                }}
              />
            </Item>
          ))}
          <Problem message={orderProblem} />
          <TourTarget name="precepts">
            <Sortable
              items={listed}
              drawn={drawn}
              minHeight={44}
              disabled={busy}
              onChange={(next) => {
                clear();
                moved.current.order = next;
                update({ order: next });
              }}
              onDrop={() => {
                void saveOrder();
              }}
            >
              {({ version }) => (
                <VersionItem
                  version={version}
                  draft={draft.versions[version.id]}
                  disabled={busy}
                  onChange={(next) => {
                    setVersion(version.id, next);
                  }}
                />
              )}
            </Sortable>
          </TourTarget>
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
  const theme = useTheme();
  const removing = draft?.type === "remove";
  const text = { title: v.title, boundary: v.boundary ?? "" };
  return (
    <Item label={v.title} row>
      <View style={styles.top}>
        <View style={styles.words}>
          <Text variant="item" style={removing && styles.struck}>
            {v.title}
          </Text>
          {draft?.type === "edit" ? null : (
            <Text muted {...(v.boundary ? {} : { color: theme.faint })}>
              {v.boundary ?? "No boundary set"}
            </Text>
          )}
        </View>
        {draft ? (
          <Button
            kind="quiet"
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
              kind="quiet"
              label="Edit"
              accessibilityLabel={`Edit ${v.title}`}
              disabled={disabled}
              onPress={() => {
                onChange({ type: "edit", ...text });
              }}
            />
            <Button
              kind="quiet"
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
        <PreceptFields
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

function Item({
  label,
  row = false,
  children,
}: {
  label: string;
  /** Whether it is a row to drag, which has to hold the space under it. */
  row?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View role="group" aria-label={label} style={[styles.item, row && styles.row]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "flex-start", gap: 20 },
  bar: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  // Lines the title up with the handle and the buttons.
  words: { flex: 1, paddingTop: 8 },
  row: { paddingBottom: 24 },
  list: { gap: 36, marginTop: 8 },
  item: { gap: 12 },
  struck: { textDecorationLine: "line-through" },
});
