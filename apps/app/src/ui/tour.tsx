import { STATUSES } from "@precept-review/core";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useTour, type Place } from "../data/tour";
import { TOUR, type TourStep, type TourTargetName } from "../data/tour-steps";
import { Text } from "./controls";
import { COLUMN, useLayout } from "./layout";
import { useReveal, type RevealTo } from "./screen";
import { STATUS_NAMES } from "./status-buttons";
import { useTheme } from "./theme";

type ViewRef = ComponentRef<typeof View>;

/** Whether it is about what was written, which is at the end of what is shown. */
const atEnd = ({ example }: TourStep) =>
  example === "square" || example === "day" || example === "precept";

/** A day is selected at the top of the week, so that has to show, and as much below it as fits. */
const revealTo = (step: TourStep): RevealTo =>
  step.example === "day" ? "start" : atEnd(step) ? "end" : "middle";

/** Something the tour points at. Otherwise an ordinary View. */
export function TourTarget({
  name,
  style,
  children,
}: {
  name: TourTargetName;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { step, report } = useTour();
  const reveal = useReveal();
  const view = useRef<ViewRef>(null);
  const on = step?.target === name;
  const to = step ? revealTo(step) : "middle";
  useEffect(() => {
    if (!on) return;
    if (view.current) reveal(view.current, to);
    // It moves when the page scrolls and grows when someone writes in it, so it is followed.
    let last = "";
    const follow = setInterval(() => {
      view.current?.measureInWindow((x, y, width, height) => {
        const now = [x, y, width, height].map(Math.round).join();
        // Reported once it has come to rest.
        if (now === last) report(name, { x, y, width, height });
        last = now;
      });
    }, 90);
    return () => {
      clearInterval(follow);
    };
    // Each step looks again, since the one before may have shown the same thing with less in it.
  }, [on, step, to, name, report, reveal]);
  return (
    <View ref={view} style={style}>
      {children}
    </View>
  );
}

/** Room left around what is shown, and between it and the card. */
const AIR = 12;
const EASE = Easing.out(Easing.cubic);

/** Pales the page around one thing, as Review does around a square, and says a few words beside it. */
export function Tour() {
  const { step, index, place, next, end } = useTour();
  const router = useRouter();
  const { gutter } = useLayout();
  const area = useRef<ViewRef>(null);
  const [frame, setFrame] = useState<Place | null>(null);
  const [card, setCard] = useState(0);
  // Nothing may be there to point at, such as on a day with no precepts. The words still come.
  const [late, setLate] = useState<number | null>(null);
  const shown = useSharedValue(0);
  const ready = step !== null && frame !== null && (place !== null || late === index);

  useEffect(() => {
    if (!step) return;
    const soon = setTimeout(() => {
      setLate(index);
    }, 2500);
    return () => {
      clearTimeout(soon);
    };
  }, [step, index]);
  useEffect(() => {
    shown.set(ready ? withTiming(1, { duration: 380, easing: EASE }) : 0);
  }, [ready, index, shown]);
  useEffect(() => {
    if (Platform.OS !== "web" || !step) return;
    const leave = (event: KeyboardEvent) => {
      if (event.key === "Escape") end();
    };
    window.addEventListener("keydown", leave);
    return () => {
      window.removeEventListener("keydown", leave);
    };
  }, [step, end]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }));

  if (!step) return null;
  const last = index === TOUR.length - 1;
  const height = frame?.height ?? 0;
  const top = place && frame ? Math.max(0, place.y - frame.y - AIR) : height;
  const bottom = place && frame ? Math.min(height, place.y - frame.y + place.height + AIR) : height;
  return (
    <View
      ref={area}
      style={styles.area}
      onLayout={() => {
        area.current?.measureInWindow((x, y, w, h) => {
          setFrame({ x, y, width: w, height: h });
        });
      }}
    >
      {ready ? (
        <>
          {place ? <Veil top={top} bottom={bottom} fade={fade} /> : null}
          <Animated.View
            key={index}
            onLayout={(event) => {
              setCard(event.nativeEvent.layout.height);
            }}
            style={[
              styles.card,
              { top: beside(top, bottom, height, card, atEnd(step)), left: gutter, right: gutter },
              // Placed by its own height, so it waits until that is known.
              card ? fade : styles.unseen,
            ]}
          >
            <Card
              step={step}
              count={`${String(index + 1)} of ${String(TOUR.length)}`}
              last={last}
              onNext={() => {
                if (!last) next();
                else {
                  end();
                  router.replace("/record");
                }
              }}
              onEnd={end}
            />
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

/** Below what is shown if there is room, or else above it, or else over the end of it that matters less. */
function beside(
  top: number,
  bottom: number,
  height: number,
  card: number,
  keepEnd: boolean,
): number {
  if (height - bottom >= card + AIR) return bottom;
  if (top >= card + AIR) return top - card;
  return keepEnd || top > height - bottom ? AIR : height - card - AIR;
}

type Fade = ReturnType<typeof useAnimatedStyle>;

/** Everything above and below what is shown. It can't be pressed; what is shown can. */
function Veil({ top, bottom, fade }: { top: number; bottom: number; fade: Fade }) {
  const { background } = useTheme();
  const pale = <View style={[styles.pale, { backgroundColor: background }]} />;
  return (
    <>
      <Animated.View style={[styles.strip, { top: 0, height: top }, fade]}>{pale}</Animated.View>
      <Animated.View style={[styles.strip, { top: bottom, bottom: 0 }, fade]}>{pale}</Animated.View>
    </>
  );
}

/** Reversed colours, like the app's other card, so it stands clear of the page. */
function Card({
  step,
  count,
  last,
  onNext,
  onEnd,
}: {
  step: TourStep;
  count: string;
  last: boolean;
  onNext: () => void;
  onEnd: () => void;
}) {
  const theme = useTheme();
  const ink = theme.onAction;
  const { meanings } = step;
  return (
    <View role="region" aria-label="Tour" style={[styles.body, { backgroundColor: theme.action }]}>
      <View role="status">
        <Text variant="label" color={ink}>
          {step.title}
        </Text>
        {meanings ? (
          <View style={styles.meanings}>
            {STATUSES.map((status) => (
              <View key={status} style={styles.meaning}>
                {/* Outlined, because Fragile is nearly the colour of the card. */}
                <View
                  style={[
                    styles.swatch,
                    { backgroundColor: theme[status].background, borderColor: theme.outline },
                  ]}
                />
                <Text variant="small" color={ink} style={styles.status}>
                  {STATUS_NAMES[status]}
                </Text>
                <Text variant="small" color={ink} style={[styles.quiet, styles.grow]}>
                  {meanings[status]}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        <Text variant="small" color={ink} style={styles.quiet}>
          {step.about}
        </Text>
      </View>
      <View style={styles.foot}>
        <Text variant="small" color={ink} style={[styles.quiet, styles.grow]}>
          {count}
        </Text>
        {last ? null : <Word label="Skip" color={ink} onPress={onEnd} quiet />}
        <Word label={last ? "Start today’s review" : "Next"} color={ink} onPress={onNext} />
      </View>
    </View>
  );
}

const Word = ({
  label,
  color,
  quiet = false,
  onPress,
}: {
  label: string;
  color: string;
  quiet?: boolean;
  onPress: () => void;
}) => (
  <Pressable
    role="button"
    aria-label={quiet ? "Skip the tour" : label}
    onPress={onPress}
    style={({ pressed }) => [styles.word, pressed && styles.quiet]}
  >
    <Text variant={quiet ? "body" : "label"} color={color} style={quiet && styles.quiet}>
      {label}
    </Text>
  </Pressable>
);

const styles = StyleSheet.create({
  area: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    pointerEvents: "box-none",
  },
  strip: { position: "absolute", left: 0, right: 0 },
  pale: { flex: 1, opacity: 0.78 },
  card: { position: "absolute", maxWidth: COLUMN },
  unseen: { opacity: 0 },
  body: { paddingTop: 14, paddingHorizontal: 18, paddingBottom: 4 },
  meanings: { paddingVertical: 8, gap: 2 },
  meaning: { flexDirection: "row", alignItems: "center", gap: 10 },
  swatch: { width: 12, height: 12, borderWidth: 1 },
  status: { width: 64 },
  quiet: { opacity: 0.75 },
  grow: { flex: 1 },
  foot: { flexDirection: "row", alignItems: "center", gap: 24 },
  word: { minHeight: 44, minWidth: 44, alignItems: "flex-end", justifyContent: "center" },
});
