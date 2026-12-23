import { useState, type ReactNode } from "react";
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
      <AdminActions
        request={request}
        busy={busy}
        change={change}
        first={
          <Button
            give={SQUARE_GIVE}
            label="Publish"
            disabled={busy || !headline.trim() || !body.trim()}
            onPress={() => {
              change(() => publishRequest(request.id, headline, body));
            }}
          />
        }
      />
    </View>
  );
}

export function AdminActions({
  request: { id, status },
  busy,
  change,
  first,
  onRemoved,
}: Managed & { first?: ReactNode; onRemoved?: () => void }) {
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
              change(async () => {
                await removeRequest(id);
                onRemoved?.();
              });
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

const styles = StyleSheet.create({
  why: { paddingTop: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 24 },
});
