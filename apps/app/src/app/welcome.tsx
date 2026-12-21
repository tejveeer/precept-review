import { LIMITS, planChanges, todayIn } from "@precept-review/core";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../data/account";
import { AppError, explain } from "../data/errors";
import { signOut } from "../data/session";
import { Button, Field, Problem, Stack, Text, useTask } from "../ui/controls";
import { Screen } from "../ui/screen";
import { TimeZonePicker } from "../ui/time-zone";
import { useTheme } from "../ui/theme";

const STATUSES = [
  { key: "stable", name: "Stable", meaning: "You kept the precept without real difficulty." },
  { key: "fragile", name: "Fragile", meaning: "You kept it, but it was close or took a struggle." },
  { key: "breached", name: "Breached", meaning: "You crossed the line you set." },
] as const;

const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export default function Welcome() {
  const [step, setStep] = useState<"statuses" | "precept">("statuses");
  return (
    <Screen>
      {step === "statuses" ? (
        <Statuses
          onNext={() => {
            setStep("precept");
          }}
        />
      ) : (
        <FirstPrecept
          onBack={() => {
            setStep("statuses");
          }}
        />
      )}
    </Screen>
  );
}

function Statuses({ onNext }: { onNext: () => void }) {
  const theme = useTheme();
  const { busy, problem, run } = useTask(explain);
  return (
    <Stack gap={24}>
      <Stack gap={8}>
        <Text variant="title">How it works</Text>
        <Text>
          A precept is a rule you choose for yourself. Each day, you judge how each one held:
        </Text>
      </Stack>
      <Stack gap={12}>
        {STATUSES.map(({ key, name, meaning }) => (
          <View key={key} style={[styles.status, { backgroundColor: theme[key].background }]}>
            <Text variant="label" color={theme[key].ink}>
              {name}
            </Text>
            <Text color={theme[key].ink}>{meaning}</Text>
          </View>
        ))}
      </Stack>
      <Text>You can add a short observation to any of them. A day you skip stays unassessed.</Text>
      <Problem message={problem} />
      <Stack gap={12}>
        <Button kind="primary" label="Create your first precept" onPress={onNext} />
        <Button
          label="Sign out"
          disabled={busy}
          onPress={() => {
            run(signOut);
          }}
        />
      </Stack>
    </Stack>
  );
}

function FirstPrecept({ onBack }: { onBack: () => void }) {
  const account = useAccount();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [boundary, setBoundary] = useState("");
  const [timeZone, setTimeZone] = useState(account.timeZone ?? deviceTimeZone);
  const { busy, problem, run } = useTask(explain);

  const save = async () => {
    const today = todayIn(timeZone);
    const plan = planChanges({
      versions: account.versions,
      assessments: [],
      today,
      applyFrom: today,
      edits: [{ type: "add", title, boundary }],
    });
    if (!plan.ok) {
      if (plan.problem.type === "title_missing") throw new AppError("Enter a title.");
      throw new AppError("That precept can’t be saved. Shorten it and try again.");
    }
    if (timeZone !== account.timeZone) await account.setTimeZone(timeZone);
    await account.changePrecepts(plan.operations);
    router.replace("/");
  };

  return (
    <Stack gap={24}>
      <Text variant="title">Your first precept</Text>
      <Field
        label="Title"
        hint="A short name, such as “Reading”."
        value={title}
        onChangeText={setTitle}
        maxLength={LIMITS.title}
        editable={!busy}
      />
      <Field
        label="Boundary (optional)"
        hint="The line you can judge at the end of the day, such as “10 pages before bed”."
        value={boundary}
        onChangeText={setBoundary}
        maxLength={LIMITS.boundary}
        editable={!busy}
      />
      <Stack gap={4}>
        <TimeZonePicker value={timeZone} onChange={setTimeZone} disabled={busy} />
        <Text variant="small" muted>
          This decides when your day ends. You can change it later.
        </Text>
      </Stack>
      <Problem message={problem} />
      <Stack gap={12}>
        <Button
          kind="primary"
          label={busy ? "Saving…" : "Save precept"}
          disabled={busy}
          onPress={() => {
            run(save);
          }}
        />
        <Button label="Back" disabled={busy} onPress={onBack} />
      </Stack>
    </Stack>
  );
}

const styles = StyleSheet.create({ status: { padding: 14, borderRadius: 8 } });
