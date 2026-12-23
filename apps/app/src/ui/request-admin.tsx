import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { moveRequest, publishRequest, removeRequest } from "../data/admin";
import {
  HEADLINE_LIMIT,
  KIND,
  REQUEST_LIMIT,
  type Request,
  type RequestStatus,
} from "../data/meta";
import { Button, Field, Text } from "./controls";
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

/** One request held back from everyone else, with its wording ready to publish or correct. */
export function Review({ request, busy, change }: Managed) {
  const [headline, setHeadline] = useState(request.headline);
  const [body, setBody] = useState(request.body);
  const [removing, setRemoving] = useState(false);
  return (
    <View role="group" aria-label={request.headline}>
      <Field
        label="Headline"
        labelHidden
        ruled
        value={headline}
        maxLength={HEADLINE_LIMIT}
        editable={!busy}
        onChangeText={setHeadline}
      />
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
      <View style={styles.actions}>
        {removing ? (
          <>
            <Button
              give={SQUARE_GIVE}
              label="Remove for everyone"
              disabled={busy}
              onPress={() => {
                change(() => removeRequest(request.id));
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
            <Button
              give={SQUARE_GIVE}
              label="Publish"
              disabled={busy || !headline.trim() || !body.trim()}
              onPress={() => {
                change(() => publishRequest(request.id, headline, body));
              }}
            />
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
    </View>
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
  why: { paddingTop: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 24 },
});
