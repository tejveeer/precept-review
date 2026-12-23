import { useEffect } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Text } from "./controls";
import { usePress } from "./press";
import { useTheme } from "./theme";

/**
 * One word of a few to choose from. The chosen one is set in bold on a block of colour, which fills
 * from the left. Words and blocks both start on the page's left edge, so nothing hangs into the margin.
 */
export function Choice({
  label,
  colour,
  next = false,
  on,
  disabled = false,
  give,
  onPress,
}: {
  label: string;
  colour: { background: string; ink: string };
  /** Whether choosing is what to do next. */
  next?: boolean;
  on: boolean;
  disabled?: boolean;
  /** The size it presses in to. Without it, the button stays still. */
  give?: number;
  onPress: () => void;
}) {
  const theme = useTheme();
  const press = usePress(give ?? 1);
  // Reanimated goes straight to the end when the device asks for reduced motion.
  const fill = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    fill.set(withTiming(on ? 1 : 0, { duration: 320, easing: EASE }));
  }, [on, fill]);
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
      {...(give === undefined ? {} : press.handlers)}
      style={({ pressed }) => pressed && give === undefined && styles.pressed}
    >
      <Animated.View style={[styles.button, press.style]}>
        <Animated.View
          testID="fill"
          style={[styles.block, { backgroundColor: colour.background }, block]}
        />
        <Animated.View style={word}>
          <Animated.View style={[styles.plain, plain]}>
            <Text color={next ? theme.accent : theme.muted}>{label}</Text>
          </Animated.View>
          {/* Always here, so the word takes the same room whether or not it is chosen. */}
          <Animated.View aria-hidden style={chosen}>
            <Text variant="label" color={colour.ink}>
              {label}
            </Text>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const PAD = 14;
const EASE = Easing.out(Easing.cubic);
export const choiceRow = { flexDirection: "row", gap: 14 } as const;
const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: "center",
    paddingHorizontal: PAD,
  },
  block: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, transformOrigin: "left" },
  plain: { position: "absolute", top: 0, left: 0 },
  pressed: { opacity: 0.7 },
});
