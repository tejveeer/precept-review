import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { loadTimeZones } from "../data/api";
import { explain } from "../data/errors";
import { Button, Field, Problem, Stack, Text } from "./controls";
import { useTheme } from "./theme";

const readable = (zone: string) => zone.replaceAll("_", " ");
const SHOWN = 8;

/** Shows the chosen time zone, with a searchable list behind "Change". */
export function TimeZonePicker({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (zone: string) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [zones, setZones] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open || zones) return;
    loadTimeZones().then(setZones, (error: unknown) => {
      setProblem(explain(error));
    });
  }, [open, zones]);

  if (!open)
    return (
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text variant="label">Time zone</Text>
          <Text muted>{readable(value)}</Text>
        </View>
        <Button
          label="Change"
          disabled={disabled}
          onPress={() => {
            setProblem(null);
            setOpen(true);
          }}
        />
      </View>
    );

  const wanted = search.trim().toLowerCase();
  const matches = (zones ?? []).filter((z) => readable(z).toLowerCase().includes(wanted));
  return (
    <Stack gap={8}>
      <Field
        label="Search time zones"
        placeholder="City or region"
        value={search}
        onChangeText={setSearch}
        autoCorrect={false}
        autoFocus
      />
      <Problem message={problem} />
      <View>
        {(wanted ? matches : []).slice(0, SHOWN).map((zone) => (
          <Pressable
            key={zone}
            role="button"
            onPress={() => {
              setOpen(false);
              setSearch("");
              onChange(zone);
            }}
            style={({ pressed }) => [
              styles.option,
              { borderColor: theme.line },
              pressed && { backgroundColor: theme.soft },
            ]}
          >
            <Text>{readable(zone)}</Text>
          </Pressable>
        ))}
      </View>
      {wanted && zones ? (
        <Text variant="small" muted>
          {matches.length === 0
            ? "No match. Try the nearest large city."
            : matches.length > SHOWN
              ? `${matches.length - SHOWN} more. Keep typing to narrow it down.`
              : ""}
        </Text>
      ) : null}
      <Button
        label="Cancel"
        onPress={() => {
          setOpen(false);
          setSearch("");
        }}
      />
    </Stack>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  option: { minHeight: 48, justifyContent: "center", paddingHorizontal: 12, borderBottomWidth: 1 },
});
