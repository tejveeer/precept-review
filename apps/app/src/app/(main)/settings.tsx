import { useAccount } from "../../data/account";
import { explain } from "../../data/errors";
import { signOut, useSession } from "../../data/session";
import { Button, Problem, Stack, Text, useTask } from "../../ui/controls";
import { Screen } from "../../ui/screen";
import { TimeZonePicker } from "../../ui/time-zone";

export default function Settings() {
  const session = useSession();
  const { timeZone, setTimeZone } = useAccount();
  const { busy, problem, run } = useTask(explain);
  return (
    <Screen underHeader>
      <Stack gap={24}>
        <Text variant="heading">Settings</Text>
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
      </Stack>
    </Screen>
  );
}
