import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useAccount } from "../../data/account";
import { explain } from "../../data/errors";
import { signOut, useSession } from "../../data/session";
import { APPEARANCES, chooseAppearance, useAppearance } from "../../ui/appearance";
import { Choice, choiceRow } from "../../ui/choice";
import { Button, Notice, Problem, Stack, Text, useTask } from "../../ui/controls";
import { PageTitle, Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";
import { TimeZonePicker } from "../../ui/time-zone";

export default function Settings() {
  const session = useSession();
  const { timeZone, setTimeZone, eraseData } = useAccount();
  const { busy, problem, run } = useTask(explain);
  const [confirming, setConfirming] = useState(false);
  const router = useRouter();
  return (
    <Screen underHeader>
      <Stack gap={24}>
        <PageTitle>Settings</PageTitle>
        <Problem message={problem} />
        <Stack gap={4}>
          <TimeZonePicker
            value={timeZone ?? "UTC"}
            disabled={busy}
            onChange={(zone) => {
              run(() => setTimeZone(zone));
            }}
          />
          <Text variant="small" muted>
            This decides when your day ends.
          </Text>
        </Stack>
        <AppearancePicker />
        <Stack gap={0}>
          <Text variant="label">Signed in as</Text>
          <Text muted>{session?.user.email}</Text>
        </Stack>
        <Button
          label="Sign out"
          disabled={busy}
          onPress={() => {
            run(signOut);
          }}
        />
        <Stack gap={8}>
          <Text variant="label">Start over</Text>
          {confirming ? (
            <Notice>
              <Text>
                This permanently deletes all your precepts and reviews, on every device. It can’t be
                undone. You stay signed in and start again with the five precepts.
              </Text>
              <Button
                kind="primary"
                label={busy ? "Erasing…" : "Erase everything"}
                disabled={busy}
                onPress={() => {
                  run(async () => {
                    await eraseData();
                    router.replace("/welcome");
                  });
                }}
              />
              <Button
                label="Keep my data"
                disabled={busy}
                onPress={() => {
                  setConfirming(false);
                }}
              />
            </Notice>
          ) : (
            <Button
              label="Erase all my data"
              disabled={busy}
              onPress={() => {
                setConfirming(true);
              }}
            />
          )}
        </Stack>
      </Stack>
    </Screen>
  );
}

const APPEARANCE_NAMES = { device: "Device", light: "Light", dark: "Dark" } as const;

function AppearancePicker() {
  const theme = useTheme();
  const chosen = useAppearance();
  return (
    <Stack gap={4}>
      <Text variant="label">Appearance</Text>
      <View role="group" aria-label="Appearance" style={choiceRow}>
        {APPEARANCES.map((one) => (
          <Choice
            key={one}
            label={APPEARANCE_NAMES[one]}
            colour={{ background: theme.action, ink: theme.onAction }}
            on={chosen === one}
            onPress={() => {
              chooseAppearance(one);
            }}
          />
        ))}
      </View>
      <Text variant="small" muted>
        Device follows this device’s own setting. Your choice stays on this device.
      </Text>
    </Stack>
  );
}
