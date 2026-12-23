import { usePathname } from "expo-router";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "./controls";
import { COLUMN, useLayout } from "./layout";
import { Picture } from "./picture";
import { pictureFor } from "./pictures";
import { useTheme } from "./theme";
import { setScroll } from "./wind";

const OverContext = createContext<(card: ReactNode) => void>(() => undefined);

/** Shows a small card over the whole app, detached from the page. There is room for one. */
export function useOver(card: ReactNode) {
  const show = use(OverContext);
  useEffect(() => {
    show(card);
  }, [show, card]);
  useEffect(
    () => () => {
      show(null);
    },
    [show],
  );
}

/**
 * These have no picture at their side: the first run fills the screen with its own, and the rest,
 * "/" included, are only passed through on the way there.
 */
const ALONE = /^\/($|(welcome|start|auth)(\/|$))/;

/** The words on the left and one picture on the right, with a hard edge between them. */
export function Frame({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { beside } = useLayout();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const [over, setOver] = useState<ReactNode>(null);
  return (
    <View style={[styles.frame, { backgroundColor: theme.background }]}>
      <View style={styles.fill}>
        <OverContext value={setOver}>{children}</OverContext>
      </View>
      {beside && !ALONE.test(path) ? (
        <View style={styles.panel}>
          <Picture name={pictureFor(path)} />
        </View>
      ) : null}
      {/* On the picture where it stands beside the words, so it never covers the tabs or Save. */}
      {over ? (
        <View
          style={[
            styles.over,
            beside
              ? { right: 28, bottom: insets.bottom + 28, width: 360 }
              : { left: 12, right: 12, top: insets.top + 12, alignItems: "center" },
          ]}
        >
          {over}
        </View>
      ) : null}
    </View>
  );
}

type ViewRef = ComponentRef<typeof View>;

/** At the top, this much stays free, where the tour's words cover the first line of what is shown. */
const ABOVE = 60;
export type RevealTo = "middle" | "start" | "end";
const RevealContext = createContext<(item: ViewRef, to?: RevealTo) => void>(() => undefined);

/** Scrolls the page until an item on it is in view, a third of the way down, at the top, or with its end showing. */
export const useReveal = () => use(RevealContext);

/** A scrolling page, with an optional bar that stays at the bottom. */
export function Screen({
  underHeader = false,
  footer,
  children,
}: {
  /** Whether this is one of the main views, which carry the app's name and the tabs. */
  underHeader?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { beside, gutter, top, height } = useLayout();
  const path = usePathname();
  const column = [styles.column, { paddingHorizontal: gutter, maxWidth: COLUMN + gutter * 2 }];
  const page = useRef<ViewRef>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const still = useReducedMotion();
  useEffect(() => {
    setScroll(0);
  }, [path]);
  const reveal = useCallback(
    (item: ViewRef, to: RevealTo = "middle") => {
      page.current?.measureInWindow((_x, pageTop, _width, pageHeight) => {
        item.measureInWindow((_itemX, itemTop, _itemWidth, itemHeight) => {
          const top = offset.current + itemTop - pageTop;
          const y =
            to === "start"
              ? top - ABOVE
              : Math.max(top - pageHeight / 3, to === "end" ? top + itemHeight - pageHeight : 0);
          scroller.current?.scrollTo({ y: Math.max(0, y), animated: !still });
        });
      });
    },
    [still],
  );
  return (
    <View ref={page} style={[styles.fill, { backgroundColor: theme.background }]}>
      <ScrollView
        ref={scroller}
        style={styles.fill}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.y;
          setScroll(event.nativeEvent.contentOffset.y);
        }}
        contentContainerStyle={{
          paddingTop: beside ? top : 0,
          paddingBottom: (footer || underHeader ? 0 : insets.bottom) + 40,
        }}
      >
        {beside ? null : (
          <View style={{ height: Math.round(height * (underHeader ? 0.2 : 0.36)) + insets.top }}>
            <Picture name={pictureFor(path)} />
          </View>
        )}
        {underHeader ? (
          <View role="banner" style={[column, !beside && styles.below]}>
            <Text variant="name">Precepts</Text>
          </View>
        ) : null}
        <View role="main" style={[column, !beside && !underHeader && styles.below]}>
          <RevealContext value={reveal}>{children}</RevealContext>
        </View>
      </ScrollView>
      {footer ? (
        <View
          role="region"
          aria-label="Save"
          style={{ paddingBottom: underHeader ? 0 : insets.bottom }}
        >
          <View style={[column, styles.footer]}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
}

/** What is on the page, under the app's name, with its actions at the end of the line. */
export const PageTitle = ({ children, actions }: { children: string; actions?: ReactNode }) => (
  <View style={styles.title}>
    <Text variant="heading" muted style={styles.fill}>
      {children}
    </Text>
    {actions}
  </View>
);

export function Loading() {
  const theme = useTheme();
  return (
    <View style={[styles.fill, styles.center, { backgroundColor: theme.background }]}>
      <ActivityIndicator color={theme.muted} aria-label="Loading" />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, flexDirection: "row" },
  fill: { flex: 1 },
  over: { position: "absolute", pointerEvents: "box-none" },
  panel: { width: "44%" },
  center: { alignItems: "center", justifyContent: "center", minHeight: 120 },
  column: { width: "100%" },
  title: { minHeight: 44, flexDirection: "row", alignItems: "center" },
  below: { paddingTop: 24 },
  footer: { paddingTop: 12, paddingBottom: 8, gap: 12 },
});
