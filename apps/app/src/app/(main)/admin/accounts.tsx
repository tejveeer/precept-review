import { todayIn } from "@precept-review/core";
import { useRouter } from "expo-router";
import { useAccount } from "../../../data/account";
import { ACCOUNT_LIMIT, loadAdminAccounts } from "../../../data/admin";
import { AdminHeading, AdminPage, Table } from "../../../ui/admin";
import { Button, Stack, Text } from "../../../ui/controls";
import { shortDate } from "../../../ui/dates";

/** Who uses the app and when, but never what they write. */
export default function AdminAccounts() {
  const router = useRouter();
  const { timeZone } = useAccount();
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
              key: a.email,
              cells: [a.email, day(a.last_active_at), a.days_reviewing],
              note: `Joined ${day(a.joined_at)}${a.set_up ? "" : ", not set up yet"}`,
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
