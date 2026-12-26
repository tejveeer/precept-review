import { useEffect, useRef, type ComponentRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { KIND, OUTCOME, type Request, type RequestStatus } from "../data/meta";
import { Text } from "./controls";
import { SQUARE_GIVE, usePress } from "./press";
import { useReveal } from "./screen";
import { FONT, useTheme } from "./theme";

/** The parts of the list, in order. */
const PARTS: { status: RequestStatus; title: string; empty?: string }[] = [
  // Only admins get these, so an empty part would mean nothing to anyone else.
  { status: "review", title: "Needs approval" },
  { status: "in_progress", title: "In progress", empty: "Nothing right now." },
  { status: "requested", title: "Requests", empty: "None yet." },
  { status: "completed", title: "Completed", empty: "Nothing yet." },
];

export type OpenParts = Record<RequestStatus, boolean>;

/** Requests in parts that fold away under their headings. */
export function RequestList({
  requests,
  open,
  onFold,
  children,
}: {
  requests: readonly Request[];
  open: OpenParts;
  onFold: (part: RequestStatus, open: boolean) => void;
  children: (request: Request) => ReactNode;
}) {
  return (
    <View style={styles.parts}>
      {PARTS.map(({ status, title, empty }) => {
        const inside = requests.filter((r) => r.status === status);
        if (!inside.length && !empty) return null;
        return (
          <View key={status} role="group" aria-label={title}>
            <Fold
              title={title}
              count={inside.length}
              fresh={inside.filter((r) => r.new || r.new_comments).length}
              open={open[status]}
              onPress={() => {
                onFold(status, !open[status]);
              }}
            />
            {open[status] ? (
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
  fresh,
  open,
  onPress,
}: {
  title: string;
  count: number;
  /** How many are new, which shows only while they are folded away. */
  fresh: number;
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
        <Text variant="item">
          {title}{" "}
          <Text variant="item" muted style={styles.count}>
            {count}
          </Text>
        </Text>
        <View
          style={[
            styles.chevron,
            { borderColor: theme.ink },
            open ? styles.chevronOpen : styles.chevronClosed,
          ]}
        />
        {fresh && !open ? <Text variant="small">{fresh} new</Text> : null}
      </Pressable>
    </View>
  );
}

/**
 * A request's headline, which opens its page, a quiet line about it, and its upvotes. Stands out while
 * it has comments that this person hasn't read.
 */
export function RequestRow({
  request,
  about,
  marked = false,
  reveal = false,
  end,
  onOpen,
}: {
  request: Request;
  about: ReactNode;
  /** Set apart from the others, because a notice led here. */
  marked?: boolean;
  /** Whether the page scrolls to it when it appears. */
  reveal?: boolean;
  end?: ReactNode;
  onOpen: () => void;
}) {
  const theme = useTheme();
  const row = useRef<ComponentRef<typeof View>>(null);
  const scrollTo = useReveal();
  const press = usePress(0.98);
  const unread = request.new_comments > 0;
  useEffect(() => {
    if (reveal && row.current) scrollTo(row.current);
  }, [reveal, scrollTo]);
  return (
    <View
      ref={row}
      role="group"
      aria-label={request.headline}
      aria-current={marked || undefined}
      style={[
        styles.row,
        // Coral says that there is something new to read.
        (marked || unread) && [
          styles.marked,
          { backgroundColor: theme.soft, borderColor: unread ? theme.accentBlock : theme.ink },
        ],
      ]}
    >
      <Pressable role="link" onPress={onOpen} style={styles.words} {...press.handlers}>
        <Animated.View style={[styles.link, press.style]}>
          {/* Underlined as every word that can be pressed is. */}
          <View style={[styles.underline, { borderColor: theme.outline }]}>
            <Text>{request.headline}</Text>
          </View>
          <Text variant="small" muted>
            {about}
          </Text>
        </Animated.View>
      </Pressable>
      {end}
    </View>
  );
}

const STATUS: Record<RequestStatus, string> = {
  review: "Needs approval",
  in_progress: "In progress",
  requested: "Requested",
  completed: "Completed",
};

/** What kind it is and where it stands. On its own page (`full`) no heading says where it stands. */
export function RequestAbout({ request: r, full }: { request: Request; full?: boolean }) {
  const theme = useTheme();
  const kind = `${KIND[r.kind]}${r.status === "completed" ? `, ${OUTCOME[r.kind]}` : ""}${r.mine ? ", yours" : ""}`;
  const talk = r.comments === 1 ? "1 comment" : `${String(r.comments)} comments`;
  if (r.status === "review" && !full)
    return `${kind} · ${r.reason ? "Held back by AI" : "Not checked by AI"}`;
  if (full) return `${kind} · ${STATUS[r.status]}`;
  return (
    <>
      {kind}
      {r.comments ? ` · ${talk}` : ""}
      {r.new_comments ? (
        <>
          {", "}
          <Text variant="small" color={theme.accent}>
            {r.new_comments} new
          </Text>
        </>
      ) : null}
      {r.new ? (
        <Text variant="small" color={theme.accent}>
          {" · New"}
        </Text>
      ) : null}
    </>
  );
}

/** An arrow over how many want it. Filled with ink once this person is one of them. */
export function Upvote({ request, onPress }: { request: Request; onPress: () => void }) {
  const theme = useTheme();
  const { voted, votes } = request;
  const ink = voted ? theme.onAction : theme.ink;
  const press = usePress(SQUARE_GIVE);
  return (
    <Pressable
      role="button"
      aria-label={`Upvote, ${String(votes)} so far`}
      aria-pressed={voted}
      onPress={onPress}
      {...press.handlers}
    >
      <Animated.View
        style={[styles.vote, { backgroundColor: voted ? theme.action : theme.soft }, press.style]}
      >
        <View style={[styles.chevron, styles.up, { borderColor: ink }]} />
        <Text variant="label" color={ink} style={styles.number}>
          {votes}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  parts: { gap: 32 },
  heading: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 14 },
  count: { fontFamily: FONT.light },
  items: { gap: 20, paddingTop: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 20 },
  marked: { padding: 14, borderLeftWidth: 3 },
  words: { flex: 1, minWidth: 0 },
  // As tall as the upvote beside it, and pressed in from the left edge that everything shares.
  underline: { alignSelf: "flex-start", borderBottomWidth: 1, marginBottom: 4 },
  link: { minHeight: 52, justifyContent: "center", transformOrigin: "left" },
  vote: { width: 48, height: 52, alignItems: "center", justifyContent: "center" },
  number: { fontVariant: ["tabular-nums"], lineHeight: 20 },
  chevron: { width: 9, height: 9, borderTopWidth: 2, borderRightWidth: 2 },
  chevronOpen: { transform: [{ rotate: "135deg" }], marginTop: -4 },
  chevronClosed: { transform: [{ rotate: "45deg" }] },
  pressed: { opacity: 0.6 },
  up: { transform: [{ rotate: "-45deg" }], marginTop: 6 },
});
