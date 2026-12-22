import { todayIn } from "@precept-review/core";
import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../../data/account";
import {
  changeAdminPassword,
  loadAdmin,
  lockAdmin,
  unlockAdmin,
  type AdminAccount,
  type Overview,
} from "../../data/admin";
import { explain } from "../../data/errors";
import { BUILD } from "../../data/report";
import { Button, Field, Notice, Problem, Stack, Text, useTask } from "../../ui/controls";
import { shortDate } from "../../ui/dates";
import { Loading, Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";

type State =
  | { status: "loading" }
  | { status: "locked" }
  | { status: "failed"; message: string }
  | { status: "open"; overview: Overview; accounts: AdminAccount[]; at: Date };

async function load(): Promise<State> {
  try {
    const loaded = await loadAdmin();
    return loaded ? { status: "open", ...loaded, at: new Date() } : { status: "locked" };
  } catch (error) {
    return { status: "failed", message: explain(error) };
  }
}

/** Not linked from anywhere. The database decides who sees the numbers, not this screen. */
export default function Admin() {
  const [state, setState] = useState<State>({ status: "loading" });
  useEffect(() => {
    let current = true;
    void load().then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, []);
  const reload = async () => {
    setState(await load());
  };

  if (state.status === "loading") return <Loading />;
  if (state.status === "locked") return <Unlock onUnlocked={reload} />;
  if (state.status === "failed")
    return (
      <Screen underHeader>
        <Stack>
          <Text variant="heading">Admin</Text>
          <Problem message={state.message} />
          <Button label="Try again" onPress={() => void reload()} />
        </Stack>
      </Screen>
    );
  return <Open overview={state.overview} accounts={state.accounts} at={state.at} reload={reload} />;
}

function Unlock({ onUnlocked }: { onUnlocked: () => Promise<void> }) {
  const { busy, problem, run } = useTask(explain);
  const [password, setPassword] = useState("");
  const submit = () => {
    if (!password) return;
    run(async () => {
      await unlockAdmin(password);
      await onUnlocked();
    });
  };
  return (
    <Screen underHeader>
      <Stack>
        <Text variant="heading">Admin</Text>
        <Problem message={problem} />
        <Field
          label="Admin password"
          secureTextEntry
          autoComplete="current-password"
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submit}
        />
        <Button
          kind="primary"
          label={busy ? "Opening…" : "Open"}
          disabled={busy || !password}
          onPress={submit}
        />
      </Stack>
    </Screen>
  );
}

function Open({
  overview,
  accounts,
  at,
  reload,
}: {
  overview: Overview;
  accounts: AdminAccount[];
  at: Date;
  reload: () => Promise<void>;
}) {
  const { timeZone } = useAccount();
  const { busy, problem, run } = useTask(explain);
  const zone = timeZone ?? "UTC";
  const today = todayIn(zone);
  const time = (value: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: zone, ...options }).format(value);
  /** The date a moment fell on, in the admin's time zone. */
  const day = (value: string) => todayIn(zone, new Date(value));
  return (
    <Screen underHeader>
      <Stack gap={32}>
        <Stack>
          <View style={styles.top}>
            <View style={styles.grow}>
              <Text variant="heading">Admin</Text>
              <Text variant="small" muted>
                Never shows what people write. Updated at {time(at, { timeStyle: "short" })}
              </Text>
            </View>
            <Button
              label="Refresh"
              disabled={busy}
              onPress={() => {
                run(reload);
              }}
            />
          </View>
          <Problem message={problem} />
          {overview.initial_password ? (
            <Notice>
              <Text>You’re using the initial password. You can change it below.</Text>
            </Notice>
          ) : null}
        </Stack>

        <Section title="People">
          <Facts
            facts={[
              ["Accounts", String(overview.accounts)],
              ["Finished setting up", String(overview.set_up)],
              ["Reviewed in the last 7 days", String(overview.reviewed_this_week)],
            ]}
          />
        </Section>

        <Section title="Accounts">
          <Table
            label="Accounts"
            columns={["Account", "Last active", "Days reviewing"]}
            rows={accounts.map((a, i) => ({
              key: String(i),
              cells: [a.email, shortDate(day(a.last_active_at), today), a.days_reviewing],
              note: `Joined ${shortDate(day(a.joined_at), today)}${a.set_up ? "" : ", not set up yet"}`,
            }))}
          />
          <Text variant="small" muted>
            Days reviewing counts the last 14 days.
            {overview.accounts > accounts.length
              ? ` Showing the ${String(accounts.length)} most recently active.`
              : ""}
          </Text>
        </Section>

        <Section title="Last 14 days">
          <Table
            label="Last 14 days"
            columns={["Day", "New accounts", "People reviewing", "Statuses saved"]}
            rows={overview.days.map((d) => ({
              key: d.date,
              cells: [shortDate(d.date, today), d.new_accounts, d.people, d.assessments],
              quiet: d.new_accounts + d.assessments === 0,
            }))}
          />
        </Section>

        <Section title="Errors in the last 14 days">
          {overview.errors.length === 0 ? (
            <Text>None reported.</Text>
          ) : (
            <Table
              label="Errors in the last 14 days"
              columns={["Error", "Screen", "Last seen", "Times"]}
              rows={overview.errors.map((e) => ({
                key: `${e.code} ${e.place} ${e.build}`,
                cells: [
                  e.code,
                  e.place,
                  `${time(new Date(e.last_at), {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}, version ${e.build}`,
                  e.count,
                ],
              }))}
            />
          )}
          <Text variant="small" muted>
            Failed sign-ins and lost connections can’t be reported here. Look for failed sign-ins in
            Supabase, under Logs, then Auth.
          </Text>
        </Section>

        <Section title="System">
          <Facts
            facts={[
              ["App version", BUILD],
              ["Database size", `${(overview.database_bytes / 1024 / 1024).toFixed(1)} MB`],
            ]}
          />
        </Section>

        <Section title="Password">
          <ChangePassword onChanged={reload} />
          <Button
            label="Lock this page"
            disabled={busy}
            onPress={() => {
              run(async () => {
                await lockAdmin();
                await reload();
              });
            }}
          />
        </Section>
      </Stack>
    </Screen>
  );
}

