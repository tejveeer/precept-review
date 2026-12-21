import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key)
  throw new Error("Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");

export const supabase = createClient(url, key, {
  auth: {
    flowType: "pkce",
    // The callback screen reads the address itself, so it can explain a cancelled sign-in.
    detectSessionInUrl: false,
    ...(Platform.OS === "web" ? {} : { storage: AsyncStorage }),
  },
});

// Phones pause timers in the background, so sessions are refreshed only while the app is open.
if (Platform.OS !== "web")
  AppState.addEventListener("change", (state) => {
    if (state === "active") void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
