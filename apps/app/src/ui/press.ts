import {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

/** How far a square in Review gives. The buttons in Meta give as much. */
export const SQUARE_GIVE = 0.94;

/**
 * A block that gives softly under a press and eases back, barely passing its size. Spread `handlers` on
 * the Pressable and put `style` on an Animated.View inside it, so the area to press stays put.
 * Reanimated skips the movement when the device asks for reduced motion.
 */
export function usePress(pressed: number) {
  const size = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: size.get() }] }));
  const handlers = {
    onPressIn: () => {
      size.set(withTiming(pressed, { duration: 140 }));
    },
    onPressOut: () => {
      // Goes all the way in first, so that a quick tap shows it too.
      size.set(
        withSequence(
          withTiming(pressed, { duration: 90 }),
          withSpring(1, { mass: 1, stiffness: 180, damping: 17 }),
        ),
      );
    },
  };
  return { style, handlers };
}
