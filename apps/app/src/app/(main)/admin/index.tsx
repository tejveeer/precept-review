import { todayIn } from "@precept-review/core";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useAccount } from "../../../data/account";
import {
  changeAdminPassword,
  loadOverview,
  lockAdmin,
  setAdmin,
  type Overview,
} from "../../../data/admin";
import { explain } from "../../../data/errors";
import { useNews } from "../../../data/meta";
import { BUILD } from "../../../data/report";
import { AdminHeading, AdminPage, Facts, Section, Table } from "../../../ui/admin";
import { Button, Field, Notice, Problem, Stack, Text, useTask } from "../../../ui/controls";
import { shortDate } from "../../../ui/dates";
import { MetaPages } from "../../../ui/meta-pages";

/**
 * Observability, the second page of Meta for admin accounts. Anyone else needs to know the address
 * and the password.
 */
export default function Admin() {
  const { admin } = useNews();
  return (
    <AdminPage title={admin ? "Meta" : "Admin"} under={<MetaPages />} load={loadOverview}>
      {(overview, at, reload) => <Contents overview={overview} at={at} reload={reload} />}
    </AdminPage>
  );
}

function Contents({
  overview,
  at,
  reload,
}: {
  overview: Overview;
  at: Date;
  reload: () => Promise<void>;
}) {
  const router = useRouter();
  const { userId, timeZone } = useAccount();
  const { admin, refresh } = useNews();
  const { busy, problem, run } = useTask(explain);
  const zone = timeZone ?? "UTC";
  const today = todayIn(zone);
  const time = (value: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: zone, ...options }).format(value);
  return (
    <Stack gap={32}>
      <Stack>
        <AdminHeading
          title={admin ? "Meta" : "Admin"}
          under={<MetaPages />}
          at={at}
          zone={zone}
          reload={reload}
        />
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
        <Button
          label="View accounts"
          onPress={() => {
            router.push("/admin/accounts");
          }}
        />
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

      <Section title="Access">
        <ChangePassword onChanged={reload} />
        {admin ? null : (
          <>
            <Button
              label="Make this account an admin"
              disabled={busy}
              onPress={() => {
                run(async () => {
                  await setAdmin(userId, true);
                  await refresh();
                });
              }}
            />
            <Text variant="small" muted>
              Admins open this page from Meta, without the password.
            </Text>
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
          </>
        )}
      </Section>
    </Stack>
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
