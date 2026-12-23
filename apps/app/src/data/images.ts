import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { launchImageLibraryAsync, type ImagePickerAsset } from "expo-image-picker";
import { AppError } from "./errors";
import { supabase } from "./supabase";

/** The most images on one request or comment. */
export const IMAGE_LIMIT = 3;

/** As in the database, in bytes. */
const SIZE_LIMIT = 400 * 1024;

/** What to try until an image is small enough: its longest side in pixels, and the quality. */
const SIZES = [
  [1600, 0.8],
  [1400, 0.65],
  [1100, 0.55],
  [800, 0.45],
] as const;

/** A JPEG file in base64, as something an image can show. */
export const imageSource = (data: string) => ({ uri: `data:image/jpeg;base64,${data}` });

/** Lets someone choose images on their device. Empty when they change their mind. */
export async function pickImages(room: number): Promise<ImagePickerAsset[]> {
  const picked = await launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: true,
    selectionLimit: room,
  });
  return picked.assets ?? [];
}

/**
 * Draws an image again, smaller, as a JPEG file in base64. This leaves out what a photo's file says
 * about where and when it was taken.
 */
export async function shrinkImage({ uri, width, height }: ImagePickerAsset): Promise<string> {
  const longest = Math.max(width, height);
  // Browsers give no size to a file they can't show.
  if (!longest) throw new AppError("That image can’t be opened here. Try a JPEG or PNG.");
  for (const [side, compress] of SIZES) {
    const context = ImageManipulator.manipulate(uri);
    if (longest > side)
      context.resize(
        width > height
          ? { width: side, height: Math.max(1, Math.round((height * side) / width)) }
          : { width: Math.max(1, Math.round((width * side) / height)), height: side },
      );
    const drawn = await context.renderAsync();
    const { base64 } = await drawn.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
    drawn.release();
    context.release();
    if (base64 && (base64.length * 3) / 4 <= SIZE_LIMIT) return base64;
  }
  throw new AppError("That image is too large. Try a smaller one.");
}

/** Images never change, so each is loaded once. */
const loaded = new Map<string, Promise<string | null>>();

/** Null when it has been removed. */
export function loadImage(id: string): Promise<string | null> {
  const known = loaded.get(id);
  if (known) return known;
  const loading = (async () => {
    const answer = await supabase.rpc("meta_image", { image: id });
    if (answer.error) throw answer.error;
    return answer.data as string | null;
  })();
  loaded.set(id, loading);
  loading.catch(() => loaded.delete(id));
  return loading;
}
