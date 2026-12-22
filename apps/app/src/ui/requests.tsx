import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { Request, RequestStatus } from "../data/meta";
import { Text } from "./controls";
import { FONT, useTheme } from "./theme";

/** The parts of the list, in order. Completed is always last, and always open. */
export const PARTS: { status: RequestStatus; title: string; folds: boolean; empty?: string }[] = [
  // Only admins get these, so an empty part would mean nothing to anyone else.
  { status: "review", title: "To review", folds: true },
  { status: "in_progress", title: "In progress", folds: true, empty: "Nothing right now." },
  { status: "requested", title: "Requests", folds: true, empty: "None yet." },
  { status: "completed", title: "Completed", folds: false, empty: "Nothing yet." },
];

/** Requests in three parts. The first two fold away under their headings. */
export function RequestList({
  requests,
  children,
}: {
  requests: readonly Request[];
  children: (request: Request) => ReactNode;
}) {
  const [folded, setFolded] = useState<Partial<Record<RequestStatus, boolean>>>({});
  return (
    <View style={styles.parts}>
      {PARTS.map(({ status, title, folds, empty }) => {
        const inside = requests.filter((r) => r.status === status);
        if (!inside.length && !empty) return null;
        const open = !folded[status];
        return (
          <View key={status} role="group" aria-label={title}>
            {folds ? (
              <Fold
                title={title}
                count={inside.length}
                open={open}
                onPress={() => {
                  setFolded((now) => ({ ...now, [status]: open }));
                }}
              />
            ) : (
              <View style={styles.heading}>
                <Heading title={title} count={inside.length} />
              </View>
            )}
            {open ? (
              <View style={styles.items}>
                {inside.length ? inside.map(children) : <Text muted>{empty}</Text>}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function Fold({
  title,
  count,
  open,
  onPress,
}: {
  title: string;
  count: number;
  open: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <View role="heading" aria-level={3}>
      <Pressable
        role="button"
        aria-expanded={open}
        onPress={onPress}
        style={({ pressed }) => [styles.heading, pressed && styles.pressed]}
      >
        <Heading title={title} count={count} inButton />
        <View
          style={[
            styles.chevron,
            { borderColor: theme.ink },
            open ? styles.chevronOpen : styles.chevronClosed,
          ]}
        />
      </Pressable>
    </View>
  );
}

const Heading = ({
  title,
  count,
  inButton = false,
}: {
  title: string;
  count: number;
  inButton?: boolean;
}) => (
  <Text variant="item" {...(inButton ? {} : { role: "heading", "aria-level": 3 })}>
    {title}{" "}
    <Text variant="item" muted style={styles.count}>
      {count}
    </Text>
  </Text>
);

/** What was asked, a quiet line about it, and something at the end of the line. */
export const RequestRow = ({
  request,
  about,
  end,
  children,
}: {
  request: Request;
  about: ReactNode;
  end?: ReactNode;
  children?: ReactNode;
}) => (
  <View role="group" aria-label={request.body} style={styles.row}>
    <View style={styles.words}>
      <Text>{request.body}</Text>
      <Text variant="small" muted>
        {about}
      </Text>
      {children}
    </View>
    {end}
  </View>
);

/** An arrow over how many want it. Filled with ink once this person is one of them. */
export function Upvote({ request, onPress }: { request: Request; onPress: () => void }) {
  const theme = useTheme();
  const { voted, votes } = request;
  const ink = voted ? theme.onAction : theme.ink;
  return (
    <Pressable
      role="button"
      aria-label={`Upvote, ${String(votes)} so far`}
      aria-pressed={voted}
      onPress={onPress}
      style={({ pressed }) => [
        styles.vote,
        { backgroundColor: voted ? theme.action : theme.soft },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.chevron, styles.up, { borderColor: ink }]} />
      <Text variant="label" color={ink} style={styles.number}>
        {votes}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  parts: { gap: 32 },
  heading: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 14 },
  count: { fontFamily: FONT.light },
  items: { gap: 20, paddingTop: 8 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 20 },
  words: { flex: 1, minWidth: 0 },
  vote: { width: 48, height: 52, alignItems: "center", justifyContent: "center" },
  number: { fontVariant: ["tabular-nums"], lineHeight: 20 },
  chevron: { width: 9, height: 9, borderTopWidth: 2, borderRightWidth: 2 },
  chevronOpen: { transform: [{ rotate: "135deg" }], marginTop: -4 },
  chevronClosed: { transform: [{ rotate: "45deg" }] },
  up: { transform: [{ rotate: "-45deg" }], marginTop: 6 },
  pressed: { opacity: 0.6 },
});