function ChangePassword({ onChanged }: { onChanged: () => Promise<void> }) {
  const { busy, problem, run } = useTask(explain);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  if (!open)
    return (
      <>
        {done ? (
          <Notice>
            <Text>Password changed. Anywhere else this page was open is now locked.</Text>
          </Notice>
        ) : null}
        <Button
          label="Change password"
          onPress={() => {
            setDone(false);
            setOpen(true);
          }}
        />
      </>
    );
  const close = () => {
    setCurrent("");
    setNext("");
    setOpen(false);
  };
  return (
    <>
      <Problem message={problem} />
      <Field
        label="Current password"
        secureTextEntry
        autoComplete="current-password"
        value={current}
        onChangeText={setCurrent}
      />
      <Field
        label="New password"
        secureTextEntry
        autoComplete="new-password"
        value={next}
        onChangeText={setNext}
      />
      <Button
        kind="primary"
        label={busy ? "Saving…" : "Save new password"}
        disabled={busy || !current || !next}
        onPress={() => {
          run(async () => {
            await changeAdminPassword(current, next);
            close();
            setDone(true);
            await onChanged();
          });
        }}
      />
      <Button label="Cancel" disabled={busy} onPress={close} />
    </>
  );
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Stack gap={12}>
    <Text variant="label" role="heading" aria-level={3}>
      {title}
    </Text>
    {children}
  </Stack>
);

function Facts({ facts }: { facts: [name: string, value: string][] }) {
  const theme = useTheme();
  return (
    <View>
      {facts.map(([name, value]) => (
        <View key={name} style={[styles.row, { borderColor: theme.line }]}>
          <Text style={styles.grow}>{name}</Text>
          <Text variant="label" style={styles.number}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The first column is wider, and numbers line up on the right. */
function Table({
  label,
  columns,
  rows,
}: {
  label: string;
  columns: string[];
  rows: { key: string; cells: (string | number)[]; quiet?: boolean; note?: string }[];
}) {
  const theme = useTheme();
  const last = columns.length - 1;
  const numeric = (i: number) => typeof rows[0]?.cells[i] === "number";
  return (
    <View role="table" aria-label={label}>
      <View role="row" style={[styles.row, styles.head, { borderColor: theme.outline }]}>
        {columns.map((name, i) => (
          <View
            key={name}
            role="columnheader"
            style={[styles.cell, i === 0 && styles.first, i === last && styles.last]}
          >
            <Text variant="small" muted style={numeric(i) && styles.right}>
              {name}
            </Text>
          </View>
        ))}
      </View>
      {rows.map(({ key, cells, quiet = false, note }) => (
        <View key={key} role="row" style={[styles.row, { borderColor: theme.line }]}>
          {cells.map((cell, i) => (
            <View
              key={columns[i]}
              role={i === 0 ? "rowheader" : "cell"}
              style={[styles.cell, i === 0 && styles.first, i === last && styles.last]}
            >
              <Text
                variant="small"
                muted={quiet}
                style={numeric(i) && [styles.right, styles.number]}
              >
                {cell}
              </Text>
              {i === 0 && note ? (
                <Text variant="small" muted>
                  {note}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 16 },
  grow: { flex: 1 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 8, borderBottomWidth: 1 },
  head: { alignItems: "flex-end" },
  cell: { flex: 1, minWidth: 0 },
  first: { flex: 1.25 },
  last: { flex: 0.8 },
  right: { textAlign: "right" },
  number: { fontVariant: ["tabular-nums"] },
});
