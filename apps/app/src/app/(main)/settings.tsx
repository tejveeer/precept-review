import { todayIn } from "@precept-review/core";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useAccount } from "../../data/account";
import { loadHistoryFile } from "../../data/api";
import { explain } from "../../data/errors";
import { useNews } from "../../data/meta";
import { saveFile } from "../../data/save-file";
import { signOut, useSession } from "../../data/session";
import { chooseAppearance, useAppearance } from "../../ui/appearance";
import { Button, Notice, Problem, Row, Stack, Text, useTask } from "../../ui/controls";
import { PageTitle, Screen } from "../../ui/screen";
import { TimeZonePicker } from "../../ui/time-zone";

/** Three groups of the same kind of line: what it is, how it stands, and one action. */
export default function Settings() {
  const session = useSession();
  const { timeZone, setTimeZone } = useAccount();
  const { admin } = useNews();
  const router = useRouter();
  const zone = timeZone ?? "UTC";
  const timeZoneTask = useTask(explain);
  const signOutTask = useTask(explain);
  return (
    <Screen underHeader>
      <Stack gap={40}>
        <PageTitle>Settings</PageTitle>
        <Group name="Preferences">
          <TimeZonePicker
            value={zone}
            disabled={timeZoneTask.busy}
            onChange={(next) => {
              timeZoneTask.run(() => setTimeZone(next));
            }}
          />
          <Problem message={timeZoneTask.problem} />
          <Appearance />
        </Group>
        <Group name="Your data">
          <ExportData timeZone={zone} />
          <StartOver />
        </Group>
        <Group name="Account">
          <Row name="Signed in as" detail={session?.user.email ?? ""}>
            <Button
              label="Sign out"
              end
              disabled={signOutTask.busy}
              onPress={() => {
                signOutTask.run(signOut);
              }}
            />
          </Row>
          <Problem message={signOutTask.problem} />
          {admin ? (
            <Row name="Admin" detail="This account is an admin.">
              <Button
                label="Open"
                end
                accessibilityLabel="Open admin"
                onPress={() => {
                  router.push("/admin");
                }}
              />
            </Row>
          ) : null}
        </Group>
      </Stack>
    </Screen>
  );
}

const Group = ({ name, children }: { name: string; children: ReactNode }) => (
  <View role="group" aria-label={name}>
    <Stack gap={20}>
      <Text variant="item" role="heading" aria-level={3}>
        {name}
      </Text>
      {children}
    </Stack>
  </View>
);

function Appearance() {
  const chosen = useAppearance();
  const other = chosen === "dark" ? "light" : "dark";
  return (
    <Row name="Appearance" detail={`${chosen === "dark" ? "Dark" : "Light"}, on this device.`}>
      <Button
        label={`Use ${other}`}
        end
        onPress={() => {
          chooseAppearance(other);
        }}
      />
    </Row>
  );
}

function ExportData({ timeZone }: { timeZone: string }) {
  const { busy, problem, run } = useTask(explain);
  return (
    <>
      <Row name="Save a copy" detail="Every precept and review you have saved.">
        <Button
          label={busy ? "Exporting…" : "Export"}
          end
          accessibilityLabel={busy ? "Exporting…" : "Export your data"}
          disabled={busy}
          onPress={() => {
            run(async () => {
              await saveFile(`precepts-${todayIn(timeZone)}.csv`, await loadHistoryFile());
            });
          }}
        />
      </Row>
      <Problem message={problem} />
    </>
  );
}

function StartOver() {
  const { eraseData } = useAccount();
  const { busy, problem, run } = useTask(explain);
  const [confirming, setConfirming] = useState(false);
  const router = useRouter();
  return (
    <>
      <Row name="Start over" detail="Erases every precept and review.">
        {confirming ? null : (
          <Button
            label="Erase"
            end
            accessibilityLabel="Erase all my data"
            onPress={() => {
              setConfirming(true);
            }}
          />
        )}
      </Row>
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
          <Problem message={problem} />
        </Notice>
      ) : null}
    </>
  );
}
