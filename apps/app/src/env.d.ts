declare namespace NodeJS {
  interface ProcessEnv {
    EXPO_PUBLIC_SUPABASE_URL?: string;
    /** Which app Google is asked to sign in to. Unset, sign-in goes through Supabase. */
    EXPO_PUBLIC_GOOGLE_CLIENT_ID?: string;
    /** The commit being deployed. Unset in development. */
    EXPO_PUBLIC_BUILD?: string;
    /** Set only by `pnpm local`, never in a deployed build. */
    EXPO_PUBLIC_LOCAL?: string;
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  }
}
