import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text as NativeText,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { usePress } from "./press";
import { FONT, useTheme } from "./theme";

type Variant = "body" | "small" | "label" | "item" | "heading" | "title" | "name";

/** Three sizes, and a larger one for the app's name alone. Rank comes from weight, grey and coral. */
const TEXT = StyleSheet.create({
  small: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 21 },
  body: { fontFamily: FONT.regular, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: FONT.bold, fontSize: 16, lineHeight: 24 },
  item: { fontFamily: FONT.bold, fontSize: 20, lineHeight: 28 },
  heading: { fontFamily: FONT.light, fontSize: 20, lineHeight: 30 },
  title: { fontFamily: FONT.bold, fontSize: 20, lineHeight: 30 },
  name: { fontFamily: FONT.bold, fontSize: 32, lineHeight: 40, letterSpacing: -0.6 },
});
const LEVEL: Partial<Record<Variant, number>> = { name: 1, title: 1, heading: 2 };

export function Text({
  variant = "body",
  muted = false,
  color,
  style,
  ...props
}: TextProps & { variant?: Variant; muted?: boolean; color?: string }) {
  const theme = useTheme();
  const level = LEVEL[variant];
  return (
    <NativeText
      {...(level ? { role: "heading", "aria-level": level } : {})}
      {...props}
      style={[TEXT[variant], { color: color ?? (muted ? theme.muted : theme.ink) }, style]}
    />
  );
}

/**
 * Primary is a block of coral, which gives under a press and springs back a little past its size. It
 * is grey while there is nothing to press it for, or, if `calm`, while something else comes first. Secondary is an underlined word, and stays
 * still unless `give` is set. Quiet is the same in grey, for what changes, removes or goes back.
 */
export function Button({
  label,
  onPress,
  kind = "secondary",
  disabled = false,
  calm = false,
  next = false,
  end = false,
  give,
  accessibilityLabel,
}: {
  label: string;
  /** Says more than the label, for screen readers. Must contain the label. */
  accessibilityLabel?: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "quiet";
  disabled?: boolean;
  /** For a primary one that can be pressed, but isn't what to do next. */
  calm?: boolean;
  /** For a secondary one that is what to do next. */
  next?: boolean;
  /** Whether it sits at the end of a line, so its word lines up with the right edge. */
  end?: boolean;
  /** The size it presses in to. */
  give?: number;
}) {
  const theme = useTheme();
  const primary = kind === "primary";
  const press = usePress(give ?? 0.97);
  const moves = primary || give !== undefined;
  const word = kind === "quiet" ? theme.muted : next ? theme.accent : theme.ink;
  return (
    <Pressable
      role="button"
      {...(accessibilityLabel ? { "aria-label": accessibilityLabel } : {})}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      {...(moves ? press.handlers : {})}
      style={({ pressed }) => [
        styles.button,
        ((disabled && !primary) || (pressed && !moves)) && styles.faded,
      ]}
    >
      {primary ? (
        <Animated.View
          style={[
            styles.primary,
            { backgroundColor: disabled ? theme.soft : calm ? theme.chosen : theme.accentBlock },
            press.style,
          ]}
        >
          <Text variant="label" color={disabled ? theme.muted : calm ? theme.ink : theme.onAccent}>
            {label}
          </Text>
        </Animated.View>
      ) : (
        <Animated.View
          style={[
            styles.underline,
            end && styles.end,
            { borderColor: kind === "quiet" ? theme.chosen : next ? theme.accent : theme.outline },
            press.style,
          ]}
        >
          <Text color={word}>{label}</Text>
        </Animated.View>
      )}
    </Pressable>
  );
}

const TURN = { right: "45deg", left: "-135deg" } as const;

/** A chevron, drawn rather than typed. It stays easy to see when there is nowhere further to go. */
export function IconButton({
  points,
  label,
  onPress,
  disabled = false,
}: {
  points: keyof typeof TURN;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      role="button"
      aria-label={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.icon,
        pressed && { backgroundColor: theme.soft },
        disabled && styles.iconOff,
      ]}
    >
      <View
        style={[styles.chevron, { borderColor: theme.ink, transform: [{ rotate: TURN[points] }] }]}
      />
    </Pressable>
  );
}

/** Good news or a question. Announced without interrupting. */
export function Notice({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <View role="status" style={[styles.notice, { backgroundColor: theme.soft }]}>
      {children}
    </View>
  );
}

/** How long a field stays open after someone leaves it, so that what they press next holds still. */
const FOLD_AFTER = 300;

