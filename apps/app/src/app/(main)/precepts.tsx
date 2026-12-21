import { currentVersions, todayIn } from "@precept-review/core";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../../data/account";
import { Text } from "../../ui/controls";
import { useTheme } from "../../ui/theme";

/** Read-only for now. Adding, editing and reordering come in step 4. */
export default function Precepts() {
  const theme = useTheme();
  const { versions, timeZone } = useAccount();
  return (
    <View>
      <Text variant="heading" style={styles.heading}>
        Precepts in effect
      </Text>
      {currentVersions(versions, todayIn(timeZone ?? "UTC")).map((v) => (
        <View key={v.id} style={[styles.item, { borderColor: theme.line }]}>
          <Text variant="label">{v.title}</Text>
          <Text variant="small" muted>
            {v.boundary ?? "No boundary set"}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { paddingBottom: 16 },
  item: { borderTopWidth: 1, paddingVertical: 14 },
});
