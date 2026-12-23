import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Text } from "./controls";
import { SQUARE_GIVE, usePress } from "./press";
import { useTheme } from "./theme";

export interface MenuItem {
  label: string;
  onPress: () => void;
  /** For what can't be undone: what to press after `label` to go through with it. */
  confirm?: string;
}

/** Three dots at the end of a line, for things done rarely. What they open lies over the page. */
export function Menu({
  label,
  items,
  disabled = false,
}: {
  label: string;
  items: readonly MenuItem[];
  disabled?: boolean;
}) {
  const theme = useTheme();
  const press = usePress(SQUARE_GIVE);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<MenuItem>();
  const close = () => {
    setOpen(false);
    setAsking(undefined);
  };
  useEffect(() => {
    if (!open || Platform.OS !== "web") return;
    // On the whole page, because what was pressed last may be gone from the menu.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      setAsking(undefined);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const shown: readonly MenuItem[] = asking
    ? [
        { label: asking.confirm ?? asking.label, onPress: asking.onPress },
        { label: "Keep", onPress: () => undefined },
      ]
    : items;
  return (
    <View style={open && styles.above}>
      {open ? <Pressable aria-hidden tabIndex={-1} onPress={close} style={styles.outside} /> : null}
      <Pressable
        role="button"
        aria-label={label}
        aria-expanded={open}
        disabled={disabled}
        onPress={() => {
          if (open) close();
          else setOpen(true);
        }}
        {...press.handlers}
      >
        <Animated.View style={[styles.dots, press.style]}>
          {[0, 1, 2].map((n) => (
            <View key={n} style={[styles.dot, { backgroundColor: theme.ink }]} />
          ))}
        </Animated.View>
      </Pressable>
      {open ? (
        <View
          role="group"
          aria-label={label}
          style={[styles.items, { backgroundColor: theme.background, borderColor: theme.outline }]}
        >
          {shown.map((item) => (
            <Pressable
              key={item.label}
              role="button"
              onPress={() => {
                if (item.confirm) {
                  setAsking(item);
                  return;
                }
                close();
                item.onPress();
              }}
              style={({ pressed }) => [styles.item, pressed && { backgroundColor: theme.soft }]}
            >
              <Text numberOfLines={1}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  above: { zIndex: 1 },
  // Far past the screen on every side, so pressing anywhere else closes the menu.
  outside: { position: "absolute", top: -4000, right: -4000, bottom: -4000, left: -4000 },
  // The last dot lines up with the right edge.
  dots: {
    width: 44,
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
  },
  dot: { width: 4, height: 4, borderRadius: 2 },
  items: { position: "absolute", top: 44, right: 0, minWidth: 180, borderWidth: 1 },
  item: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16 },
});