/** A line of ink draws itself along the foot of the field while someone writes in it. */
export function Field({
  label,
  hint,
  labelHidden = false,
  ruled = false,
  start,
  above,
  onFocus,
  onBlur,
  ...input
}: {
  label: string;
  hint?: string;
  labelHidden?: boolean;
  /**
   * A line to write on, as on ruled paper, instead of a tinted box. Long text folds to two lines
   * until someone selects it.
   */
  ruled?: boolean;
  /** Sits inside the field, at the left of the words. */
  start?: ReactNode;
  /** Sits inside the field, over the words. */
  above?: ReactNode;
} & TextInputProps) {
  const theme = useTheme();
  const drawn = useSharedValue(0);
  const ink = useAnimatedStyle(() => ({ transform: [{ scaleX: drawn.get() }] }));
  const [open, setOpen] = useState(false);
  const folding = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(folding.current);
    },
    [],
  );
  const words = input.value?.trim().replace(/\s+/g, " ") ?? "";
  const folded = ruled && !open && words !== "";
  const draw = (to: 0 | 1) => {
    drawn.set(withTiming(to, { duration: 380, easing: Easing.out(Easing.cubic) }));
  };
  return (
    <View style={styles.field}>
      {labelHidden ? null : <Text variant="label">{label}</Text>}
      {hint ? (
        <Text variant="small" muted>
          {hint}
        </Text>
      ) : null}
      <View style={ruled ? null : { backgroundColor: theme.soft }}>
        {above}
        <View style={styles.writing}>
          {start}
          <View style={styles.words}>
            <TextInput
              aria-label={label}
              placeholderTextColor={ruled ? theme.faint : theme.muted}
              selectionColor={theme.ink}
              {...input}
              onFocus={(event) => {
                clearTimeout(folding.current);
                setOpen(true);
                draw(1);
                onFocus?.(event);
              }}
              onBlur={(event) => {
                folding.current = setTimeout(() => {
                  setOpen(false);
                }, FOLD_AFTER);
                draw(0);
                onBlur?.(event);
              }}
              style={[
                TEXT.body,
                styles.input,
                { color: theme.ink },
                ruled && styles.ruled,
                start ? styles.beside : null,
                folded && styles.folded,
              ]}
            />
            {/* Drawn in place of the field, which stays underneath to be pressed and read aloud. */}
            {folded ? (
              <Text aria-hidden numberOfLines={2} style={styles.fold}>
                {words}
              </Text>
            ) : null}
          </View>
        </View>
        {ruled ? <View style={[styles.rule, { backgroundColor: theme.outline }]} /> : null}
        <Animated.View style={[styles.ink, { backgroundColor: theme.ink }, ink]} />
      </View>
    </View>
  );
}

/** One line of a list of settings: what it is and how it stands, with its action at the end. */
export const Row = ({
  name,
  detail,
  children,
}: {
  name: string;
  detail: string;
  children?: ReactNode;
}) => (
  <View style={styles.row}>
    <View style={styles.rowText}>
      <Text variant="label">{name}</Text>
      <Text muted>{detail}</Text>
    </View>
    {children}
  </View>
);

/** Announced by screen readers when it appears. */
export function Problem({ message }: { message: string | null }) {
  const theme = useTheme();
  if (!message) return null;
  return (
    <View role="alert">
      <Text color={theme.problem}>{message}</Text>
    </View>
  );
}

export const Stack = ({ gap = 16, children }: { gap?: number; children: ReactNode }) => (
  <View style={{ gap }}>{children}</View>
);

const styles = StyleSheet.create({
  button: { minWidth: 44, minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  primary: { minHeight: 48, paddingHorizontal: 22, alignItems: "center", justifyContent: "center" },
  underline: { alignSelf: "flex-start", borderBottomWidth: 1 },
  end: { alignSelf: "flex-end" },
  faded: { opacity: 0.45 },
  off: { opacity: 0.25 },
  field: { gap: 4 },
  input: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 12 },
  writing: { flexDirection: "row", alignItems: "flex-end" },
  words: { flex: 1, minWidth: 0 },
  beside: { paddingLeft: 0 },
  ruled: { minHeight: 44, paddingHorizontal: 0, paddingTop: 11, paddingBottom: 8 },
  folded: { position: "absolute", top: 0, left: 0, width: "100%", height: "100%", opacity: 0 },
  // Margins, because a third line would show through padding.
  fold: { marginTop: 11, marginBottom: 8, pointerEvents: "none" },
  rule: { position: "absolute", right: 0, bottom: 0, left: 0, height: 1 },
  ink: {
    position: "absolute",
    right: 0,
    bottom: 0,
    left: 0,
    height: 2,
    transformOrigin: "left",
    pointerEvents: "none",
  },
  notice: { padding: 16, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 20 },
  rowText: { flex: 1 },
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  iconOff: { opacity: 0.5 },
  chevron: { width: 13, height: 13, borderTopWidth: 2, borderRightWidth: 2 },
});

/** Runs one task at a time, with its progress and any problem ready to show. */
export function useTask(explain: (error: unknown) => string) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    work()
      .catch((error: unknown) => {
        setProblem(explain(error));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return { busy, problem, setProblem, run };
}
