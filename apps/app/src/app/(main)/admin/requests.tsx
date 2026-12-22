import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../../../data/account";
import { loadAdminRequests, moveRequest, removeAnyRequest } from "../../../data/admin";
import { explain } from "../../../data/errors";
import { KIND, useNews, type Request, type RequestStatus } from "../../../data/meta";
import { AdminHeading, AdminPage } from "../../../ui/admin";
import { Button, Problem, Stack, Text, useTask } from "../../../ui/controls";
import { RequestList, RequestRow } from "../../../ui/requests";

/** Where each request can go from here. */
const MOVES: Record<RequestStatus, { label: string; next: RequestStatus }[]> = {
  requested: [{ label: "Start", next: "in_progress" }],
  in_progress: [
    { label: "Complete", next: "completed" },
    { label: "Move back", next: "requested" },
  ],
  completed: [{ label: "Move back", next: "in_progress" }],
};

/** Moves requests along. Completing one tells the people who wanted it. */
export default function AdminRequests() {
  const router = useRouter();
  const { timeZone } = useAccount();
  return (
    <AdminPage title="Requests" load={loadAdminRequests}>
      {(requests, at, reload) => (
        <Stack gap={24}>
          <AdminHeading
            title="Requests"
            note="Never shows who made a request."
            at={at}
            zone={timeZone ?? "UTC"}
            reload={reload}
          />
          <Requests requests={requests} reload={reload} />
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

function Requests({ requests, reload }: { requests: Request[]; reload: () => Promise<void> }) {
  const { refresh } = useNews();
  const { busy, problem, run } = useTask(explain);
  const [removing, setRemoving] = useState<string>();
  const change = (work: () => Promise<void>) => {
    run(async () => {
      try {
        await work();
      } finally {
        // Also after a refusal, which means another admin got there first.
        setRemoving(undefined);
        await reload();
        void refresh();
      }
    });
  };
  return (
    <>
      <Problem message={problem} />
      <RequestList requests={requests}>
        {(r) => (
          <RequestRow
            key={r.id}
            request={r}
            about={`${KIND[r.kind]}, ${String(r.votes)} ${r.votes === 1 ? "upvote" : "upvotes"}`}
          >
            <View style={styles.actions}>
              {removing === r.id ? (
                <>
                  <Button
                    label="Remove for everyone"
                    disabled={busy}
                    onPress={() => {
                      change(() => removeAnyRequest(r.id));
                    }}
                  />
                  <Button
                    label="Keep"
                    disabled={busy}
                    onPress={() => {
                      setRemoving(undefined);
                    }}
                  />
                </>
              ) : (
                <>
                  {MOVES[r.status].map(({ label, next }) => (
                    <Button
                      key={label}
                      label={label}
                      disabled={busy}
                      onPress={() => {
                        change(() => moveRequest(r.id, r.status, next));
                      }}
                    />
                  ))}
                  <Button
                    label="Remove"
                    disabled={busy}
                    onPress={() => {
                      setRemoving(r.id);
                    }}
                  />
                </>
              )}
            </View>
          </RequestRow>
        )}
      </RequestList>
      {requests.length ? (
        <Text variant="small" muted>
          Completing a request tells whoever made or upvoted it. Everyone else sees a number beside
          Meta. If an admin made it, everyone only sees the number.
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({ actions: { flexDirection: "row", flexWrap: "wrap", gap: 24 } });
