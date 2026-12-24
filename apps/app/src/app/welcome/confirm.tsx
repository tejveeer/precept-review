import * as Linking from "expo-linking";
import { Redirect, useRouter } from "expo-router";
import { Platform, StyleSheet, View } from "react-native";
import { useAccount } from "../../data/account";
import { explain } from "../../data/errors";
import { useFirstRun } from "../../data/first-run";
import { CAN_LOCK } from "../../data/journal";
import { planTour } from "../../data/tour";
import { Button, Problem, Row, Text, useTask } from "../../ui/controls";
import { explainChange } from "../../ui/precept-fields";
import { useStep, WelcomePage } from "../../ui/welcome-page";

/** Everything chosen, once more, before any of it is saved. */
export default function Confirm() {
  const account = useAccount();
  const router = useRouter();
  const step = useStep();
  const { start, precepts, timeZone, journalKey, plan } = useFirstRun();
  const canLock = CAN_LOCK && !account.local;
  const { busy, problem, run } = useTask(explain);
  if (!start || !timeZone) return <Redirect href="/welcome" />;

  const begin = async () => {
    const planned = plan();
    if (!planned.ok) throw explainChange(planned.problem);
    if (timeZone !== account.timeZone) await account.setTimeZone(timeZone);
    // Before the first precept is saved, so that nothing is ever stored readable. A lock without a
    // key chosen now is left over from an earlier try.
    if (journalKey !== null || account.lock !== null) await account.setLock(journalKey);
    // First, because the app opens as soon as there are precepts.
    await planTour(account.userId);
    await account.changePrecepts(planned.operations);
    router.replace("/");
  };

  return (
    <WelcomePage back={canLock ? "/welcome/lock" : "/welcome/time-zone"} title="All set?">
      <View style={styles.precepts}>
        <View role="list" style={styles.list}>
          {precepts
            .filter((precept) => !precept.removed)
            .map(({ key, text }) => (
              <View key={key} role="listitem">
                <Text variant="label">{text.title.trim()}</Text>
                {text.boundary.trim() ? <Text muted>{text.boundary.trim()}</Text> : null}
              </View>
            ))}
        </View>
        <Button
          label="Change"
          end
          accessibilityLabel="Change precepts"
          disabled={busy}
          onPress={() => {
            step("/welcome/precepts");
          }}
        />
      </View>
      <Row name="Time zone" detail={timeZone.replaceAll("_", " ")}>
        <Button
          label="Change"
          end
          accessibilityLabel="Change time zone"
          disabled={busy}
          onPress={() => {
            step("/welcome/time-zone");
          }}
        />
      </Row>
      {account.local ? (
        <Row
          name="Saved on this device"
          detail="To use it on your other devices too, sign in later from Settings."
        />
      ) : null}
      {canLock ? (
        <Row name="Encryption" detail={journalKey === null ? "Off" : "On, with your own key"}>
          <Button
            label="Change"
            end
            accessibilityLabel="Change encryption"
            disabled={busy}
            onPress={() => {
              step("/welcome/lock");
            }}
          />
        </Row>
      ) : null}
      <Text variant="small">
        By starting, you agree to the <PageLink to="/terms">terms</PageLink> and{" "}
        <PageLink to="/privacy">privacy policy</PageLink>.
      </Text>
      <Problem message={problem} />
      <Button
        kind="primary"
        label={busy ? "Saving…" : "Start reviewing"}
        disabled={busy}
        onPress={() => {
          run(begin);
        }}
      />
    </WelcomePage>
  );
}

/** A page of the public site, opened beside the app so that nothing chosen here is lost. */
function PageLink({ to, children }: { to: string; children: string }) {
  const web = { href: to, hrefAttrs: { target: "_blank" } };
  return (
    <Text
      variant="small"
      role="link"
      style={styles.link}
      {...(Platform.OS === "web"
        ? web
        : { onPress: () => void Linking.openURL(`https://precepts.me${to}`) })}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  precepts: { flexDirection: "row", alignItems: "flex-start", gap: 20 },
  list: { flex: 1, gap: 10 },
  link: { textDecorationLine: "underline" },
});
