import {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

/**
 * A block that gives under a press and springs back a little past its size. Spread `handlers` on
 * the Pressable and put `style` on an Animated.View inside it, so the area to press stays put.
 * Reanimated skips the movement when the device asks for reduced motion.
 */
export function usePress(pressed: number) {
  const size = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: size.get() }] }));
  const handlers = {
    onPressIn: () => {
      size.set(withTiming(pressed, { duration: 90 }));
    },
    onPressOut: () => {
      // Goes all the way in first, so that a quick tap shows it too.
      size.set(
        withSequence(
          withTiming(pressed, { duration: 60 }),
          withSpring(1, { mass: 0.6, stiffness: 260, damping: 8 }),
        ),
      );
    },
  };
  return { style, handlers };
}
