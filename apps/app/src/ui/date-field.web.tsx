import type { PlainDate } from "@precept-review/core";
import { FONT, useTheme } from "./theme";

/** The browser's own date picker. */
export function DateField({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: PlainDate;
  today: PlainDate;
  onChange: (date: PlainDate) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <input
      type="date"
      aria-label={label}
      value={value}
      required
      disabled={disabled}
      onChange={(event) => {
        // Empty while a date is only partly typed.
        if (event.target.value) onChange(event.target.value);
      }}
      style={{
        boxSizing: "border-box",
        width: "100%",
        minHeight: 48,
        padding: "8px 12px",
        border: `1px solid ${theme.outline}`,
        borderRadius: 8,
        background: theme.background,
        color: theme.ink,
        fontFamily: FONT.regular,
        fontSize: 16,
      }}
    />
  );
}
