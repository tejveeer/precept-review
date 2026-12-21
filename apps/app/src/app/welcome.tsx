import { FIVE_PRECEPTS, planChanges, todayIn } from "@precept-review/core";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../data/account";
import { explain } from "../data/errors";
import { signOut } from "../data/session";
import { Button, Problem, Stack, Text, useTask } from "../ui/controls";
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
  const [step, setStep] = useState<"statuses" | "precepts">("statuses");
  return (
    <Screen>
      {step === "statuses" ? (
        <Statuses
          onNext={() => {
            setStep("precepts");
          }}
        />
      ) : (
        <FivePrecepts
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
        <Text>A precept is a training you take on. Each day, you judge how each one held:</Text>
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
        <Button kind="primary" label="Continue" onPress={onNext} />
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

function FivePrecepts({ onBack }: { onBack: () => void }) {
  const theme = useTheme();
  const account = useAccount();
  const router = useRouter();
  const [timeZone, setTimeZone] = useState(account.timeZone ?? deviceTimeZone);
  const { busy, problem, run } = useTask(explain);

  const start = async () => {
    const today = todayIn(timeZone);
    const plan = planChanges({
      versions: account.versions,
      assessments: [],
      today,
      applyFrom: today,
      edits: FIVE_PRECEPTS.map((precept) => ({ type: "add", ...precept })),
    });
    if (!plan.ok) throw new Error(plan.problem.type);
    if (timeZone !== account.timeZone) await account.setTimeZone(timeZone);
    await account.changePrecepts(plan.operations);
    router.replace("/");
  };

  return (
    <Stack gap={24}>
      <Stack gap={8}>
        <Text variant="title">The five precepts</Text>
        <Text>
          You start with these. You can reword them to match your own practice or tradition, and add
          or remove precepts, at any time.
        </Text>
      </Stack>
      <View role="list">
        {FIVE_PRECEPTS.map(({ title, boundary }) => (
          <View key={title} role="listitem" style={[styles.precept, { borderColor: theme.line }]}>
            <Text variant="label">{title}</Text>
            <Text variant="small" muted>
              {boundary}
            </Text>
          </View>
        ))}
      </View>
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
          label={busy ? "Saving…" : "Start with these"}
          disabled={busy}
          onPress={() => {
            run(start);
          }}
        />
        <Button label="Back" disabled={busy} onPress={onBack} />
      </Stack>
    </Stack>
  );
}

const styles = StyleSheet.create({
  status: { padding: 14, borderRadius: 8 },
  precept: { borderTopWidth: 1, paddingVertical: 12 },
});
