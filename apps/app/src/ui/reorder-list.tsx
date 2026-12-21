import { moveItem } from "@precept-review/core";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { IconButton, Text } from "./controls";
import { useTheme } from "./theme";

const ROW = 64;
/** Reanimated skips these movements when the device asks for reduced motion. */
const settle = (to: number) => withTiming(to, { duration: 180 });

export interface ReorderItem {
  id: string;
  title: string;
}

/** Rows can be dragged by their handle, or moved one step with buttons. */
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
  const position = useAnimatedStyle(() => ({ transform: [{ translateY: top.get() }] }));

  return (
    <Animated.View
      role="listitem"
      // Read in the order shown, not the order drawn.
      aria-posinset={index + 1}
      aria-setsize={count}
      style={[
        styles.row,
        { borderColor: theme.line, backgroundColor: dragging ? theme.soft : theme.background },
        dragging && styles.lifted,
        position,
      ]}
    >
      <GestureDetector gesture={drag} touchAction="none">
        <View testID={`drag-${title}`} aria-hidden style={styles.handle}>
          <Text muted style={styles.grip}>
            ⠿
          </Text>
        </View>
      </GestureDetector>
      <Text variant="label" numberOfLines={2} style={styles.title}>
        {title}
      </Text>
      <IconButton
        icon="↑"
        label={`Move ${title} up`}
        disabled={disabled || index === 0}
        onPress={() => {
          onMove(index - 1);
        }}
      />
      <IconButton
        icon="↓"
        label={`Move ${title} down`}
        disabled={disabled || index === count - 1}
        onPress={() => {
          onMove(index + 1);
        }}
      />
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
    gap: 8,
    borderTopWidth: 1,
  },
  lifted: { zIndex: 1, borderRadius: 8 },
  handle: { width: 44, height: ROW, alignItems: "center", justifyContent: "center" },
  grip: { fontSize: 22, userSelect: "none" },
  title: { flex: 1 },
});
