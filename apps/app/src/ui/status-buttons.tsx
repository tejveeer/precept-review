import { STATUSES, type Status } from "@precept-review/core";
import * as Haptics from "expo-haptics";
import { useEffect } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { Text } from "./controls";
import { useTheme } from "./theme";
import { stir } from "./wind";

export const STATUS_NAMES: Record<Status, string> = {
  stable: "Stable",
  fragile: "Fragile",
  breached: "Breached",
};

/**
 * Three words. The chosen one is set in bold on a block of its colour, which fills from the left.
 * Words and blocks both start on the page's left edge, so nothing hangs into the margin.
 */
export function StatusButtons({
  label,
  value,
  onPress,
  disabled = false,
  delay = 0,
}: {
  label: string;
  value: Status | null;
  onPress: (status: Status) => void;
  disabled?: boolean;
  /** How long to wait before showing a change, in milliseconds, so a list can fill in turn. */
  delay?: number;
}) {
  return (
    <View role="group" aria-label={label} style={styles.row}>
      {STATUSES.map((status) => (
        <StatusButton
          key={status}
          status={status}
          on={value === status}
          disabled={disabled}
          delay={delay}
          onPress={() => {
            if (Platform.OS !== "web") void Haptics.selectionAsync();
            // The same for every status: the picture never reflects how a review went.
            stir();
            onPress(status);
          }}
        />
      ))}
    </View>
  );
}

function StatusButton({
  status,
  on,
  disabled,
  delay,
  onPress,
}: {
  status: Status;
  on: boolean;
  disabled: boolean;
  delay: number;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { background, ink } = theme[status];
  // Reanimated goes straight to the end when the device asks for reduced motion.
  const fill = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    fill.set(withDelay(delay, withTiming(on ? 1 : 0, { duration: 320, easing: EASE })));
  }, [on, delay, fill]);
  const block = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.get() }] }));
  const word = useAnimatedStyle(() => ({ transform: [{ translateX: (fill.get() - 1) * PAD }] }));
  const plain = useAnimatedStyle(() => ({ opacity: 1 - fill.get() }));
  const chosen = useAnimatedStyle(() => ({ opacity: fill.get() }));
  return (
    <Pressable
      role="button"
      aria-pressed={on}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Animated.View style={[styles.block, { backgroundColor: background }, block]} />
      <Animated.View style={word}>
        <Animated.View style={[styles.plain, plain]}>
          <Text muted>{STATUS_NAMES[status]}</Text>
        </Animated.View>
        {/* Always here, so the word takes the same room whether or not it is chosen. */}
        <Animated.View aria-hidden style={chosen}>
          <Text variant="label" color={ink}>
            {STATUS_NAMES[status]}
          </Text>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const PAD = 14;
const EASE = Easing.out(Easing.cubic);
const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 14 },
  button: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: "center",
    paddingTop: 4,
    paddingHorizontal: PAD,
  },
  block: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, transformOrigin: "left" },
  plain: { position: "absolute", top: 0, left: 0 },
  pressed: { opacity: 0.7 },
});
