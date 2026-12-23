import { moveItem } from "@precept-review/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTheme } from "./theme";

/** Reanimated skips these movements when the device asks for reduced motion. */
const settle = (to: number) => withTiming(to, { duration: 180 });

export interface SortableItem {
  id: string;
  title: string;
}

/**
 * Rows of any height, dragged by their handle. The handle is also a slider, so that arrow keys and
 * screen readers can move a row one step at a time.
 */
export function Sortable<Item extends SortableItem>({
  items,
  drawn,
  minHeight,
  disabled = false,
  onChange,
  onDrag,
  onDrop,
  children,
}: {
  items: readonly Item[];
  /**
   * The same rows in an order that dragging never changes, so that a row keeps its place in the tree
   * while it moves.
   */
  drawn: readonly Item[];
  /** Each row's height until it is measured, and the least it can have. */
  minHeight: number;
  disabled?: boolean;
  onChange: (ids: string[]) => void;
  /** When a row starts to move. */
  onDrag?: () => void;
  /** When a row has been put somewhere, after the last `onChange`. */
  onDrop?: () => void;
  children: (item: Item) => ReactNode;
}) {
  const [heights, setHeights] = useState<Readonly<Record<string, number>>>({});
  const ids = items.map((item) => item.id);
  const height = (id: string) => heights[id] ?? minHeight;
  const total = (some: readonly string[]) => some.reduce((sum, id) => sum + height(id), 0);
  return (
    <View role="list" style={{ height: total(ids) }}>
      {drawn.map((item) => {
        const index = ids.indexOf(item.id);
        const others = ids.filter((id) => id !== item.id);
        return (
          <Row
            key={item.id}
            title={item.title}
            top={total(ids.slice(0, index))}
            lowest={total(others)}
            index={index}
            count={ids.length}
            minHeight={minHeight}
            disabled={disabled}
            onDrag={onDrag}
            onDrop={onDrop}
            onHeight={(next) => {
              setHeights((now) => (now[item.id] === next ? now : { ...now, [item.id]: next }));
            }}
            onDropAt={(y) => {
              // The gap whose top is nearest to the row's own.
              const gaps = ids.map((_, at) => Math.abs(total(others.slice(0, at)) - y));
              return gaps.indexOf(Math.min(...gaps));
            }}
            onMove={(to) => {
              onChange(moveItem(ids, index, to));
            }}
          >
            {children(item)}
          </Row>
        );
      })}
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
  top,
  lowest,
  index,
  count,
  minHeight,
  disabled,
  onDrag,
  onDrop,
  onHeight,
  onDropAt,
  onMove,
  children,
}: {
  title: string;
  top: number;
  /** The furthest down it can go. */
  lowest: number;
  index: number;
  count: number;
  minHeight: number;
  disabled: boolean;
  onDrag: (() => void) | undefined;
  onDrop: (() => void) | undefined;
  onHeight: (height: number) => void;
  /** Which place a row at this height belongs in. */
  onDropAt: (y: number) => number;
  onMove: (to: number) => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const at = useSharedValue(top);
  const [dragging, setDragging] = useState(false);
  const from = useRef(0);
  const placed = useRef(false);

  useEffect(() => {
    if (dragging) return;
    // Straight to its place the first time, when the heights above it have only just been measured.
    at.set(placed.current ? settle(top) : top);
    const soon = setTimeout(() => {
      placed.current = true;
    }, 100);
    return () => {
      clearTimeout(soon);
    };
  }, [dragging, top, at]);

  const drag = usePanGesture({
    runOnJS: true,
    enabled: !disabled,
    minDistance: 4,
    onActivate: () => {
      from.current = top;
      setDragging(true);
      onDrag?.();
    },
    onUpdate: (event) => {
      const y = Math.max(0, Math.min(from.current + event.translationY, lowest));
      at.set(y);
      const to = onDropAt(y);
      if (to !== index) onMove(to);
    },
    onFinalize: () => {
      setDragging(false);
      onDrop?.();
    },
  });
  const step = (by: 1 | -1) => {
    const to = index + by;
    if (disabled || to < 0 || to >= count) return;
    onMove(to);
    onDrop?.();
  };
  const position = useAnimatedStyle(() => ({ transform: [{ translateY: at.get() }] }));

  return (
    <Animated.View
      role="listitem"
      // Read in the order shown, not the order drawn.
      aria-posinset={index + 1}
      aria-setsize={count}
      onLayout={(event) => {
        onHeight(event.nativeEvent.layout.height);
      }}
      style={[
        styles.row,
        { minHeight, backgroundColor: dragging ? theme.soft : theme.background },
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
          style={[styles.handle, { height: minHeight }]}
        >
          {[0, 1, 2, 3, 4, 5].map((dot) => (
            <View key={dot} style={[styles.dot, { backgroundColor: theme.muted }]} />
          ))}
        </View>
      </GestureDetector>
      <View style={styles.content}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { position: "absolute", left: 0, right: 0, flexDirection: "row", alignItems: "flex-start" },
  lifted: { zIndex: 1 },
  handle: {
    width: 44,
    flexDirection: "row",
    flexWrap: "wrap",
    alignContent: "center",
    gap: 5,
    // Leaves room for two dots on a line, at the left edge.
    paddingRight: 30,
  },
  dot: { width: 4, height: 4 },
  content: { flex: 1 },
});
