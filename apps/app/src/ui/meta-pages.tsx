import { usePathname, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useNews } from "../data/meta";
import { Choice, choiceRow } from "./choice";
import { SQUARE_GIVE } from "./press";
import { useTheme } from "./theme";

const PAGES = [
  { href: "/meta", label: "Requests" },
  { href: "/admin", label: "Observability" },
] as const;

/** Meta has two pages for admins. Everyone else sees only the requests, and no switch. */
export function MetaPages() {
  const theme = useTheme();
  const router = useRouter();
  const path = usePathname();
  const { admin } = useNews();
  if (!admin) return null;
  return (
    <View role="group" aria-label="Pages" style={[choiceRow, styles.pages]}>
      {PAGES.map(({ href, label }) => (
        <Choice
          key={href}
          label={label}
          colour={{ background: theme.action, ink: theme.onAction }}
          on={path === href}
          give={SQUARE_GIVE}
          onPress={() => {
            if (path !== href) router.replace(href);
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ pages: { marginTop: 4, marginBottom: 12 } });
