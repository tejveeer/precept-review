import { todayIn } from "@precept-review/core";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../../../data/account";
import { ACCOUNT_LIMIT, loadAdminAccounts, setAdmin, type AdminAccount } from "../../../data/admin";
import { explain } from "../../../data/errors";
import { AdminHeading, AdminPage, Table } from "../../../ui/admin";
import { Button, Problem, Stack, Text, useTask } from "../../../ui/controls";
import { shortDate } from "../../../ui/dates";

/** Who uses the app and when, but never what they write. */
export default function AdminAccounts() {
  const router = useRouter();
  const { userId, timeZone } = useAccount();
  const zone = timeZone ?? "UTC";
  const day = (value: string) => shortDate(todayIn(zone, new Date(value)), todayIn(zone));
  return (
    <AdminPage title="Accounts" load={loadAdminAccounts}>
      {(accounts, at, reload) => (
        <Stack gap={24}>
          <AdminHeading title="Accounts" at={at} zone={zone} reload={reload} />
          <Table
            label="Accounts"
            wide
            columns={["Account", "Last active", "Days reviewing"]}
            rows={accounts.map((a) => ({
              key: a.id,
              cells: [a.email, day(a.last_active_at), a.days_reviewing],
              note: `${a.admin ? "Admin. " : ""}Joined ${day(a.joined_at)}${a.set_up ? "" : ", not set up yet"}`,
              // Nobody removes themselves, so an admin can't lock themselves out by accident.
              action:
                a.admin && a.id === userId ? null : <AdminSwitch account={a} onChanged={reload} />,
            }))}
          />
          <Text variant="small" muted>
            Last active is the latest sign-in or saved review. Days reviewing counts the last 14
            days.
            {accounts.length === ACCOUNT_LIMIT
              ? ` Only the ${String(ACCOUNT_LIMIT)} most recently active are shown.`
              : ""}
          </Text>
          <Button
            label="Back to admin"
            onPress={() => {
              router.navigate("/admin");
            }}
          />
        </Stack>
      )}
    </AdminPage>
  );
}

/** Asks first, because an admin sees everyone's email address. */
function AdminSwitch({
  account,
  onChanged,
}: {
  account: AdminAccount;
  onChanged: () => Promise<void>;
}) {
  const { busy, problem, run } = useTask(explain);
  const [asking, setAsking] = useState(false);
  const label = account.admin ? "Remove as admin" : "Make admin";
  if (!asking)
    return (
      <Button
        label={label}
        accessibilityLabel={`${label}: ${account.email}`}
        onPress={() => {
          setAsking(true);
        }}
      />
    );
  return (
    <>
      <Text variant="small">
        {account.admin
          ? "They will no longer see these pages."
          : "They will see every account, manage requests and choose admins."}
      </Text>
      <Problem message={problem} />
      <View style={styles.actions}>
        <Button
          label={label}
          disabled={busy}
          onPress={() => {
            run(async () => {
              await setAdmin(account.id, !account.admin);
              setAsking(false);
              await onChanged();
            });
          }}
        />
        <Button
          label="Cancel"
          disabled={busy}
          onPress={() => {
            setAsking(false);
          }}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({ actions: { flexDirection: "row", flexWrap: "wrap", gap: 20 } });
