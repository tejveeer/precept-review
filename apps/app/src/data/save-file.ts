import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";

/** Offers a text file to the phone's share sheet, to keep or send wherever the person likes. */
export async function saveFile(name: string, text: string): Promise<void> {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(text);
  await shareAsync(file.uri, { mimeType: "text/csv", UTI: "public.comma-separated-values-text" });
}
