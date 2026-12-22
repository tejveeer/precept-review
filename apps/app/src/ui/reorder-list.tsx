import { moveItem } from "@precept-review/core";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Text } from "./controls";
import { useTheme } from "./theme";

const ROW = 64;
/** Reanimated skips these movements when the device asks for reduced motion. */
const settle = (to: number) => withTiming(to, { duration: 180 });

export interface ReorderItem {
  id: string;
  title: string;
}

/**
 * Rows are dragged by their handle. The handle is also a slider, so that arrow keys and screen
 * readers can move a row one step at a time.
 */
export function ReorderList({
  items,
  onChange,
  disabled = false,
}: {
  items: readonly ReorderItem[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const ids = items.map((item) => item.id);
  return (
    <View role="list" style={{ height: items.length * ROW }}>
      {/* Drawn in a fixed order, so a row keeps its place in the tree while it is dragged. */}
      {[...items]
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .map((item) => (
          <Row
            key={item.id}
            title={item.title}
            index={ids.indexOf(item.id)}
            count={items.length}
            disabled={disabled}
            onMove={(to) => {
              onChange(moveItem(ids, ids.indexOf(item.id), to));
            }}
          />
        ))}
    </View>
  );
}

/** Arrow keys on the web, which React Native's own types don't cover. */
const onArrow = (step: (by: 1 | -1) => void): object => ({
  onKeyDown: (event: { key: string; preventDefault: () => void }) => {
    const by = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
    if (!by) return;
    // Otherwise the page scrolls as well.
    event.preventDefault();
    step(by > 0 ? 1 : -1);
  },
});

function Row({
  title,
  index,
  count,
  onMove,
  disabled,
}: {
  title: string;
  index: number;
  count: number;
  onMove: (to: number) => void;
  disabled: boolean;
}) {
  const theme = useTheme();
  const top = useSharedValue(index * ROW);
  const [dragging, setDragging] = useState(false);
  const from = useRef(0);

  useEffect(() => {
    if (!dragging) top.set(settle(index * ROW));
  }, [dragging, index, top]);

  const drag = usePanGesture({
    runOnJS: true,
    enabled: !disabled,
    minDistance: 4,
    onActivate: () => {
      from.current = index * ROW;
      setDragging(true);
    },
    onUpdate: (event) => {
      const y = Math.max(0, Math.min(from.current + event.translationY, (count - 1) * ROW));
      top.set(y);
      const to = Math.round(y / ROW);
      if (to !== index) onMove(to);
    },
    onFinalize: () => {
      setDragging(false);
    },
  });
  const step = (by: 1 | -1) => {
    const to = index + by;
    if (!disabled && to >= 0 && to < count) onMove(to);
  };
  const position = useAnimatedStyle(() => ({ transform: [{ translateY: top.get() }] }));

  return (
    <Animated.View
      role="listitem"
      // Read in the order shown, not the order drawn.
      aria-posinset={index + 1}
      aria-setsize={count}
      style={[
        styles.row,
        { backgroundColor: dragging ? theme.soft : theme.background },
        dragging && styles.lifted,
        position,
      ]}
    >
      <GestureDetector gesture={drag} touchAction="none">
        <View
          testID={`drag-${title}`}
          role="slider"
          aria-label={`Move ${title}`}
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={index + 1}
          aria-valuetext={`${index + 1} of ${count}`}
          aria-disabled={disabled}
          tabIndex={0}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={({ nativeEvent }) => {
            step(nativeEvent.actionName === "increment" ? 1 : -1);
          }}
          {...onArrow(step)}
          style={styles.handle}
        >
          {[0, 1, 2, 3, 4, 5].map((dot) => (
            <View key={dot} style={[styles.dot, { backgroundColor: theme.muted }]} />
          ))}
        </View>
      </GestureDetector>
      <Text variant="item" numberOfLines={2} style={styles.title}>
        {title}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: "absolute",
    left: 0,
    right: 0,
    height: ROW,
    flexDirection: "row",
    alignItems: "center",
  },
  lifted: { zIndex: 1 },
  handle: {
    width: 44,
    height: ROW,
    flexDirection: "row",
    flexWrap: "wrap",
    alignContent: "center",
    gap: 5,
    // Leaves room for two dots on a line, at the left edge.
    paddingRight: 30,
  },
  dot: { width: 4, height: 4 },
  title: { flex: 1 },
});
