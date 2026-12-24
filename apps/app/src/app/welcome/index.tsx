import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAccount } from "../../data/account";
import { explain } from "../../data/errors";
import { START_NAMES, STARTS, useFirstRun, type StartName } from "../../data/first-run";
import { signIn, signOut } from "../../data/session";
import { Button, Problem, Text, useTask } from "../../ui/controls";
import { useLayout } from "../../ui/layout";
import { usePress } from "../../ui/press";
import { useStep } from "../../ui/welcome-page";

/** Only the choice. What each one holds comes next. */
export default function Choose() {
  const { setStart } = useFirstRun();
  const step = useStep();
  const { local } = useAccount();
  const insets = useSafeAreaInsets();
  const { gutter } = useLayout();
  const { busy, problem, run } = useTask(explain);
  const [near, setNear] = useState<StartName | null>(null);
  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={[
        styles.page,
        {
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 40,
          paddingHorizontal: gutter,
        },
      ]}
    >
      <View style={styles.out}>
        <Button
          label={local ? "Sign in" : "Sign out"}
          end
          disabled={busy}
          onPress={() => {
            run(local ? signIn : signOut);
          }}
        />
        <Problem message={problem} />
      </View>
      <View role="main">
        <Text variant="title">Choose where to start.</Text>
        <View style={styles.choices}>
          {START_NAMES.map((name, index) => (
            <BigChoice
              key={name}
              label={STARTS[name].name}
              index={index}
              near={near === name}
              pale={near !== null && near !== name}
              onNear={(is) => {
                setNear(is ? name : null);
              }}
              onPress={() => {
                setStart(name);
                step("/welcome/precepts");
              }}
            />
          ))}
        </View>
        <Text>You can change everything later.</Text>
      </View>
    </ScrollView>
  );
}

/** A name and an arrow, which says that it leads somewhere. */
function BigChoice({
  label,
  index,
  near,
  pale,
  onNear,
  onPress,
}: {
  label: string;
  index: number;
  /** Whether a pointer is over it. */
  near: boolean;
  pale: boolean;
  onNear: (near: boolean) => void;
  onPress: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const size = Math.round(Math.max(38, Math.min(88, width * 0.072, height * 0.115)));
  const press = usePress(0.98);
  const fade = useAnimatedStyle(() => ({
    opacity: withTiming(pale ? 0.55 : 1, { duration: 240 }),
  }));
  // Every few seconds the arrows lean forward, one after another. Reanimated leaves them still when
  // the device asks for reduced motion.
  const lean = useSharedValue(0);
  useEffect(() => {
    const ease = Easing.inOut(Easing.quad);
    const wait = index * 150;
    lean.set(
      withRepeat(
        withSequence(
          withDelay(1100 + wait, withTiming(1, { duration: 420, easing: ease })),
          withTiming(0, { duration: 680, easing: ease }),
          withDelay(1700 - wait, withTiming(0, { duration: 1 })),
        ),
        -1,
      ),
    );
  }, [index, lean]);
  const arrow = useAnimatedStyle(() => ({
    transform: [{ translateX: lean.get() * size * 0.13 }],
  }));
  const reach = useAnimatedStyle(() => ({
    transform: [{ translateX: withTiming(near ? size * 0.2 : 0, { duration: 260 }) }],
  }));
  const head = Math.round(size * 0.27);
  return (
    <Pressable
      role="button"
      onPress={onPress}
      onHoverIn={() => {
        onNear(true);
      }}
      onHoverOut={() => {
        onNear(false);
      }}
      {...press.handlers}
      style={styles.choice}
    >
      <Animated.View style={fade}>
        <Animated.View style={[styles.grow, press.style]}>
          <Text
            variant="label"
            style={{
              fontSize: size,
              lineHeight: Math.round(size * 1.16),
              letterSpacing: size * -0.035,
            }}
          >
            {label}
          </Text>
          <Animated.View style={reach}>
            <Animated.View style={arrow}>
              <View
                style={[
                  styles.arrow,
                  {
                    width: head,
                    height: head,
                    borderTopWidth: Math.max(3, size * 0.065),
                    borderRightWidth: Math.max(3, size * 0.065),
                    marginLeft: size * 0.24,
                    marginTop: size * 0.08,
                  },
                ]}
              />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { flexGrow: 1, justifyContent: "space-between", gap: 24 },
  out: { alignItems: "flex-end" },
  choices: { marginTop: 12, marginBottom: 20 },
  choice: { alignSelf: "flex-start", minHeight: 44, paddingVertical: 4 },
  grow: { flexDirection: "row", alignItems: "center", transformOrigin: "left" },
  arrow: { borderColor: "#ffffff", transform: [{ rotate: "45deg" }] },
});
