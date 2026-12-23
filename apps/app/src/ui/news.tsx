import { useRouter } from "expo-router";
import { useEffect, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { OUTCOME, useNews, type RequestNotice } from "../data/meta";
import { useTour } from "../data/tour";
import { Text } from "./controls";
import { useLayout } from "./layout";
import { useOver } from "./screen";
import { useTheme } from "./theme";

/**
 * Tells someone what happened to a request they made or upvoted. Stays until they close it, and waits
 * for the tour to end.
 */
export function PersonalNews() {
  const { notices, closeNotices } = useNews();
  const touring = useTour().step !== null;
  const router = useRouter();
  const card = useMemo(
    () =>
      notices.length && !touring ? (
        <Card
          notices={notices}
          onClose={closeNotices}
          onOpen={() => {
            closeNotices();
            const ids = [...new Set(notices.map((n) => n.id))];
            const completed = notices.some((n) => n.about === "completed");
            // One that is still going on has more to read on its own page than in the list.
            if (ids.length === 1 && !completed) router.replace(`/meta/${ids.join()}`);
            else router.replace({ pathname: "/meta", params: { show: ids.join(",") } });
          }}
        />
      ) : null,
    [notices, touring, closeNotices, router],
  );
  useOver(card);
  return null;
}

/** Two short lines in reversed colours, so it stands clear of whatever is under it. */
function Card({
  notices,
  onOpen,
  onClose,
}: {
  notices: RequestNotice[];
  onOpen: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { beside } = useLayout();
  // Comes in from the nearest edge. Reanimated skips this when the device asks for reduced motion.
  const arrived = useSharedValue(0);
  useEffect(() => {
    arrived.set(withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }));
  }, [arrived]);
  const from = beside ? 24 : -24;
  const enter = useAnimatedStyle(() => ({
    opacity: arrived.get(),
    transform: [{ translateY: (1 - arrived.get()) * from }],
  }));
  const only = notices.length === 1 ? notices[0] : undefined;
  return (
    <Animated.View
      role="status"
      aria-label="Your requests"
      style={[styles.card, { backgroundColor: theme.action }, enter]}
    >
      <Pressable role="button" onPress={onOpen} style={styles.words}>
        <Text variant="label" color={theme.onAction} numberOfLines={1}>
          {only ? sentence(only) : `${String(notices.length)} updates on requests`}
        </Text>
        <Text variant="small" color={theme.onAction} numberOfLines={1} style={styles.quiet}>
          {only ? only.headline : "See them in Meta"}
        </Text>
      </Pressable>
      <Pressable role="button" aria-label="Close" onPress={onClose} style={styles.close}>
        <View style={[styles.stroke, styles.down, { backgroundColor: theme.onAction }]} />
        <View style={[styles.stroke, styles.up, { backgroundColor: theme.onAction }]} />
      </Pressable>
    </Animated.View>
  );
}

const THING = { bug: "bug", feature: "feature", other: "request" } as const;
function sentence({ about, kind, mine }: RequestNotice): string {
  if (about === "comment") return "The developer commented";
  const thing = mine ? `Your ${THING[kind]}` : `A ${THING[kind]} you upvoted`;
  return about === "started" ? `${thing} is in progress` : `${thing} was ${OUTCOME[kind]}`;
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", width: "100%", maxWidth: 440 },
  words: { flex: 1, minWidth: 0, paddingVertical: 10, paddingLeft: 16 },
  quiet: { opacity: 0.75 },
  close: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  stroke: { position: "absolute", width: 16, height: 2 },
  down: { transform: [{ rotate: "45deg" }] },
  up: { transform: [{ rotate: "-45deg" }] },
});
