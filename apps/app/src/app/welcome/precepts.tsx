import { Redirect } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { STARTS, useFirstRun, type StartingPrecept } from "../../data/first-run";
import { Button, Problem, Text } from "../../ui/controls";
import { explainChange, PreceptFields } from "../../ui/precept-fields";
import { Sortable } from "../../ui/sortable";
import { useStep, WelcomePage } from "../../ui/welcome-page";

/** The chosen start, changed in place. */
export default function StartingPrecepts() {
  const { start, precepts, arrived, reorder, change, add, plan } = useFirstRun();
  const step = useStep();
  const [open, setOpen] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (!start) return <Redirect href="/welcome" />;

  const kept = precepts.filter((precept) => !precept.removed);
  const next = () => {
    const planned = plan();
    if (planned.ok) {
      step("/welcome/time-zone");
      return;
    }
    // Opens the one to correct, which may be closed.
    if ("edit" in planned.problem) setOpen(kept[planned.problem.edit]?.key ?? null);
    setProblem(explainChange(planned.problem).message);
  };

  return (
    <WelcomePage
      back="/welcome"
      title={start === "custom" ? "Your precepts" : STARTS[start].name}
      about={
        start === "custom" ? "Add the ones you keep." : "Edit, remove, or drag into your order."
      }
    >
      {precepts.length > 0 ? (
        <Sortable
          items={precepts.map(sortable)}
          drawn={arrived.map(sortable)}
          minHeight={48}
          onChange={reorder}
          onDrag={() => {
            setOpen(null);
          }}
        >
          {({ precept }) => (
            <Item
              precept={precept}
              open={open === precept.key}
              onOpen={(is) => {
                setOpen(is ? precept.key : null);
              }}
              onChange={(changed) => {
                setProblem(null);
                change(changed);
              }}
            />
          )}
        </Sortable>
      ) : null}
      <Button
        label="Add a precept"
        onPress={() => {
          setProblem(null);
          setOpen(add());
        }}
      />
      <Problem message={problem} />
      <Button kind="primary" label="Continue" disabled={kept.length === 0} onPress={next} />
    </WelcomePage>
  );
}

const nameOf = ({ text }: StartingPrecept) => text.title.trim() || "New precept";
const sortable = (precept: StartingPrecept) => ({
  id: precept.key,
  title: nameOf(precept),
  precept,
});

function Item({
  precept,
  open,
  onOpen,
  onChange,
}: {
  precept: StartingPrecept;
  open: boolean;
  onOpen: (open: boolean) => void;
  onChange: (precept: StartingPrecept) => void;
}) {
  const { text, removed } = precept;
  const name = nameOf(precept);
  return (
    <View style={styles.precept}>
      <View style={styles.line}>
        {/* The words open it too. Keyboards and screen readers have the Edit button. */}
        <Pressable
          tabIndex={-1}
          disabled={removed || open}
          onPress={() => {
            onOpen(true);
          }}
          style={styles.words}
        >
          <Text variant="label" muted={removed} style={removed && styles.struck}>
            {name}
          </Text>
          {text.boundary.trim() && !open && !removed ? <Text muted>{text.boundary}</Text> : null}
        </Pressable>
        {removed ? null : (
          <Button
            label={open ? "Done" : "Edit"}
            accessibilityLabel={open ? `Done with ${name}` : `Edit ${name}`}
            onPress={() => {
              onOpen(!open);
            }}
          />
        )}
        <Button
          label={removed ? "Undo" : "Remove"}
          end
          accessibilityLabel={removed ? `Undo removing ${name}` : `Remove ${name}`}
          onPress={() => {
            onOpen(false);
            onChange({ ...precept, removed: !removed });
          }}
        />
      </View>
      {open ? (
        <PreceptFields
          text={text}
          disabled={false}
          focus
          onChange={(next) => {
            onChange({ ...precept, text: next });
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  precept: { gap: 8, paddingBottom: 4 },
  line: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 16 },
  words: { flex: 1, minHeight: 44, justifyContent: "center" },
  struck: { textDecorationLine: "line-through" },
});
