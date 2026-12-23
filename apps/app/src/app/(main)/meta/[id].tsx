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
import { Menu } from "../../../ui/menu";
import { SQUARE_GIVE } from "../../../ui/press";
import { RequestMenu, Review } from "../../../ui/request-admin";
import { RequestAbout, Upvote } from "../../../ui/requests";
import { useRequests } from "../../../ui/requests-state";
import { Loading, Screen } from "../../../ui/screen";
import { useTheme } from "../../../ui/theme";

/** One request: what it asks for, and what people say about it. */
export default function RequestPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { admin } = useNews();
  const { requests, busy, problem, load, vote, change } = useRequests();
  useEffect(load, [load, id]);
  const request = requests?.find((r) => r.id === id);
  const back = () => {
    // Leaves no second list behind in the browser's history.
    router.dismissTo("/meta");
  };
  return (
    <Screen key={id} underHeader>
      <Stack gap={24}>
        <View style={styles.back}>
          <Button kind="quiet" give={SQUARE_GIVE} label="All requests" onPress={back} />
          {admin && request && request.status !== "review" ? (
            <RequestMenu request={request} busy={busy} change={change} onRemoved={back} />
          ) : null}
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
                {request.maker ? (
                  <Text variant="small" muted>
                    {request.maker}
                  </Text>
                ) : null}
              </View>
              {request.status === "completed" || request.status === "review" ? null : (
                <Upvote
                  request={request}
                  onPress={() => {
                    vote(request);
                  }}
                />
              )}
            </View>
            {request.status === "review" ? (
              <Review request={request} busy={busy} change={change} onRemoved={back} />
            ) : (
              <>
                <Text>{request.body}</Text>
                <Comments request={request} admin={admin} />
              </>
            )}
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
  const theme = useTheme();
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
      {comments?.map((c, n) => (
        // Each lies over the next, so that its menu does too.
        <View
          key={c.id}
          role="group"
          aria-label={`${BY[c.by]}’s comment`}
          style={[
            { zIndex: comments.length - n },
            // The answer people come back for, so it is found at a glance.
            c.by === "developer" && [styles.developer, { backgroundColor: theme.soft }],
          ]}
        >
          <View style={styles.by}>
            <Text variant="label" {...(c.by === "developer" ? { color: theme.accent } : {})}>
              {BY[c.by]}
              {c.mine ? " (you)" : ""}
            </Text>
            <Text variant="small" muted>
              {monthDay(todayIn(zone, new Date(c.created_at)), today)}
            </Text>
            {admin ? (
              <View style={styles.menu}>
                <Menu
                  label="Manage comment"
                  disabled={busy}
                  items={[
                    {
                      label: "Remove",
                      confirm: "Remove for everyone",
                      onPress: () => {
                        run(async () => {
                          await removeComment(c.id);
                          await refresh();
                        });
                      },
                    },
                  ]}
                />
              </View>
            ) : null}
          </View>
          <Text>{c.body}</Text>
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

const styles = StyleSheet.create({
  back: { flexDirection: "row", justifyContent: "space-between", zIndex: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 20 },
  words: { flex: 1, minWidth: 0 },
  comments: { gap: 20, paddingTop: 16 },
  by: { flexDirection: "row", alignItems: "center", gap: 10, zIndex: 1 },
  developer: { padding: 16 },
  menu: { marginLeft: "auto" },
  public: { paddingTop: 8 },
  send: { flexDirection: "row" },
});
