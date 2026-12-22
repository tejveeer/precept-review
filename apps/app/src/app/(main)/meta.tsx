import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { explain } from "../../data/errors";
import {
  addRequest,
  KIND,
  openMeta,
  OUTCOME,
  removeRequest,
  REQUEST_LIMIT,
  useNews,
  voteRequest,
  type Request,
  type RequestKind,
} from "../../data/meta";
import { Choice, choiceRow } from "../../ui/choice";
import { Button, Field, Problem, Stack, Text, useTask } from "../../ui/controls";
import { RequestList, RequestRow, Upvote } from "../../ui/requests";
import { Loading, PageTitle, Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";

/** The app about itself: what is being worked on, what people ask for, and what was done. */
export default function Meta() {
  const router = useRouter();
  const { admin, refresh } = useNews();
  const { problem, setProblem, run } = useTask(explain);
  const [requests, setRequests] = useState<Request[]>();

  // Opening the page clears the number beside Meta, so that is asked for again.
  useEffect(() => {
    let current = true;
    openMeta()
      .then((next) => {
        if (current) setRequests(next);
        return refresh();
      })
      .catch((error: unknown) => {
        if (current) setProblem(explain(error));
      });
    return () => {
      current = false;
    };
  }, [refresh, setProblem]);

  const reload = async () => {
    const next = await openMeta();
    // What was new when the page opened stays marked while it is open.
    setRequests((now) =>
      next.map((r) => ({ ...r, new: r.new || !!now?.some((n) => n.id === r.id && n.new) })),
    );
  };

  const vote = ({ id, voted }: Request) => {
    const show = (on: boolean) => {
      setRequests((now) =>
        now?.map((r) =>
          r.id === id && r.voted !== on ? { ...r, voted: on, votes: r.votes + (on ? 1 : -1) } : r,
        ),
      );
    };
    run(async () => {
      // Shown at once, and undone if it can't be saved.
      show(!voted);
      try {
        await voteRequest(id, !voted);
      } catch (error) {
        show(voted);
        await reload().catch(() => undefined);
        throw error;
      }
    });
  };

  return (
    <Screen underHeader>
      <Stack gap={32}>
        <View>
          <PageTitle
            actions={
              admin ? (
                <Button
                  end
                  label="Manage"
                  accessibilityLabel="Manage requests"
                  onPress={() => {
                    router.push("/admin/requests");
                  }}
                />
              ) : null
            }
          >
            Meta
          </PageTitle>
          <Text muted>What’s changing in this app, and what people ask for.</Text>
        </View>
        <Ask onSent={reload} />
        <Problem message={problem} />
        {requests ? (
          <RequestList requests={requests}>
            {(r) => (
              <RequestRow
                key={r.id}
                request={r}
                about={
                  <>
                    {r.status === "completed"
                      ? `${KIND[r.kind]}, ${OUTCOME[r.kind]}`
                      : KIND[r.kind]}
                    {r.mine ? ", yours" : ""}
                    {r.new ? <NewMark /> : null}
                  </>
                }
                end={
                  r.status === "completed" ? null : (
                    <Upvote
                      request={r}
                      onPress={() => {
                        vote(r);
                      }}
                    />
                  )
                }
              >
                {r.mine && r.status === "requested" ? (
                  <Button
                    label="Remove"
                    onPress={() => {
                      run(async () => {
                        try {
                          await removeRequest(r.id);
                        } finally {
                          await reload();
                        }
                      });
                    }}
                  />
                ) : null}
              </RequestRow>
            )}
          </RequestList>
        ) : problem ? null : (
          <Loading />
        )}
      </Stack>
    </Screen>
  );
}

function NewMark() {
  const theme = useTheme();
  return (
    <Text variant="small" color={theme.ink}>
      {" "}
      · New
    </Text>
  );
}

const KINDS = Object.keys(KIND) as RequestKind[];

/** One button until someone wants to ask for something. */
function Ask({ onSent }: { onSent: () => Promise<void> }) {
  const theme = useTheme();
  const { busy, problem, setProblem, run } = useTask(explain);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<RequestKind>("feature");
  const [body, setBody] = useState("");
  if (!open)
    return (
      <Button
        kind="primary"
        label="Make a request"
        onPress={() => {
          setOpen(true);
        }}
      />
    );
  const close = () => {
    setOpen(false);
    setBody("");
    setProblem(null);
  };
  return (
    <View role="group" aria-label="Your request">
      <Stack>
        <View role="group" aria-label="Kind" style={choiceRow}>
          {KINDS.map((k) => (
            <Choice
              key={k}
              label={KIND[k]}
              colour={{ background: theme.action, ink: theme.onAction }}
              on={k === kind}
              disabled={busy}
              onPress={() => {
                setKind(k);
              }}
            />
          ))}
        </View>
        <Field
          label="Your request"
          labelHidden
          ruled
          autoFocus
          multiline
          placeholder={kind === "bug" ? "What goes wrong?" : "What would you like?"}
          value={body}
          maxLength={REQUEST_LIMIT}
          editable={!busy}
          onChangeText={setBody}
        />
        <Text variant="small" muted>
          Everyone can read it, but not who wrote it.
        </Text>
        <Problem message={problem} />
        <View style={choiceRow}>
          <Button
            kind="primary"
            label={busy ? "Sending…" : "Send"}
            disabled={busy || !body.trim()}
            onPress={() => {
              run(async () => {
                await addRequest(kind, body);
                close();
                await onSent();
              });
            }}
          />
          <Button label="Cancel" disabled={busy} onPress={close} />
        </View>
      </Stack>
    </View>
  );
}
