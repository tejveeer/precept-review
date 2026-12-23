import { useEffect, useState } from "react";
import { Image, Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { removeImage } from "../data/admin";
import { explain } from "../data/errors";
import { IMAGE_LIMIT, imageSource, loadImage, pickImages, shrinkImage } from "../data/images";
import { Button, Problem, Text, useTask } from "./controls";
import { Menu } from "./menu";
import { SQUARE_GIVE } from "./press";
import { useTheme } from "./theme";

/** The images someone is about to send, and a button that says they can add some. */
export function AttachImages({
  images,
  onChange,
  disabled,
}: {
  /** JPEG files in base64. */
  images: readonly string[];
  onChange: (images: string[]) => void;
  disabled: boolean;
}) {
  const theme = useTheme();
  const { busy, problem, setProblem, run } = useTask(explain);
  const room = IMAGE_LIMIT - images.length;
  const attach = async () => {
    // Not part of the task: some browsers never say that someone closed the picker.
    const picked = await pickImages(room);
    if (!picked.length) return;
    run(async () => {
      onChange([...images, ...(await Promise.all(picked.slice(0, room).map(shrinkImage)))]);
      if (picked.length > room) setProblem(`Only ${String(IMAGE_LIMIT)} images fit.`);
    });
  };
  return (
    <View style={styles.attach}>
      {images.length ? (
        <View style={styles.row}>
          {images.map((image, n) => (
            <View key={n}>
              <Image
                source={imageSource(image)}
                aria-label={`Image ${String(n + 1)}`}
                style={[styles.thumb, { backgroundColor: theme.soft }]}
              />
              <Pressable
                role="button"
                aria-label={`Leave out image ${String(n + 1)}`}
                disabled={disabled}
                onPress={() => {
                  onChange(images.filter((_, i) => i !== n));
                }}
                style={styles.leave}
              >
                <View style={[styles.cross, { backgroundColor: theme.action }]}>
                  <Cross color={theme.onAction} />
                </View>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {room > 0 ? (
        <View style={styles.offer}>
          <Button
            give={SQUARE_GIVE}
            label={busy ? "Attaching…" : "Attach images"}
            disabled={disabled || busy}
            onPress={() => {
              setProblem(null);
              attach().catch((error: unknown) => {
                setProblem(explain(error));
              });
            }}
          />
          <Text variant="small" muted>
            Up to {IMAGE_LIMIT}
          </Text>
        </View>
      ) : null}
      <Problem message={problem} />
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
  attach: { gap: 8 },
  offer: { flexDirection: "row", alignItems: "center", gap: 14 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  shown: { paddingTop: 10 },
  thumb: { width: 88, height: 88 },
  center: { alignItems: "center", justifyContent: "center" },
  // A larger area to press than the cross that shows.
  leave: { position: "absolute", top: 0, right: 0, width: 44, height: 44, alignItems: "flex-end" },
  cross: { width: 26, height: 26, alignItems: "center", justifyContent: "center" },
  stroke: { position: "absolute", width: 14, height: 2 },
  down: { transform: [{ rotate: "45deg" }] },
  up: { transform: [{ rotate: "-45deg" }] },
  viewer: { flex: 1 },
  bar: { flexDirection: "row", justifyContent: "flex-end", gap: 12, padding: 12, zIndex: 1 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  stage: { flex: 1, padding: 12 },
  whole: { flex: 1, width: "100%" },
});
