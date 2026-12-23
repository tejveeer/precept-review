import type { Status } from "@precept-review/core";

/**
 * What the tour shows, in order: at least one thing on each tab, and only what someone needs to get
 * going. Change it together with what it shows. `target` names a <TourTarget> on that tab.
 */
export interface TourStep {
  tab: "/record" | "/review" | "/precepts" | "/settings" | "/meta";
  target: string;
  title: string;
  about: string;
  /** What each status means, said once. */
  meanings?: Readonly<Record<Status, string>>;
  /** Shows made-up reviews of the person's own precepts, since a new Review is empty. */
  example?: "week" | "square" | "day" | "precept" | "month";
}

export const TOUR = [
  {
    tab: "/record",
    target: "review",
    title: "Record each precept, each day.",
    about: "Add a few words if you like, then save.",
    meanings: {
      stable: "Kept without difficulty.",
      fragile: "Kept, but it was close.",
      breached: "The line was crossed.",
    },
  },
  {
    tab: "/review",
    target: "week",
    title: "Review your week side by side.",
    about: "This one is only an example. Yours fills in as you record.",
    example: "week",
  },
  {
    tab: "/review",
    target: "week",
    title: "Select a square to read what you wrote.",
    about: "A dot marks a day with an observation.",
    example: "square",
  },
  {
    tab: "/review",
    target: "week",
    title: "Select a day to read all of it.",
    about: "Everything you wrote, precept by precept.",
    example: "day",
  },
  {
    tab: "/review",
    target: "week",
    title: "Select a precept to read its whole week.",
    about: "Select it again to deselect it.",
    example: "precept",
  },
  {
    tab: "/review",
    target: "month",
    title: "Or see your whole month.",
    about: "An example again: one status for each day. Pick a status to see where it falls.",
    example: "month",
  },
  {
    tab: "/precepts",
    target: "precepts",
    title: "Your precepts are yours to change.",
    about: "Drag them into order, or edit, add and remove them at any time.",
  },
  {
    tab: "/settings",
    target: "export",
    title: "Take everything with you.",
    about: "Export a copy of all your precepts and reviews whenever you like.",
  },
  {
    tab: "/meta",
    target: "requests",
    title: "Help shape the app.",
    about: "Ask for a change, or upvote what others ask for.",
  },
] as const satisfies readonly TourStep[];

export type TourTargetName = (typeof TOUR)[number]["target"];
