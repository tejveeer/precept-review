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

type Variant = "body" | "small" | "label" | "heading" | "title";

const TEXT = StyleSheet.create({
  body: { fontFamily: FONT.regular, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 21 },
  label: { fontFamily: FONT.bold, fontSize: 16, lineHeight: 24 },
  heading: { fontFamily: FONT.bold, fontSize: 20, lineHeight: 26 },
  title: { fontFamily: FONT.bold, fontSize: 28, lineHeight: 34 },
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

export function Button({
  label,
  onPress,
  kind = "secondary",
  disabled = false,
  accessibilityLabel,
}: {
  label: string;
  /** Says more than the label, for screen readers. Must contain the label. */
  accessibilityLabel?: string;
  onPress: () => void;
  kind?: "primary" | "secondary";
  disabled?: boolean;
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
        { borderColor: theme.outline },
        primary && { backgroundColor: theme.action, borderColor: theme.action },
        (pressed || disabled) && styles.faded,
      ]}
    >
      <Text variant="label" color={primary ? theme.onAction : theme.ink}>
        {label}
      </Text>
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
        { borderColor: theme.outline },
        pressed && { backgroundColor: theme.soft },
        disabled && styles.faded,
      ]}
    >
      <Text variant="label">{icon}</Text>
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
    <View role="status" style={[styles.problem, styles.notice, { backgroundColor: theme.soft }]}>
      {children}
    </View>
  );
}

export function Field({
  label,
  hint,
  labelHidden = false,
  ...input
}: { label: string; hint?: string; labelHidden?: boolean } & TextInputProps) {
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
          { color: theme.ink, borderColor: theme.outline, backgroundColor: theme.background },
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
    <View role="alert" style={[styles.problem, { backgroundColor: theme.breached.background }]}>
      <Text color={theme.breached.ink}>{message}</Text>
    </View>
  );
}

export const Stack = ({ gap = 16, children }: { gap?: number; children: ReactNode }) => (
  <View style={{ gap }}>{children}</View>
);

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  faded: { opacity: 0.6 },
  field: { gap: 4 },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: 8,
  },
  problem: { padding: 14, borderRadius: 8 },
  notice: { gap: 12 },
  icon: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  checkbox: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  checkboxLabel: { flex: 1 },
  box: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderRadius: 6,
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
