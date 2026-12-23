import { useEffect, useState, type ComponentProps } from "react";
import { Image, Modal, Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { removeImage } from "../data/admin";
import { explain } from "../data/errors";
import { IMAGE_LIMIT, imageSource, loadImage, pickImages, shrinkImage } from "../data/images";
import { Field, Problem, Text, useTask } from "./controls";
import { Menu } from "./menu";
import { SQUARE_GIVE, usePress } from "./press";
import { useTheme } from "./theme";

/** A box to write in that takes images too: a plus at the left, and what was added over the words. */
export function WritingBox({
  images,
  onImages,
  ...field
}: {
  /** JPEG files in base64. */
  images: readonly string[];
  onImages: (images: string[]) => void;
} & ComponentProps<typeof Field>) {
  const theme = useTheme();
  const { busy, problem, setProblem, run } = useTask(explain);
  const press = usePress(SQUARE_GIVE);
  const off = busy || field.editable === false;
  const room = IMAGE_LIMIT - images.length;
  const [over, setOver] = useState(false);
  const attach = async () => {
    if (!room) {
      setOver(true);
      return;
    }
    setProblem(null);
    setOver(false);
    // Not part of the task: some browsers never say that someone closed the picker.
    const picked = await pickImages(room);
    if (!picked.length) return;
    run(async () => {
      onImages([...images, ...(await Promise.all(picked.slice(0, room).map(shrinkImage)))]);
      setOver(picked.length > room);
    });
  };
  return (
    <View style={styles.box}>
      <Field
        {...field}
        start={
          <Pressable
            role="button"
            aria-label="Attach images"
            aria-busy={busy}
            aria-disabled={off}
            disabled={off}
            onPress={() => {
              attach().catch((error: unknown) => {
                setProblem(explain(error));
              });
            }}
            {...press.handlers}
          >
            <Animated.View style={[styles.add, busy && styles.adding, press.style]}>
              <View style={[styles.stroke, { backgroundColor: theme.ink }]} />
              <View style={[styles.stroke, styles.upright, { backgroundColor: theme.ink }]} />
            </Animated.View>
          </Pressable>
        }
        above={
          images.length ? (
            <View style={styles.attached}>
              {images.map((image, n) => (
                <Pressable
                  key={n}
                  role="button"
                  aria-label={`Leave out image ${String(n + 1)}`}
                  disabled={off}
                  onPress={() => {
                    setProblem(null);
                    onImages(images.filter((_, i) => i !== n));
                  }}
                >
                  <Image
                    source={imageSource(image)}
                    aria-label={`Image ${String(n + 1)}`}
                    style={styles.small}
                  />
                  <View style={[styles.cross, { backgroundColor: theme.action }]}>
                    <Cross color={theme.onAction} />
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null
        }
      />
      {/* Goes away with the images, whether they were taken out or sent. */}
      <Problem
        message={over && !room ? `You can attach up to ${String(IMAGE_LIMIT)} images.` : problem}
      />
    </View>
  );
}

/** Images on a request or a comment, small until someone presses one. */
export function Images({
  ids,
  admin,
  onRemoved,
}: {
  ids: readonly string[];
  admin: boolean;
  onRemoved: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState<number>();
  const id = open === undefined ? undefined : ids[open];
  if (!ids.length) return null;
  return (
    <View style={[styles.row, styles.shown]}>
      {ids.map((image, n) => (
        <Pressable
          key={image}
          role="button"
          aria-label={`Open image ${String(n + 1)} of ${String(ids.length)}`}
          onPress={() => {
            setOpen(n);
          }}
        >
          <Stored id={image} />
        </Pressable>
      ))}
      {id ? (
        <Viewer
          id={id}
          admin={admin}
          onClose={() => {
            setOpen(undefined);
          }}
          onRemoved={onRemoved}
        />
      ) : null}
    </View>
  );
}

function Stored({ id, whole = false }: { id: string; whole?: boolean }) {
  const theme = useTheme();
  const [data, setData] = useState<string | null>();
  useEffect(() => {
    let current = true;
    loadImage(id)
      .then((next) => {
        if (current) setData(next);
      })
      .catch(() => {
        if (current) setData(null);
      });
    return () => {
      current = false;
    };
  }, [id]);
  const style = whole ? styles.whole : [styles.thumb, { backgroundColor: theme.soft }];
  if (!data)
    return (
      <View style={[style, styles.center]}>
        {data === null ? (
          <Text variant="small" muted>
            Not available
          </Text>
        ) : null}
      </View>
    );
  return (
    <Image
      source={imageSource(data)}
      aria-label="Attached image"
      resizeMode={whole ? "contain" : "cover"}
      style={style}
    />
  );
}

/** One image over everything else, as large as fits. */
function Viewer({
  id,
  admin,
  onClose,
  onRemoved,
}: {
  id: string;
  admin: boolean;
  onClose: () => void;
  onRemoved: () => Promise<unknown>;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { busy, problem, run } = useTask(explain);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={[
          styles.viewer,
          {
            backgroundColor: theme.background,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <View style={styles.bar}>
          {admin ? (
            <Menu
              label="Manage image"
              disabled={busy}
              items={[
                {
                  label: "Remove",
                  confirm: "Remove for everyone",
                  onPress: () => {
                    run(async () => {
                      await removeImage(id);
                      await onRemoved();
                      onClose();
                    });
                  },
                },
              ]}
            />
          ) : null}
          <Pressable role="button" aria-label="Close image" onPress={onClose} style={styles.close}>
            <Cross color={theme.ink} />
          </Pressable>
        </View>
        <Problem message={problem} />
        <Pressable aria-hidden tabIndex={-1} onPress={onClose} style={styles.stage}>
          <Stored id={id} whole />
        </Pressable>
      </View>
    </Modal>
  );
}

const Cross = ({ color }: { color: string }) => (
  <>
    <View style={[styles.stroke, styles.down, { backgroundColor: color }]} />
    <View style={[styles.stroke, styles.up, { backgroundColor: color }]} />
  </>
);

const styles = StyleSheet.create({
  box: { gap: 8 },
  add: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  adding: { opacity: 0.45 },
  upright: { transform: [{ rotate: "90deg" }] },
  attached: { flexDirection: "row", gap: 10, paddingTop: 12, paddingHorizontal: 12 },
  small: { width: 56, height: 56 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  shown: { paddingTop: 10 },
  thumb: { width: 88, height: 88 },
  center: { alignItems: "center", justifyContent: "center" },
  cross: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  stroke: { position: "absolute", width: 12, height: 2 },
  down: { transform: [{ rotate: "45deg" }] },
  up: { transform: [{ rotate: "-45deg" }] },
  viewer: { flex: 1 },
  bar: { flexDirection: "row", justifyContent: "flex-end", gap: 12, padding: 12, zIndex: 1 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  stage: { flex: 1, padding: 12 },
  whole: { flex: 1, width: "100%" },
});
