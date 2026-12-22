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
import { FONT, useTheme } from "./theme";

type Variant = "body" | "small" | "label" | "item" | "heading" | "title";

/** Names and titles are in the serif, one size. Rank comes from the face, weight and grey. */
const TEXT = StyleSheet.create({
  small: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 21 },
  body: { fontFamily: FONT.regular, fontSize: 16, lineHeight: 24 },
  label: { fontFamily: FONT.bold, fontSize: 16, lineHeight: 24 },
  item: { fontFamily: FONT.serifMedium, fontSize: 22, lineHeight: 28 },
  heading: { fontFamily: FONT.serif, fontSize: 22, lineHeight: 30 },
  title: { fontFamily: FONT.serifMedium, fontSize: 22, lineHeight: 30 },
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

export function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
}: {
  icon: string;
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
      <Text style={styles.arrow}>{icon}</Text>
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

export function Field({
  label,
  hint,
  labelHidden = false,
  plain = false,
  ...input
}: {
  label: string;
  hint?: string;
  labelHidden?: boolean;
  /** Without a box, for writing straight onto the page. */
  plain?: boolean;
} & TextInputProps) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      {labelHidden ? null : <Text variant="label">{label}</Text>}
      {hint ? (
        <Text variant="small" muted>
          {hint}
        </Text>
      ) : null}
      <TextInput
        aria-label={label}
        placeholderTextColor={theme.muted}
        {...input}
        style={[
          TEXT.body,
          styles.input,
          { color: theme.ink },
          plain ? styles.plain : { backgroundColor: theme.soft },
        ]}
      />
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
  primary: { minHeight: 48, paddingHorizontal: 22, alignItems: "center" },
  underline: { alignSelf: "flex-start", borderBottomWidth: 1 },
  end: { alignSelf: "flex-end" },
  faded: { opacity: 0.45 },
  off: { opacity: 0.25 },
  field: { gap: 4 },
  input: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 12 },
  plain: { minHeight: 44, paddingHorizontal: 0, paddingVertical: 10 },
  notice: { padding: 16, gap: 12 },
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  arrow: { fontSize: 20, lineHeight: 28 },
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
