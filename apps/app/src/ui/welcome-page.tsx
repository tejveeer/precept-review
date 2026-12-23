import { useRouter, type Href } from "expo-router";
import { createContext, use, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconButton, Stack, Text } from "./controls";
import { COLUMN, useLayout } from "./layout";

/** Fades this step out, then opens another. */
export const StepContext = createContext<(to: Href) => void>(() => undefined);
export const useStep = () => use(StepContext);

/** One step of the first run, its words straight on the photograph. */
export function WelcomePage({
  title,
  about,
  back,
  children,
}: {
  title: string;
  about?: string;
  /** The step before this one. */
  back: Href;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { beside, gutter, top } = useLayout();
  const router = useRouter();
  const step = useStep();
  return (
    <ScrollView
      style={styles.fill}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingTop: beside ? Math.max(24, top - 56) : insets.top + 16,
        paddingBottom: insets.bottom + 48,
        paddingHorizontal: gutter,
        maxWidth: COLUMN + gutter * 2,
      }}
    >
      <View role="main">
        <Stack gap={24}>
          <Stack gap={8}>
            <View style={styles.back}>
              <IconButton
                points="left"
                label="Back"
                onPress={() => {
                  // As the browser's own Back does, unless this step was opened directly.
                  if (router.canGoBack()) router.back();
                  else step(back);
                }}
              />
            </View>
            <Text variant="name">{title}</Text>
            {about ? <Text>{about}</Text> : null}
          </Stack>
          {children}
        </Stack>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The chevron lines up with the words below it.
  back: { marginLeft: -18 },
});
