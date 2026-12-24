import { todayIn } from "@precept-review/core";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useAccount } from "../../data/account";
import { explain } from "../../data/errors";
import { CAN_LOCK } from "../../data/journal";
import type { JournalStore } from "../../data/journal-store";
import { useReviewDraft } from "../../data/review-draft";
import { chooseDefaultView, useDefaultView } from "../../data/review-view";
import { saveFile } from "../../data/save-file";
import { deleteAccount, signIn, signInProblem, signOut, useSession } from "../../data/session";
import { useTour } from "../../data/tour";
import { chooseAppearance, useAppearance } from "../../ui/appearance";
import { Button, Notice, Problem, Row, Stack, Text, useTask } from "../../ui/controls";
import { JournalKeyForm } from "../../ui/journal-key";
import { PageTitle, Screen } from "../../ui/screen";
import { TimeZonePicker } from "../../ui/time-zone";
import { TourTarget } from "../../ui/tour";

/** Three groups of the same kind of line: what it is, how it stands, and one action. */
export default function Settings() {
  const { timeZone, setTimeZone, local } = useAccount();
  const { start } = useTour();
  const zone = timeZone ?? "UTC";
  const timeZoneTask = useTask(explain);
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
          <DefaultView />
          <Row name="Tour" detail="A short look at each tab.">
            <Button label="Show" end accessibilityLabel="Show the tour" onPress={start} />
          </Row>
        </Group>

        <Group name="Your data">
          <TourTarget name="export">
            <ExportData timeZone={zone} />
          </TourTarget>
          {CAN_LOCK && !local ? <Encryption /> : null}
          <StartOver />
        </Group>
        <Group name="Account">
          {local ? (
            <TourTarget name="sign-in">
              <SignIn />
            </TourTarget>
          ) : (
            <>
              <SignedIn />
              <DeleteAccount timeZone={zone} />
            </>
          )}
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

/** For a journal that is only on this device. */
function SignIn() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const { busy, problem, run } = useTask(explain);
  return (
    <>
      <Row
        name="Not signed in"
        detail="Your journal is only on this device, and clearing the browser’s data erases it. Sign in to keep it in an account and use it on your other devices."
      >
        <Button
          label={busy ? "Opening…" : "Sign in"}
          end
          accessibilityLabel={busy ? "Opening…" : "Sign in with Google"}
          disabled={busy}
          onPress={() => {
            run(signIn);
          }}
        />
      </Row>
      <Problem message={problem ?? signInProblem(reason)} />
    </>
  );
}

function SignedIn() {
  const session = useSession();
  const { busy, problem, run } = useTask(explain);
  return (
    <>
      <Row name="Signed in as" detail={session?.user.email ?? ""}>
        <Button
          kind="quiet"
          label="Sign out"
          end
          disabled={busy}
          onPress={() => {
            run(signOut);
          }}
        />
      </Row>
      <Problem message={problem} />
    </>
  );
}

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

function DefaultView() {
  const chosen = useDefaultView();
  const { setView } = useReviewDraft();
  const other = chosen === "monthly" ? "weekly" : "monthly";
  return (
    <Row name="Review" detail={`Opens on the ${chosen} view, on this device.`}>
      <Button
        label={`Use ${other}`}
        accessibilityLabel={`Use ${other} view by default`}
        end
        onPress={() => {
          chooseDefaultView(other);
          // Review shows it from now on, whichever view was open there.
          setView(null);
        }}
      />
    </Row>
  );
}

const exportAll = async (store: JournalStore, timeZone: string) => {
  await saveFile(`precepts-${todayIn(timeZone)}.csv`, await store.loadHistoryFile());
};

function ExportData({ timeZone }: { timeZone: string }) {
  const { store } = useAccount();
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
            run(() => exportAll(store, timeZone));
          }}
        />
      </Row>
      <Problem message={problem} />
    </>
  );
}

function Encryption() {
  const { lock, setLock } = useAccount();
  const { busy, problem, run } = useTask(explain);
  const [open, setOpen] = useState(false);
  const on = lock !== null;
  const save = (journalKey: string | null) => {
    run(async () => {
      await setLock(journalKey);
      setOpen(false);
    });
  };
  return (
    <>
      <Row name="Encryption" detail={on ? "On, with your own key." : "Off."}>
        {open ? null : (
          <Button
            label={on ? "Change" : "Turn on"}
            end
            accessibilityLabel={on ? "Change encryption" : "Turn on encryption"}
            onPress={() => {
              setOpen(true);
            }}
          />
        )}
      </Row>
      {open ? (
        <Stack>
          <JournalKeyForm
            name={on ? "New key" : "Your key"}
            label={on ? "Use this key" : "Turn on encryption"}
            busy={busy}
            onDone={save}
          />
          {on ? (
            <Button
              label="Turn off encryption"
              disabled={busy}
              onPress={() => {
                save(null);
              }}
            />
          ) : null}
          <Button
            kind="quiet"
            label="Cancel"
            disabled={busy}
            onPress={() => {
              setOpen(false);
            }}
          />
          <Problem message={problem} />
        </Stack>
      ) : null}
    </>
  );
}

function StartOver() {
  const { eraseData, local } = useAccount();
  const { busy, problem, run } = useTask(explain);
  const [confirming, setConfirming] = useState(false);
  const router = useRouter();
  return (
    <>
      <Row name="Start over" detail="Erases every precept and review.">
        {confirming ? null : (
          <Button
            kind="quiet"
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
            {local
              ? "This permanently deletes all your precepts and reviews from this device. It can’t be undone."
              : "This permanently deletes all your precepts and reviews, on every device. It can’t be undone. You stay signed in and start again with the five precepts."}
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
            kind="quiet"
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

function DeleteAccount({ timeZone }: { timeZone: string }) {
  const { store } = useAccount();
  const deleting = useTask(explain);
  const exporting = useTask(explain);
  const [confirming, setConfirming] = useState(false);
  const busy = deleting.busy || exporting.busy;
  return (
    <>
      <Row name="Delete account" detail="Removes your account and your journal.">
        {confirming ? null : (
          <Button
            kind="quiet"
            label="Delete"
            end
            accessibilityLabel="Delete account"
            onPress={() => {
              setConfirming(true);
            }}
          />
        )}
      </Row>
      {confirming ? (
        <Notice>
          <Text>
            This permanently deletes your account, precepts and reviews. It can’t be undone. You may
            want to export a copy first. What you shared in Meta stays, no longer linked to you.
          </Text>
          <Button
            label={exporting.busy ? "Exporting…" : "Export a copy"}
            disabled={busy}
            onPress={() => {
              exporting.run(() => exportAll(store, timeZone));
            }}
          />
          <Problem message={exporting.problem} />
          <Button
            kind="primary"
            label={deleting.busy ? "Deleting…" : "Delete my account"}
            disabled={busy}
            onPress={() => {
              deleting.run(deleteAccount);
            }}
          />
          <Button
            kind="quiet"
            label="Keep my account"
            disabled={busy}
            onPress={() => {
              setConfirming(false);
            }}
          />
          <Problem message={deleting.problem} />
        </Notice>
      ) : null}
    </>
  );
}
