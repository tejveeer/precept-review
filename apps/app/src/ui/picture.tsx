import { Image, StyleSheet, View } from "react-native";
import { PICTURES, type PictureName } from "./pictures";

/** The photograph beside or above the words. On phones' own apps it is still. */
export function Picture({ name }: { name: PictureName }) {
  return (
    <View aria-hidden style={styles.fill}>
      <Image source={PICTURES[name].source} resizeMode="cover" style={styles.image} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, overflow: "hidden" },
  image: { width: "100%", height: "100%" },
});
