import { Platform } from "react-native";
import { loadTimeZones } from "./api";

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** Only browsers for now. Phones' own apps start from the time zone the phone is set to. */
export const CAN_LOCATE = Platform.OS === "web";

/**
 * The time zone where the person is, or null if they don't allow it or it can't be found. The place
 * is looked up in a map inside the app: it is never sent anywhere or kept.
 */
export async function locateTimeZone(): Promise<string | null> {
  try {
    const { coords } = await new Promise<GeolocationPosition>((found, failed) => {
      navigator.geolocation.getCurrentPosition(found, failed, {
        // A rough place is enough, and quicker.
        enableHighAccuracy: false,
        maximumAge: 3_600_000,
        timeout: 15_000,
      });
    });
    const { default: zoneAt } = await import("@photostructure/tz-lookup");
    const zone = zoneAt(coords.latitude, coords.longitude);
    // The map can be newer than the database, which accepts only the zones it knows.
    return (await loadTimeZones()).includes(zone) ? zone : null;
  } catch {
    return null;
  }
}
