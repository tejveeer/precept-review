import { useLocalSearchParams } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { moveRequest, publishRequest, removeRequest } from "../../data/admin";
import { explain } from "../../data/errors";
import {
  addRequest,
  KIND,
  openMeta,
  OUTCOME,
  REQUEST_LIMIT,
  useNews,
  voteRequest,
  type Request,
  type RequestKind,
  type RequestStatus,
} from "../../data/meta";
import { Choice, choiceRow } from "../../ui/choice";
import { Button, Field, Notice, Problem, Stack, Text, useTask } from "../../ui/controls";
import { useLayout } from "../../ui/layout";
import { MetaPages } from "../../ui/meta-pages";
import { SQUARE_GIVE } from "../../ui/press";
import { RequestList, RequestRow, Upvote, type OpenParts } from "../../ui/requests";
import { Loading, PageTitle, Screen } from "../../ui/screen";
import { useTheme } from "../../ui/theme";

/** The app about itself: what is being worked on, what people ask for, and what was done. */
export default function Meta() {
  // The completed requests that a notice led here for.
  const { done } = useLocalSearchParams<{ done?: string }>();
  return <Requests key={done} done={done ? done.split(",") : []} />;
}

function Requests({ done }: { done: string[] }) {
  const { admin, refresh } = useNews();
  const { busy, problem, setProblem, run } = useTask(explain);
  const [requests, setRequests] = useState<Request[]>();
  const { beside } = useLayout();
  const [chosen, setChosen] = useState<Partial<OpenParts>>({});
  // A notice opens only what it is about. Otherwise phones start with a short page, apart from what
  // is waiting for an admin.
  const led = done.length > 0;
  const open: OpenParts = {
    review: !led,
    in_progress: !led && beside,
    requested: !led && beside,
    completed: led || beside,
    ...chosen,
  };
  const fold = (part: RequestStatus, to: boolean) => {
    setChosen((now) => ({ ...now, [part]: to }));
  };
  const first = requests?.find((r) => r.status === "completed" && done.includes(r.id));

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

  const change = (work: () => Promise<unknown>) => {
    run(async () => {
      try {
        await work();
      } finally {
        // Also after a refusal, which means it changed somewhere else first.
        await reload();
        void refresh();
      }
    });
  };

  return (
    <Screen underHeader>
      <Stack gap={32}>
        <View>
          <PageTitle>Meta</PageTitle>
          <MetaPages />
          <Text muted>What’s changing in this app, and what people ask for.</Text>
        </View>
        <Ask
          onSent={async (published) => {
            await reload();
            if (published) fold("requested", true);
          }}
        />
        <Problem message={problem} />
        {requests ? (
          <RequestList requests={requests} open={open} onFold={fold}>
            {(r) =>
              r.status === "review" ? (
                <Review key={r.id} request={r} busy={busy} change={change} />
              ) : (
                <RequestRow
                  key={r.id}
                  request={r}
                  marked={done.includes(r.id)}
                  reveal={r === first}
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
                  {admin ? <AdminActions request={r} busy={busy} change={change} /> : null}
                </RequestRow>
              )
            }
          </RequestList>
        ) : problem ? null : (
          <Loading />
        )}
      </Stack>
    </Screen>
  );
}

/** Where an admin can move each request from here. */
const MOVES: Record<Exclude<RequestStatus, "review">, { label: string; next: RequestStatus }[]> = {
  requested: [{ label: "Start", next: "in_progress" }],
  in_progress: [
    { label: "Complete", next: "completed" },
    { label: "Move back", next: "requested" },
  ],
  completed: [{ label: "Move back", next: "in_progress" }],
};

interface Managed {
  request: Request;
  busy: boolean;
  change: (work: () => Promise<unknown>) => void;
}

/** One request held back from everyone else, with its wording ready to publish or correct. */
function Review({ request, busy, change }: Managed) {
  const [body, setBody] = useState(request.body);
  return (
    <View role="group" aria-label={request.body}>
      <Field
        label="Wording"
        labelHidden
        ruled
        multiline
        value={body}
        maxLength={REQUEST_LIMIT}
        editable={!busy}
        onChangeText={setBody}
      />
      <View style={styles.why}>
        <Text variant="small" muted>
          {KIND[request.kind]}. {request.reason ?? "Not checked by AI."}
        </Text>
        {request.original && request.original !== request.body ? (
          <Text variant="small" muted>
            Written as: {request.original}
          </Text>
        ) : null}
      </View>
      <AdminActions
        request={request}
        busy={busy}
        change={change}
        first={
          <Button
            give={SQUARE_GIVE}
            label="Publish"
            disabled={busy || !body.trim()}
            onPress={() => {
              change(() => publishRequest(request.id, body));
            }}
          />
        }
      />
    </View>
  );
}

function AdminActions({
  request: { id, status },
  busy,
  change,
  first,
}: Managed & { first?: ReactNode }) {
  const [removing, setRemoving] = useState(false);
  return (
    <View style={styles.actions}>
      {removing ? (
        <>
          <Button
            give={SQUARE_GIVE}
            label="Remove for everyone"
            disabled={busy}
            onPress={() => {
              change(() => removeRequest(id));
            }}
          />
          <Button
            give={SQUARE_GIVE}
            label="Keep"
            disabled={busy}
            onPress={() => {
              setRemoving(false);
            }}
          />
        </>
      ) : (
        <>
          {first}
          {(status === "review" ? [] : MOVES[status]).map(({ label, next }) => (
            <Button
              give={SQUARE_GIVE}
              key={label}
              label={label}
              disabled={busy}
              onPress={() => {
                change(() => moveRequest(id, status, next));
              }}
            />
          ))}
          <Button
            give={SQUARE_GIVE}
            label="Remove"
            disabled={busy}
            onPress={() => {
              setRemoving(true);
            }}
          />
        </>
      )}
    </View>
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
function Ask({ onSent }: { onSent: (published: boolean) => Promise<void> }) {
  const theme = useTheme();
  const { busy, problem, setProblem, run } = useTask(explain);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<RequestKind>("feature");
  const [body, setBody] = useState("");
  const [waiting, setWaiting] = useState(false);
  if (!open)
    return (
      <Stack>
        {waiting ? (
          <Notice>
            <Text>Thank you. An admin will read it before it’s public.</Text>
          </Notice>
        ) : null}
        <Button
          give={SQUARE_GIVE}
          kind="primary"
          label="Make a request"
          onPress={() => {
            setWaiting(false);
            setOpen(true);
          }}
        />
      </Stack>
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
              give={SQUARE_GIVE}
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
          AI checks it and tidies the wording. Everyone can read it, but not who wrote it.
        </Text>
        <Problem message={problem} />
        <View style={choiceRow}>
          <Button
            give={SQUARE_GIVE}
            kind="primary"
            label={busy ? "Sending…" : "Send"}
            disabled={busy || !body.trim()}
            onPress={() => {
              run(async () => {
                const published = await addRequest(kind, body);
                setWaiting(!published);
                close();
                await onSent(published);
              });
            }}
          />
          <Button give={SQUARE_GIVE} label="Cancel" disabled={busy} onPress={close} />
        </View>
      </Stack>
    </View>
  );
}

const styles = StyleSheet.create({
  why: { paddingTop: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 24 },
});
