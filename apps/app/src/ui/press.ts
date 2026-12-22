import { useEffect } from "react";
import {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

const ease = (to: number) => withSpring(to, { mass: 1, stiffness: 180, damping: 17 });

/**
 * A block that gives softly under a press and eases back, barely passing its size. `rest` is the
 * size it eases back to. Spread `handlers` on the Pressable and put `style` on an Animated.View
 * inside it, so the area to press stays put.
 * Reanimated skips the movement when the device asks for reduced motion.
 */
export function usePress(give: number, rest = 1) {
  const size = useSharedValue(rest);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: size.get() }] }));
  useEffect(() => {
    size.set(ease(rest));
  }, [rest, size]);
  const handlers = {
    onPressIn: () => {
      size.set(withTiming(rest * give, { duration: 140 }));
    },
    onPressOut: () => {
      // Goes all the way in first, so that a quick tap shows it too.
      size.set(withSequence(withTiming(rest * give, { duration: 90 }), ease(rest)));
    },
  };
  return { style, handlers };
}
