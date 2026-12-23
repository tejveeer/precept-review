import { EIGHT_PRECEPTS, FIVE_PRECEPTS, planChanges, todayIn } from "@precept-review/core";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useAccount } from "../data/account";
import { explain } from "../data/errors";
import type { PreceptText } from "../data/precept-draft";
import { signOut } from "../data/session";
import { Choice, choiceRow } from "../ui/choice";
import { Button, Problem, Stack, Text, useTask } from "../ui/controls";
import { explainChange, PreceptFields } from "../ui/precept-fields";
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
        <StartingPrecepts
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
      <Stack gap={20}>
        {STATUSES.map(({ key, name, meaning }) => (
          <View key={key} style={styles.status}>
            <View style={[styles.name, { backgroundColor: theme[key].background }]}>
              <Text variant="label" color={theme[key].ink}>
                {name}
              </Text>
            </View>
            <Text>{meaning}</Text>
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

const LISTS = {
  five: { name: "Five precepts", precepts: FIVE_PRECEPTS },
  eight: { name: "Eight precepts", precepts: EIGHT_PRECEPTS },
} as const;
type ListName = keyof typeof LISTS;

interface Draft {
  /** The suggested title, or a number for one the person added. */
  key: string;
  text: PreceptText;
  removed: boolean;
}

/**
 * Either list, changed in place before anything is saved. Changes belong to a precept, not to a
 * list, so looking at the other list and coming back loses nothing.
 */
function StartingPrecepts({ onBack }: { onBack: () => void }) {
  const theme = useTheme();
  const account = useAccount();
  const router = useRouter();
  const [timeZone, setTimeZone] = useState(account.timeZone ?? deviceTimeZone);
  const [list, setList] = useState<ListName>("five");
  const [changed, setChanged] = useState<Readonly<Record<string, Omit<Draft, "key">>>>({});
  const [added, setAdded] = useState<readonly string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const nextKey = useRef(1);
  const { busy, problem, setProblem, run } = useTask(explain);

  const drafts: Draft[] = [...LISTS[list].precepts.map(({ title }) => title), ...added].map(
    (key) => ({
      key,
      ...(changed[key] ?? { text: { title: key, boundary: "" }, removed: false }),
    }),
  );
  const kept = drafts.filter((draft) => !draft.removed);

  const change = ({ key, ...rest }: Draft) => {
    setProblem(null);
    setChanged((current) => ({ ...current, [key]: rest }));
  };

  const start = async () => {
    const today = todayIn(timeZone);
    const plan = planChanges({
      versions: account.versions,
      assessments: [],
      today,
      edits: kept.map(({ text }) => ({ type: "add", ...text })),
    });
    if (!plan.ok) {
      const { problem: found } = plan;
      // Opens the one to correct, which may be closed.
      if ("edit" in found) setOpen(kept[found.edit]?.key ?? null);
      throw explainChange(found);
    }
    if (timeZone !== account.timeZone) await account.setTimeZone(timeZone);
    await account.changePrecepts(plan.operations);
    router.replace("/");
  };

  return (
    <Stack gap={24}>
      <Stack gap={8}>
        <Text variant="title">Your precepts</Text>
        <Text>Choose a starting point and make it your own. You can change it at any time.</Text>
      </Stack>
      <View role="group" aria-label="Starting point" style={choiceRow}>
        {(["five", "eight"] as const).map((name) => (
          <Choice
            key={name}
            label={LISTS[name].name}
            colour={{ background: theme.action, ink: theme.onAction }}
            on={list === name}
            disabled={busy}
            give={0.97}
            onPress={() => {
              setProblem(null);
              setOpen(null);
              setList(name);
            }}
          />
        ))}
      </View>
      <View role="list" style={styles.list}>
        {drafts.map((draft) => (
          <StartingPrecept
            key={draft.key}
            draft={draft}
            open={open === draft.key}
            disabled={busy}
            onOpen={(next) => {
              setOpen(next ? draft.key : null);
            }}
            onChange={change}
          />
        ))}
      </View>
      <Button
        label="Add your own"
        disabled={busy}
        onPress={() => {
          const key = String(nextKey.current++);
          change({ key, text: { title: "", boundary: "" }, removed: false });
          setAdded((current) => [...current, key]);
          setOpen(key);
        }}
      />
      <TimeZonePicker value={timeZone} onChange={setTimeZone} disabled={busy} />
      <Text variant="small" muted>
        By starting, you agree to the <PageLink to="/terms">terms</PageLink> and{" "}
        <PageLink to="/privacy">privacy policy</PageLink>.
      </Text>
      <Problem message={problem} />
      <Stack gap={12}>
        <Button
          kind="primary"
          label={busy ? "Saving…" : "Start with these"}
          disabled={busy || kept.length === 0}
          onPress={() => {
            run(start);
          }}
        />
        <Button label="Back" disabled={busy} onPress={onBack} />
      </Stack>
    </Stack>
  );
}

function StartingPrecept({
  draft,
  open,
  disabled,
  onOpen,
  onChange,
}: {
  draft: Draft;
  open: boolean;
  disabled: boolean;
  onOpen: (open: boolean) => void;
  onChange: (draft: Draft) => void;
}) {
  const { text, removed } = draft;
  const name = text.title.trim() || "New precept";
  return (
    <View role="listitem" style={styles.precept}>
      <View style={styles.line}>
        <View style={styles.words}>
          <Text variant="label" muted={removed} style={removed && styles.struck}>
            {name}
          </Text>
          {text.boundary.trim() && !open && !removed ? <Text muted>{text.boundary}</Text> : null}
        </View>
        {removed ? null : (
          <Button
            label={open ? "Done" : "Edit"}
            accessibilityLabel={open ? `Done with ${name}` : `Edit ${name}`}
            disabled={disabled}
            onPress={() => {
              onOpen(!open);
            }}
          />
        )}
        <Button
          label={removed ? "Undo" : "Remove"}
          end
          accessibilityLabel={removed ? `Undo removing ${name}` : `Remove ${name}`}
          disabled={disabled}
          onPress={() => {
            onOpen(false);
            onChange({ ...draft, removed: !removed });
          }}
        />
      </View>
      {open ? (
        <PreceptFields
          text={text}
          disabled={disabled}
          focus
          onChange={(next) => {
            onChange({ ...draft, text: next });
          }}
        />
      ) : null}
    </View>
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
  status: { gap: 4 },
  name: { alignSelf: "flex-start", paddingHorizontal: 14, paddingVertical: 8 },
  list: { gap: 4 },
  precept: { gap: 8 },
  line: { flexDirection: "row", alignItems: "center", gap: 16 },
  words: { flex: 1 },
  link: { textDecorationLine: "underline" },
  struck: { textDecorationLine: "line-through" },
});
