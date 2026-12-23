import { StyleSheet, View } from "react-native";
import { Text } from "./controls";
import { Sortable, type SortableItem } from "./sortable";

const ROW = 64;

/** Titles alone, to put in order. */
export const ReorderList = ({
  items,
  onChange,
  disabled = false,
}: {
  items: readonly SortableItem[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) => (
  <Sortable
    items={items}
    drawn={[...items].sort((a, b) => (a.id < b.id ? -1 : 1))}
    minHeight={ROW}
    disabled={disabled}
    onChange={onChange}
  >
    {({ title }) => (
      <View style={styles.title}>
        <Text variant="item" numberOfLines={2}>
          {title}
        </Text>
      </View>
    )}
  </Sortable>
);

const styles = StyleSheet.create({ title: { minHeight: ROW, justifyContent: "center" } });
