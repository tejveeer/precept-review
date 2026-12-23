import { Slot } from "expo-router";
import { RequestsProvider } from "../../../ui/requests-state";

/** The list and each request's page share what is loaded, so the list is as it was on the way back. */
export default function MetaLayout() {
  return (
    <RequestsProvider>
      <Slot />
    </RequestsProvider>
  );
}
