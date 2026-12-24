import { currentVersions, daysReviewed, type DeviceJournal } from "@precept-review/core";
import { useState } from "react";
import { needsFirstRun, useAccount } from "../data/account";
import { explain } from "../data/errors";
import { CAN_LOCK } from "../data/journal";
import { signOut } from "../data/session";
import { Button, Notice, Problem, Stack, Text, useTask } from "./controls";
import { JournalKeyForm } from "./journal-key";
import { Screen } from "./screen";

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

/**
 * Asked once, right after signing in on a device that holds a journal. Nothing on it is sent before
 * the person says so, and nothing is erased from it before the account has it.
 */
export function MoveJournal({ device }: { device: DeviceJournal }) {
  const account = useAccount();
  const { busy, problem, setProblem, run } = useTask(explain);
  const [open, setOpen] = useState<"key" | "erase" | null>(null);
  const fresh = needsFirstRun(account);
  const move = (journalKey: string | null) => {
    run(() => account.moveJournal(journalKey));
  };
  const show = (part: typeof open) => {
    setProblem(null);
    setOpen(part);
  };
  const held = `${count(currentVersions(device.versions).length, "precept", "precepts")} and ${count(daysReviewed(device.assessments), "day", "days")} of reviews`;
  return (
    <Screen>
      <Stack gap={24}>
        <Stack gap={8}>
          <Text variant="title">
            {fresh ? "Save your journal to your account?" : "Add this journal to your account?"}
          </Text>
          <Text>
            This device has a journal with {held}.{" "}
            {fresh
              ? "In your account, it opens on every device where you sign in."
              : "Your account has one too, and nothing in it will be replaced. Precepts with the same name become one. If both have a review of a precept on the same day, your account’s is kept."}
          </Text>
        </Stack>
        <Problem message={problem} />
        {open === "key" ? (
          <Stack>
            <JournalKeyForm label="Encrypt and save" busy={busy} onDone={move} />
            <Button
              kind="quiet"
              label="Save without encryption"
              disabled={busy}
              onPress={() => {
                move(null);
              }}
            />
          </Stack>
        ) : open === "erase" ? (
          <Notice>
            <Text>
              This permanently erases the journal on this device. It can’t be undone. Your account
              stays as it is.
            </Text>
            <Button
              kind="primary"
              label={busy ? "Erasing…" : "Erase it from this device"}
              disabled={busy}
              onPress={() => {
                run(account.dropDeviceJournal);
              }}
            />
            <Button
              kind="quiet"
              label="Keep it"
              disabled={busy}
              onPress={() => {
                show(null);
              }}
            />
          </Notice>
        ) : (
          <>
            <Button
              kind="primary"
              label={busy ? "Saving…" : fresh ? "Save to my account" : "Add to my account"}
              disabled={busy}
              onPress={() => {
                move(null);
              }}
            />
            {fresh && CAN_LOCK ? (
              <Button
                label="Encrypt it with my own key first"
                disabled={busy}
                onPress={() => {
                  show("key");
                }}
              />
            ) : null}
            <Button
              label="Continue without it"
              disabled={busy}
              onPress={() => {
                show("erase");
              }}
            />
            <Button
              kind="quiet"
              label="Not now, sign out"
              disabled={busy}
              onPress={() => {
                run(signOut);
              }}
            />
          </>
        )}
      </Stack>
    </Screen>
  );
}
