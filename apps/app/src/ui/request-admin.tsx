import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { moveRequest, publishRequest, removeRequest } from "../data/admin";
import { HEADLINE_LIMIT, REQUEST_LIMIT, type Request, type RequestStatus } from "../data/meta";
import { Button, Field, Stack, Text } from "./controls";
import { Menu } from "./menu";
import { SQUARE_GIVE } from "./press";

/** Where an admin can move each request from here. */
const MOVES: Record<Exclude<RequestStatus, "review">, { label: string; next: RequestStatus }[]> = {
  requested: [{ label: "Start", next: "in_progress" }],
  in_progress: [
    { label: "Complete", next: "completed" },
    { label: "Move back", next: "requested" },
  ],
  completed: [{ label: "Move back", next: "in_progress" }],
};

export interface Managed {
  request: Request;
  busy: boolean;
  change: (work: () => Promise<unknown>) => void;
}

/** A request that isn't public yet: all there is to know about it, and its wording to correct. */
export function Review({
  request,
  busy,
  change,
  onRemoved,
  children,
}: Managed & {
  onRemoved: () => void;
  /** Its images. */
  children: ReactNode;
}) {
  const [headline, setHeadline] = useState(request.headline);
  const [body, setBody] = useState(request.body);
  const [removing, setRemoving] = useState(false);
  return (
    <Stack gap={24}>
      <View>
        <Text variant="label">What they wrote</Text>
        <Text>{request.original ?? request.body}</Text>
        {children}
      </View>
      <View>
        <Text variant="label">Why it’s here</Text>
        <Text>
          {request.reason ? `AI held it back: ${request.reason}` : "AI couldn’t check it."}
        </Text>
      </View>
      <Field
        label="Headline"
        ruled
        value={headline}
        maxLength={HEADLINE_LIMIT}
        editable={!busy}
        onChangeText={setHeadline}
      />
      <Field
        label="Description"
        ruled
        multiline
        value={body}
        maxLength={REQUEST_LIMIT}
        editable={!busy}
        onChangeText={setBody}
      />
      <View style={styles.actions}>
        {removing ? (
          <>
            <Button
              give={SQUARE_GIVE}
              kind="quiet"
              label="Remove for everyone"
              disabled={busy}
              onPress={() => {
                change(async () => {
                  await removeRequest(request.id);
                  onRemoved();
                });
              }}
            />
            <Button
              give={SQUARE_GIVE}
              kind="quiet"
              label="Keep"
              disabled={busy}
              onPress={() => {
                setRemoving(false);
              }}
            />
          </>
        ) : (
          <>
            <Button
              give={SQUARE_GIVE}
              kind="primary"
              label="Approve"
              disabled={busy || !headline.trim() || !body.trim()}
              onPress={() => {
                change(() => publishRequest(request.id, headline, body));
              }}
            />
            <Button
              give={SQUARE_GIVE}
              kind="quiet"
              label="Remove"
              disabled={busy}
              onPress={() => {
                setRemoving(true);
              }}
            />
          </>
        )}
      </View>
    </Stack>
  );
}

/** What an admin can do with a public request, on its own page. */
export function RequestMenu({
  request: { id, status },
  busy,
  change,
  onRemoved,
}: Managed & { onRemoved: () => void }) {
  return (
    <Menu
      label="Manage request"
      disabled={busy}
      items={[
        ...(status === "review" ? [] : MOVES[status]).map(({ label, next }) => ({
          label,
          onPress: () => {
            change(() => moveRequest(id, status, next));
          },
        })),
        {
          label: "Remove",
          confirm: "Remove for everyone",
          onPress: () => {
            change(async () => {
              await removeRequest(id);
              onRemoved();
            });
          },
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 24 },
});
