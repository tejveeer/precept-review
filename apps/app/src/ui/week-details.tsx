import type { PlainDate, Status, Week } from "@precept-review/core";
import { StyleSheet, View } from "react-native";
import { Button, Stack, Text } from "./controls";
import { dayHeading, shortDate } from "./dates";
import { covers, isQuiet, isStatus, LETTER, STATE_NAMES, type Selected } from "./review-squares";
import { STATUS_NAMES } from "./status-buttons";
import { useTheme } from "./theme";

/**
 * What was written about the selected square, or everything written on a day or about a precept that
 * week. In a list, the words start where the squares do, beside what each is about.
 */
export function WeekDetails({
  week,
  selected,
  today,
  compact,
  onOpenDay,
  onClear,
}: {
  week: Week;
  selected: Selected;
  today: PlainDate;
  /** On phones, the words go below what they are about instead. */
  compact: boolean;
  onOpenDay: (date: PlainDate) => void;
  onClear: () => void;
}) {
  const { versionId, date } = selected;
  const found = week.rows.flatMap((row) =>
    row.cells
      .filter((cell) => covers(selected, row.version.id, cell.date))
      .map((cell) => ({ version: row.version, cell })),
  );
  const [first] = found;
  if (!first) return null;
  const square = versionId !== null && date !== null;
  const title = square
    ? "Observation"
    : date
      ? (compact ? shortDate : dayHeading)(date, today)
      : first.version.title;
  const written = found.filter(({ cell }) => cell.observation);
  const nothing =
    square && isQuiet(first.cell.state)
      ? STATE_NAMES[first.cell.state]
      : square
        ? "No observation"
        : "No observations";
  const open =
    date && found.some(({ cell }) => cell.canOpen) ? (
      <Button
        label="Open this day"
        end
        onPress={() => {
          onOpenDay(date);
        }}
      />
    ) : null;

  if (square)
    return (
      <Stack gap={8}>
        <View style={styles.top}>
          <Text {...(written.length ? { variant: "label" } : { muted: true })} style={styles.grow}>
            {written.length ? title : nothing}
          </Text>
          {open}
        </View>
        <Words>{first.cell.observation}</Words>
      </Stack>
    );
  return (
    <Stack gap={8}>
      <View style={styles.top}>
        <Text variant="label" style={styles.grow}>
          {title}
        </Text>
        {open}
        <Button
          kind="quiet"
          label="Clear"
          end
          accessibilityLabel="Clear selection"
          onPress={onClear}
        />
      </View>
      {written.length ? (
        <View role="list" style={styles.list}>
          {written.map(({ version, cell }) => (
            <View
              key={`${version.id} ${cell.date}`}
              role="listitem"
              style={compact ? styles.under : styles.beside}
            >
              <View style={[styles.about, !compact && styles.aboutBeside]}>
                {isStatus(cell.state) ? <Mark status={cell.state} /> : null}
                <Text variant="label" style={styles.shrink}>
                  {date ? version.title : shortDate(cell.date, today)}
                </Text>
              </View>
              <View style={compact ? null : styles.grow}>
                <Words>{cell.observation}</Words>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text muted>{nothing}</Text>
      )}
    </Stack>
  );
}

/** A small square like the ones in the grid. */
function Mark({ status }: { status: Status }) {
  const theme = useTheme();
  return (
    <View
      role="img"
      aria-label={STATUS_NAMES[status]}
      style={[styles.mark, { backgroundColor: theme[status].background }]}
    >
      <Text variant="small" color={theme[status].ink}>
        {LETTER[status]}
      </Text>
    </View>
  );
}

/** Even gaps between paragraphs, however many blank lines were typed. */
const Words = ({ children }: { children: string | null }) =>
  children ? (
    <Stack gap={8}>
      {children.split(/\n\s*\n/).map((paragraph, i) => (
        <Text key={i}>{paragraph}</Text>
      ))}
    </Stack>
  ) : null;

const styles = StyleSheet.create({
  top: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 20 },
  grow: { flex: 1 },
  shrink: { flexShrink: 1 },
  list: { gap: 20 },
  beside: { flexDirection: "row", gap: 3 },
  under: { gap: 4 },
  about: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  // As wide as the names in the grid.
  aboutBeside: { flexBasis: "28%", flexGrow: 0, flexShrink: 0, paddingRight: 4 },
  mark: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
});
