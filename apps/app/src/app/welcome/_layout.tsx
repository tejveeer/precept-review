import { Slot, usePathname, useRouter, type Href } from "expo-router";
import { useCallback, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { FirstRunProvider } from "../../data/first-run";
import { useLayout } from "../../ui/layout";
import { Picture } from "../../ui/picture";
import { OnPicture } from "../../ui/theme";
import { StepContext } from "../../ui/welcome-page";
import { blow } from "../../ui/wind";

const OUT = 180;

/**
 * The first run: one step at a time over a photograph that fills the screen, as the landing page
 * opens. Each step has its own address, so the browser's Back works too.
 */
export default function WelcomeLayout() {
  const router = useRouter();
  const path = usePathname();
  const { beside } = useLayout();
  const choosing = path === "/welcome";
  const seen = useSharedValue(0);
  const dark = useSharedValue(0);

  useEffect(() => {
    seen.set(0);
    seen.set(withTiming(1, { duration: 420 }));
  }, [path, seen]);
  useEffect(() => {
    dark.set(withTiming(choosing ? 0 : 1, { duration: 600 }));
  }, [choosing, dark]);
  const step = useCallback(
    (to: Href) => {
      blow(1);
      seen.set(withTiming(0, { duration: OUT }));
      setTimeout(() => {
        router.push(to);
      }, OUT);
    },
    [router, seen],
  );
  const words = useAnimatedStyle(() => ({
    opacity: seen.get(),
    transform: [{ translateY: (1 - seen.get()) * 10 }],
  }));
  const veil = useAnimatedStyle(() => ({ opacity: dark.get() }));

  return (
    <OnPicture value={true}>
      <FirstRunProvider>
        <StepContext value={step}>
          <View style={styles.fill}>
            <View style={styles.behind}>
              <Picture name="blossom" full shade={choosing ? 0 : 1} />
            </View>
            {/* On a narrow screen the words cover the whole photograph, so all of it dims. */}
            {beside ? null : <Animated.View style={[styles.behind, styles.veil, veil]} />}
            <Animated.View style={[styles.fill, words]}>
              <Slot />
            </Animated.View>
          </View>
        </StepContext>
      </FirstRunProvider>
    </OnPicture>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  behind: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  veil: { backgroundColor: "#08090b99", pointerEvents: "none" },
});
