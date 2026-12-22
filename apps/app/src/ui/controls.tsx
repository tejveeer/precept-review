import { useState, type ReactNode } from "react";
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
import { FONT, useTheme } from "./theme";

type Variant = "body" | "small" | "label" | "item" | "heading" | "title";

/** One serif in three sizes. Rank comes from size, weight and grey. */
const TEXT = StyleSheet.create({
  small: { fontFamily: FONT.regular, fontSize: 15, lineHeight: 21 },
  body: { fontFamily: FONT.regular, fontSize: 17, lineHeight: 24 },
  label: { fontFamily: FONT.bold, fontSize: 17, lineHeight: 24 },
  item: { fontFamily: FONT.medium, fontSize: 22, lineHeight: 28 },
  heading: { fontFamily: FONT.regular, fontSize: 22, lineHeight: 30 },
  title: { fontFamily: FONT.medium, fontSize: 22, lineHeight: 30 },
});
const LEVEL: Partial<Record<Variant, number>> = { title: 1, heading: 2 };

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

/** Primary is a block of ink. Secondary is an underlined word. */
export function Button({
  label,
  onPress,
  kind = "secondary",
  disabled = false,
  end = false,
  accessibilityLabel,
}: {
  label: string;
  /** Says more than the label, for screen readers. Must contain the label. */
  accessibilityLabel?: string;
  onPress: () => void;
  kind?: "primary" | "secondary";
  disabled?: boolean;
  /** Whether it sits at the end of a line, so its word lines up with the right edge. */
  end?: boolean;
}) {
  const theme = useTheme();
  const primary = kind === "primary";
  return (
    <Pressable
      role="button"
      {...(accessibilityLabel ? { "aria-label": accessibilityLabel } : {})}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary && [styles.primary, { backgroundColor: theme.action }],
        (pressed || disabled) && styles.faded,
      ]}
    >
      {primary ? (
        <Text variant="label" color={theme.onAction}>
          {label}
        </Text>
      ) : (
        <View style={[styles.underline, end && styles.end, { borderColor: theme.outline }]}>
          <Text>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const TURN = { up: "-45deg", right: "45deg", down: "135deg", left: "-135deg" } as const;

/** A fine chevron, drawn rather than typed so that its line is as light as the underlines. */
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
        disabled && styles.off,
      ]}
    >
      <View
        style={[styles.chevron, { borderColor: theme.ink, transform: [{ rotate: TURN[points] }] }]}
      />
    </Pressable>
  );
}

export function Checkbox({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      role="checkbox"
      aria-checked={checked}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={() => {
        onChange(!checked);
      }}
      style={styles.checkbox}
    >
      <View
        style={[
          styles.box,
          { borderColor: theme.outline },
          checked && { backgroundColor: theme.action, borderColor: theme.action },
        ]}
      >
        {checked ? (
          <Text variant="small" aria-hidden color={theme.onAction}>
            ✓
          </Text>
        ) : null}
      </View>
      <Text style={styles.checkboxLabel}>{label}</Text>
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

/** A line of ink draws itself along the foot of the field while someone writes in it. */
export function Field({
  label,
  hint,
  labelHidden = false,
  ruled = false,
  onFocus,
  onBlur,
  ...input
}: {
  label: string;
  hint?: string;
  labelHidden?: boolean;
  /** A line to write on, as on ruled paper, instead of a tinted box. */
  ruled?: boolean;
} & TextInputProps) {
  const theme = useTheme();
  const drawn = useSharedValue(0);
  const ink = useAnimatedStyle(() => ({ transform: [{ scaleX: drawn.get() }] }));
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
      <View>
        <TextInput
          aria-label={label}
          placeholderTextColor={theme.muted}
          selectionColor={theme.ink}
          {...input}
          onFocus={(event) => {
            draw(1);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            draw(0);
            onBlur?.(event);
          }}
          style={[
            TEXT.body,
            styles.input,
            { color: theme.ink },
            ruled ? styles.ruled : { backgroundColor: theme.soft },
          ]}
        />
        {ruled ? <View style={[styles.rule, { backgroundColor: theme.outline }]} /> : null}
        <Animated.View style={[styles.ink, { backgroundColor: theme.ink }, ink]} />
      </View>
    </View>
  );
}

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
  // The serif sits high in its line, so blocks around it are a little deeper above.
  primary: { minHeight: 48, paddingTop: 4, paddingHorizontal: 22, alignItems: "center" },
  underline: { alignSelf: "flex-start", borderBottomWidth: 1 },
  end: { alignSelf: "flex-end" },
  faded: { opacity: 0.45 },
  off: { opacity: 0.25 },
  field: { gap: 4 },
  input: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 12 },
  ruled: { minHeight: 44, paddingHorizontal: 0, paddingTop: 12, paddingBottom: 6 },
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
  icon: { width: 44, height: 44, paddingBottom: 4, alignItems: "center", justifyContent: "center" },
  chevron: { width: 11, height: 11, borderTopWidth: 1, borderRightWidth: 1 },
  checkbox: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  checkboxLabel: { flex: 1 },
  box: {
    width: 22,
    height: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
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
