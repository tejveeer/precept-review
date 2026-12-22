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
        maxWidth: 200,
        minHeight: 48,
        padding: "8px 12px",
        border: 0,
        borderRadius: 0,
        background: theme.soft,
        color: theme.ink,
        fontFamily: FONT.regular,
        fontSize: 16,
      }}
    />
  );
}
