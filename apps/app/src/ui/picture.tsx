import { Image, StyleSheet, View } from "react-native";
import { PICTURES, type PictureName } from "./pictures";

/** The photograph beside or above the words, or behind them. On phones' own apps it is still. */
export function Picture({
  name,
  full = false,
}: {
  name: PictureName;
  full?: boolean;
  shade?: 0 | 1;
}) {
  return (
    <View aria-hidden style={styles.fill}>
      <Image source={PICTURES[name].source} resizeMode="cover" style={styles.image} />
      {full ? <View style={styles.shade} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, overflow: "hidden" },
  shade: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "#0006",
  },
  image: { width: "100%", height: "100%" },
});
