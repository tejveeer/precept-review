import DateTimePicker from "@react-native-community/datetimepicker";
import type { PlainDate } from "@precept-review/core";
import { useState } from "react";
import { Button } from "./controls";
import { shortDate } from "./dates";

const pad = (n: number) => String(n).padStart(2, "0");

/** Opens the phone's date picker. */
export function DateField({
  label,
  value,
  today,
  onChange,
  disabled = false,
}: {
  label: string;
  value: PlainDate;
  today: PlainDate;
  onChange: (date: PlainDate) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        label={shortDate(value, today)}
        accessibilityLabel={`${label}: ${shortDate(value, today)}`}
        disabled={disabled}
        onPress={() => {
          setOpen(true);
        }}
      />
      {open ? (
        <DateTimePicker
          mode="date"
          // Noon in the phone's zone, so the picker shows the same calendar day.
          value={new Date(`${value}T12:00:00`)}
          onDismiss={() => {
            setOpen(false);
          }}
          onValueChange={(_, picked) => {
            setOpen(false);
            onChange(
              `${picked.getFullYear()}-${pad(picked.getMonth() + 1)}-${pad(picked.getDate())}`,
            );
          }}
        />
      ) : null}
    </>
  );
}
