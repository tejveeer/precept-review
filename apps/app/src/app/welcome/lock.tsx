import { Redirect } from "expo-router";
import { useAccount } from "../../data/account";
import { useFirstRun } from "../../data/first-run";
import { Button } from "../../ui/controls";
import { JournalKeyForm } from "../../ui/journal-key";
import { useStep, WelcomePage } from "../../ui/welcome-page";

/** Whether to encrypt the journal, with a key the person writes. Settings offers it again. */
export default function Encrypt() {
  const { start, setJournalKey } = useFirstRun();
  const step = useStep();
  const { local } = useAccount();
  // A journal that stays on this device is never sent, so there is nothing to encrypt it for yet.
  if (!start || local) return <Redirect href="/welcome" />;
  const go = (journalKey: string | null) => {
    setJournalKey(journalKey);
    step("/welcome/confirm");
  };
  return (
    <WelcomePage
      back="/welcome/time-zone"
      title="Encrypt your journal?"
      about="With a key of your own, everything you write is encrypted on this device before it’s saved. This is optional, and Settings can turn it on or off later."
    >
      <JournalKeyForm label="Encrypt my journal" onDone={go} />
      <Button
        label="Continue without encryption"
        onPress={() => {
          go(null);
        }}
      />
    </WelcomePage>
  );
}
