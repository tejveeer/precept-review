/** Where "Start reviewing" leads: into the app, with no need to sign in. */
export const START = "/start";
/** Through the app, straight on to Google. */
export const SIGN_IN = "/sign-in";

/** The pages named at the bottom of every page. */
export const PAGES = [
  { name: "Privacy", href: "/privacy" },
  { name: "Terms", href: "/terms" },
  { name: "Contact", href: "/contact" },
] as const;

export const EMAIL = "tejveerrehsi@gmail.com";
export const DISCORD = "efe240";

/** The code, where anyone can read it and contribute. */
export const SOURCE = "https://github.com/tejveeer/precept-review";
