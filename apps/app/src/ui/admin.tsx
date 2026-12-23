import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { unlockAdmin } from "../data/admin";
import { explain } from "../data/errors";
import { Button, Field, Problem, Stack, Text, useTask } from "./controls";
import { Loading, PageTitle, Screen } from "./screen";
import { useTheme } from "./theme";

type State<T> =
  | { status: "loading" }
  | { status: "locked" }
  | { status: "failed"; message: string }
  | { status: "open"; data: T; at: Date };

async function attempt<T>(load: () => Promise<T | null>): Promise<State<T>> {
  try {
    const data = await load();
    return data === null ? { status: "locked" } : { status: "open", data, at: new Date() };
  } catch (error) {
    return { status: "failed", message: explain(error) };
  }
}

/**
 * Asks for the admin password when the database wants it, then shows the page. The database decides
 * who sees the numbers, not this screen. `load` must stay the same between renders.
 */
export function AdminPage<T>({
  title,
  under,
  load,
  children,
}: {
  title: string;
  /** Stays under the title while the page loads. */
  under?: ReactNode;
  load: () => Promise<T | null>;
  children: (data: T, at: Date, reload: () => Promise<void>) => ReactNode;
}) {
  const [state, setState] = useState<State<T>>({ status: "loading" });
  useEffect(() => {
    let current = true;
    void attempt(load).then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, [load]);
  const reload = async () => {
    setState(await attempt(load));
  };

  if (state.status === "loading")
    return (
      <Screen underHeader>
        <PageTitle>{title}</PageTitle>
        {under}
        <Loading />
      </Screen>
    );
  if (state.status === "locked") return <Unlock onUnlocked={reload} />;
  if (state.status === "failed")
    return (
      <Screen underHeader>
        <Stack>
          <PageTitle>{title}</PageTitle>
          {under}
          <Problem message={state.message} />
          <Button label="Try again" onPress={() => void reload()} />
        </Stack>
      </Screen>
    );
  return <Screen underHeader>{children(state.data, state.at, reload)}</Screen>;
}

/** The title, how fresh the page is, and a way to refresh it. */
export function AdminHeading({
  title,
  under,
  at,
  zone,
  reload,
}: {
  title: string;
  under?: ReactNode;
  at: Date;
  zone: string;
  reload: () => Promise<void>;
}) {
  const { busy, run } = useTask(explain);
  return (
    <View>
      <PageTitle
        actions={
          <Button
            end
            label="Refresh"
            disabled={busy}
            onPress={() => {
              run(reload);
            }}
          />
        }
      >
        {title}
      </PageTitle>
      {under}
      <Text variant="small" muted>
        Never shows what people write. Updated at{" "}
        {new Intl.DateTimeFormat("en-CA", { timeZone: zone, timeStyle: "short" }).format(at)}
      </Text>
    </View>
  );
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
        <PageTitle>Admin</PageTitle>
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

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Stack gap={12}>
    <Text variant="label" role="heading" aria-level={3}>
      {title}
    </Text>
    {children}
  </Stack>
);

export function Facts({ facts }: { facts: [name: string, value: string][] }) {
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
export function Table({
  label,
  columns,
  rows,
  wide = false,
}: {
  label: string;
  /** Gives the first column about half the width. */
  wide?: boolean;
  columns: string[];
  rows: {
    key: string;
    cells: (string | number)[];
    quiet?: boolean;
    note?: string;
    action?: ReactNode;
  }[];
}) {
  const theme = useTheme();
  // Five columns need all the room a phone has.
  const tight = columns.length > 4;
  const last = columns.length - 1;
  const numeric = (i: number) => typeof rows[0]?.cells[i] === "number";
  return (
    <View role="table" aria-label={label}>
      <View
        role="row"
        style={[styles.row, styles.head, tight && styles.tight, { borderColor: theme.outline }]}
      >
        {columns.map((name, i) => (
          <View
            key={name}
            role="columnheader"
            style={[
              styles.cell,
              i === 0 && (wide ? styles.wide : styles.first),
              i === last && !tight && styles.last,
            ]}
          >
            <Text variant="small" muted style={numeric(i) && styles.right}>
              {name}
            </Text>
          </View>
        ))}
      </View>
      {rows.map(({ key, cells, quiet = false, note, action }) => (
        <View
          key={key}
          role="row"
          style={[styles.row, tight && styles.tight, { borderColor: theme.line }]}
        >
          {cells.map((cell, i) => (
            <View
              key={columns[i]}
              role={i === 0 ? "rowheader" : "cell"}
              style={[
                styles.cell,
                i === 0 && (wide ? styles.wide : styles.first),
                i === last && !tight && styles.last,
              ]}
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
              {i === 0 ? action : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 8, borderBottomWidth: 1 },
  tight: { gap: 8 },
  head: { alignItems: "flex-end" },
  cell: { flex: 1, minWidth: 0 },
  first: { flex: 1.25 },
  wide: { flex: 2 },
  last: { flex: 0.8 },
  right: { textAlign: "right" },
  number: { fontVariant: ["tabular-nums"] },
});
