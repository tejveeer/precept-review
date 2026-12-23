import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { explain } from "../../../data/errors";
import {
  addRequest,
  KIND,
  REQUEST_LIMIT,
  type RequestKind,
  type RequestStatus,
} from "../../../data/meta";
import { Choice, choiceRow } from "../../../ui/choice";
import { Button, Field, Notice, Problem, Stack, Text, useTask } from "../../../ui/controls";
import { AttachImages } from "../../../ui/images";
import { useLayout } from "../../../ui/layout";
import { MetaPages } from "../../../ui/meta-pages";
import { SQUARE_GIVE } from "../../../ui/press";
import {
  RequestAbout,
  RequestList,
  RequestRow,
  Upvote,
  type OpenParts,
} from "../../../ui/requests";
import { useRequests } from "../../../ui/requests-state";
import { Loading, PageTitle, Screen } from "../../../ui/screen";
import { useTheme } from "../../../ui/theme";
import { TourTarget } from "../../../ui/tour";

/** The app about itself: what is being worked on, what people ask for, and what was done. */
export default function Meta() {
  // The requests that a notice led here for.
  const { show = "" } = useLocalSearchParams<{ show?: string }>();
  return <Requests key={show} show={show} />;
}

function Requests({ show }: { show: string }) {
  const router = useRouter();
  const { requests, problem, folds, setFolds, last, setLast, load, reload, vote } = useRequests();
  const { beside } = useLayout();
  useEffect(load, [load]);

  const shown = show ? show.split(",") : [];
  // A notice opens only the parts it is about. Otherwise phones start with a short page, apart from
  // what is waiting for an admin.
  const starts = (part: RequestStatus) =>
    show ? !!requests?.some((r) => r.status === part && shown.includes(r.id)) : beside;
  const open: OpenParts = {
    review: !show,
    in_progress: starts("in_progress"),
    requested: starts("requested"),
    completed: starts("completed"),
    ...(folds.shown === show ? folds.parts : {}),
  };
  const fold = (part: RequestStatus, to: boolean) => {
    setFolds((now) => ({
      shown: show,
      parts: { ...(now.shown === show ? now.parts : {}), [part]: to },
    }));
  };
  // Back from a request's page, the list is where it was left.
  const [target] = useState(last ?? shown[0]);

  return (
    <Screen underHeader>
      <Stack gap={32}>
        <View>
          <PageTitle>Meta</PageTitle>
          <MetaPages />
          <Text muted>What’s changing in this app, and what people ask for.</Text>
        </View>
        <TourTarget name="requests">
          <Ask
            onSent={async (published) => {
              await reload();
              if (published) fold("requested", true);
            }}
          />
        </TourTarget>
        <Problem message={problem} />
        {requests ? (
          <RequestList requests={requests} open={open} onFold={fold}>
            {(r) => (
              <RequestRow
                key={r.id}
                request={r}
                marked={shown.includes(r.id)}
                reveal={r.id === target}
                about={<RequestAbout request={r} />}
                end={
                  r.status === "completed" || r.status === "review" ? null : (
                    <Upvote
                      request={r}
                      onPress={() => {
                        vote(r);
                      }}
                    />
                  )
                }
                onOpen={() => {
                  setLast(r.id);
                  router.push(`/meta/${r.id}`);
                }}
              />
            )}
          </RequestList>
        ) : problem ? null : (
          <Loading />
        )}
      </Stack>
    </Screen>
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
  const [images, setImages] = useState<string[]>([]);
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
    setImages([]);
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
          foot={<AttachImages images={images} onChange={setImages} disabled={busy} />}
        />
        <Text variant="small" muted>
          AI checks it and tidies the wording. Everyone can see it, but only admins see who wrote
          it.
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
                const published = await addRequest(kind, body, images);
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
