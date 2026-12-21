import { Stack, Text } from "../../ui/controls";
import { Screen } from "../../ui/screen";

export default function Week() {
  return (
    <Screen underHeader>
      <Stack gap={8}>
        <Text variant="heading">Week</Text>
        <Text muted>This part isn’t built yet.</Text>
      </Stack>
    </Screen>
  );
}
