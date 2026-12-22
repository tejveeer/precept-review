import { useRouter } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { OUTCOME, useNews, type RequestNotice } from "../data/meta";
import { Button, Text } from "./controls";
import { COLUMN, useLayout } from "./layout";
import { useTheme } from "./theme";

/** The most to name at once. The rest are counted. */
const SHOWN = 3;

/** Tells someone that what they asked for or upvoted was done. Stays until they close it. */
export function PersonalNews() {
  const { notices } = useNews();
  return notices.length ? <Popup notices={notices} /> : null;
}

function Popup({ notices }: { notices: RequestNotice[] }) {
  const theme = useTheme();
  const router = useRouter();
  const { closeNotices } = useNews();
  const { gutter } = useLayout();
  // Comes up from the tabs. Reanimated skips this when the device asks for reduced motion.
  const arrived = useSharedValue(0);
  useEffect(() => {
    arrived.set(withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }));
  }, [arrived]);
  const rise = useAnimatedStyle(() => ({
    opacity: arrived.get(),
    transform: [{ translateY: (1 - arrived.get()) * 24 }],
  }));
  const more = notices.length - SHOWN;
  return (
    <View style={{ paddingHorizontal: gutter, maxWidth: COLUMN + gutter * 2 }}>
      <Animated.View
        role="status"
        aria-label="Your requests"
        style={[styles.popup, { backgroundColor: theme.soft, borderColor: theme.ink }, rise]}
      >
        {notices.slice(0, SHOWN).map((n) => (
          <View key={n.id}>
            <Text variant="label">{sentence(n)}</Text>
            <Text muted numberOfLines={2}>
              {n.body}
            </Text>
          </View>
        ))}
        {more > 0 ? <Text muted>And {more} more.</Text> : null}
        <View style={styles.actions}>
          <Button label="Close" onPress={closeNotices} />
          <Button
            label="Open Meta"
            onPress={() => {
              closeNotices();
              router.replace("/meta");
            }}
          />
        </View>
      </Animated.View>
    </View>
  );
}

const THING = { bug: "bug", feature: "feature", other: "request" } as const;
const sentence = ({ kind, mine }: RequestNotice) =>
  mine
    ? `Your ${THING[kind]} was ${OUTCOME[kind]}`
    : `A ${THING[kind]} you upvoted was ${OUTCOME[kind]}`;

const styles = StyleSheet.create({
  popup: { padding: 16, paddingBottom: 8, gap: 12, borderTopWidth: 2, marginBottom: 4 },
  actions: { flexDirection: "row", gap: 24 },
});
