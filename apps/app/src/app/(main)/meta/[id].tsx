import { todayIn } from "@precept-review/core";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../../../data/account";
import { removeComment } from "../../../data/admin";
import { explain } from "../../../data/errors";
import {
  addComment,
  COMMENT_LIMIT,
  loadComments,
  useNews,
  type Comment,
  type Request,
} from "../../../data/meta";
import { Button, Field, Problem, Stack, Text, useTask } from "../../../ui/controls";
import { monthDay } from "../../../ui/dates";
import { SQUARE_GIVE } from "../../../ui/press";
import { AdminActions } from "../../../ui/request-admin";
import { RequestAbout, Upvote } from "../../../ui/requests";
import { useRequests } from "../../../ui/requests-state";
import { Loading, Screen } from "../../../ui/screen";

/** One request: what it asks for, and what people say about it. */
export default function RequestPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { admin } = useNews();
  const { requests, busy, problem, load, vote, change } = useRequests();
  useEffect(load, [load, id]);
  const request = requests?.find((r) => r.id === id && r.status !== "review");
  const back = () => {
    // Leaves no second list behind in the browser's history.
    router.dismissTo("/meta");
  };
  return (
    <Screen key={id} underHeader>
      <Stack gap={24}>
        <View style={styles.back}>
          <Button give={SQUARE_GIVE} label="All requests" onPress={back} />
        </View>
        <Problem message={problem} />
        {request ? (
          <>
            <View style={styles.head}>
              <View style={styles.words}>
                <Text variant="title" aria-level={2}>
                  {request.headline}
                </Text>
                <Text variant="small" muted>
                  <RequestAbout request={request} full />
                </Text>
              </View>
              {request.status === "completed" ? null : (
                <Upvote
                  request={request}
                  onPress={() => {
                    vote(request);
                  }}
                />
              )}
            </View>
            <Text>{request.body}</Text>
            {admin ? (
              <AdminActions request={request} busy={busy} change={change} onRemoved={back} />
            ) : null}
            <Comments request={request} admin={admin} />
          </>
        ) : requests ? (
          <Text muted>This request is no longer here.</Text>
        ) : problem ? null : (
          <Loading />
        )}
      </Stack>
    </Screen>
  );
}

const BY: Record<Comment["by"], string> = {
  developer: "Developer",
  requestor: "Requestor",
  other: "Other",
};

function Comments({ request: { id }, admin }: { request: Request; admin: boolean }) {
  const { timeZone } = useAccount();
  const { reload } = useRequests();
  const { busy, problem, setProblem, run } = useTask(explain);
  const [comments, setComments] = useState<Comment[]>();
  const [body, setBody] = useState("");
  const zone = timeZone ?? "UTC";
  const today = todayIn(zone);

  useEffect(() => {
    loadComments(id)
      .then(setComments)
      .catch((error: unknown) => {
        setProblem(explain(error));
      });
  }, [id, setProblem]);
  const refresh = async () => {
    setComments(await loadComments(id));
    // The list shows how many there are.
    await reload();
  };

  return (
    <View role="group" aria-label="Comments" style={styles.comments}>
      <Text variant="item" role="heading" aria-level={3}>
        Comments
      </Text>
      {comments?.map((c) => (
        <View key={c.id} role="group" aria-label={`${BY[c.by]}’s comment`}>
          <View style={styles.by}>
            <Text variant="label">
              {BY[c.by]}
              {c.mine ? " (you)" : ""}
            </Text>
            <Text variant="small" muted>
              {monthDay(todayIn(zone, new Date(c.created_at)), today)}
            </Text>
          </View>
          <Text>{c.body}</Text>
          {admin ? (
            <RemoveComment
              busy={busy}
              onRemove={() => {
                run(async () => {
                  await removeComment(c.id);
                  await refresh();
                });
              }}
            />
          ) : null}
        </View>
      ))}
      <View>
        <Field
          label="Your comment"
          labelHidden
          ruled
          multiline
          placeholder="Write a comment"
          value={body}
          maxLength={COMMENT_LIMIT}
          editable={!busy}
          onChangeText={setBody}
        />
        <Text variant="small" muted style={styles.public}>
          Everyone can read it. Your name isn’t shown.
        </Text>
      </View>
      <Problem message={problem} />
      <View style={styles.send}>
        <Button
          give={SQUARE_GIVE}
          kind="primary"
          label={busy ? "Sending…" : "Comment"}
          disabled={busy || !body.trim()}
          onPress={() => {
            run(async () => {
              await addComment(id, body);
              setBody("");
              await refresh();
            });
          }}
        />
      </View>
    </View>
  );
}

/** Asks first, because it can't be brought back. */
function RemoveComment({ busy, onRemove }: { busy: boolean; onRemove: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button
        give={SQUARE_GIVE}
        label="Remove"
        accessibilityLabel="Remove comment"
        disabled={busy}
        onPress={() => {
          setAsking(true);
        }}
      />
    );
  return (
    <View style={styles.asking}>
      <Button give={SQUARE_GIVE} label="Remove for everyone" disabled={busy} onPress={onRemove} />
      <Button
        give={SQUARE_GIVE}
        label="Keep"
        disabled={busy}
        onPress={() => {
          setAsking(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row" },
  head: { flexDirection: "row", alignItems: "center", gap: 20 },
  words: { flex: 1, minWidth: 0 },
  comments: { gap: 20, paddingTop: 16 },
  by: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  public: { paddingTop: 8 },
  send: { flexDirection: "row" },
  asking: { flexDirection: "row", flexWrap: "wrap", gap: 24 },
});
