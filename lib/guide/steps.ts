import { ANDROID_RELEASES_URL } from "@/services/webview-bridge";

/**
 * The getting-started guide: every step, in the order shown and the order
 * "next" follows. Plain data with no server imports, so client code can use
 * it too. The detectors that read the user's data live in lib/guide/progress.ts.
 *
 * Kinds:
 *  - "data":   done when the stored data exists (checked by the server).
 *  - "visit":  done when the screen is opened (the page reports it).
 *  - "signal": marked by the server when the thing happens.
 */

export const GUIDE_STEP_IDS = [
  "targets",
  "meal",
  "water",
  "steps",
  "weight",
  "scan",
  "eat-week",
  "routine",
  "week-plan",
  "workout",
  "history",
  "exercises",
  "habit",
  "event",
  "checkin",
  "bodyfat",
  "coach",
  "settings",
  "android",
  "ai-key",
] as const;

export type GuideStepId = (typeof GUIDE_STEP_IDS)[number];

export const GUIDE_GROUPS = ["Basics", "Eat", "Train", "Plan", "Body", "Coach", "Make it yours"] as const;
export type GuideGroup = (typeof GUIDE_GROUPS)[number];

export type GuideStepKind = "data" | "visit" | "signal";

/** How a step became done, as stored on the user. */
export const GUIDE_VIA = ["data", "visit", "signal", "skipped", "credited"] as const;
export type GuideVia = (typeof GUIDE_VIA)[number];

/**
 * Where the step's button goes. `href` is an app path or an external URL.
 * `sheet` names a sheet the page opens on load (the links that open sheets are
 * built with the UI). `androidHref` replaces `href` inside the Android app.
 */
export interface GuideStepLink {
  href: string;
  sheet?: string;
  androidHref?: string;
  external?: boolean;
}

export interface GuideStepDefinition {
  id: GuideStepId;
  group: GuideGroup;
  kind: GuideStepKind;
  title: string;
  /** Shown instead of `title` inside the Android app, when set. */
  androidTitle?: string;
  link: GuideStepLink;
  /** Step-sheet copy, written with the UI. */
  summary?: string;
  how?: string[];
  buttonLabel?: string;
  /** Depends on the shared AI quota: never blocks anything, can always be skipped. */
  ai?: boolean;
}

export const GUIDE_STEPS: readonly GuideStepDefinition[] = [
  // Basics
  { id: "targets", group: "Basics", kind: "data", title: "Set your goal and targets", link: { href: "/settings" } },
  { id: "meal", group: "Basics", kind: "data", title: "Log your first meal", link: { href: "/nutrition?add=manual" } },
  { id: "water", group: "Basics", kind: "data", title: "Add water", link: { href: "/dashboard", sheet: "water" } },
  { id: "steps", group: "Basics", kind: "data", title: "Log your steps", link: { href: "/dashboard", sheet: "steps" } },
  { id: "weight", group: "Basics", kind: "data", title: "Log your weight", link: { href: "/body-comp", sheet: "log-weight" } },
  // Eat
  {
    id: "scan",
    group: "Eat",
    kind: "data",
    title: "Scan a meal with the camera",
    link: { href: "/nutrition?add=scan" },
    ai: true,
  },
  { id: "eat-week", group: "Eat", kind: "visit", title: "See your week", link: { href: "/nutrition/week" } },
  // Train
  { id: "routine", group: "Train", kind: "data", title: "Create your first routine", link: { href: "/workouts", sheet: "new-routine" } },
  { id: "week-plan", group: "Train", kind: "data", title: "Plan your training week", link: { href: "/workouts" } },
  { id: "workout", group: "Train", kind: "data", title: "Finish a workout", link: { href: "/workouts" } },
  { id: "history", group: "Train", kind: "visit", title: "See your records and history", link: { href: "/workouts/history" } },
  { id: "exercises", group: "Train", kind: "visit", title: "Look up an exercise", link: { href: "/workouts/exercises" } },
  // Plan
  { id: "habit", group: "Plan", kind: "data", title: "Add a habit", link: { href: "/habits", sheet: "new-habit" } },
  { id: "event", group: "Plan", kind: "data", title: "Plan your day", link: { href: "/planner" } },
  // Body
  { id: "checkin", group: "Body", kind: "data", title: "Do a full check-in", link: { href: "/body-comp", sheet: "check-in" } },
  {
    id: "bodyfat",
    group: "Body",
    kind: "data",
    title: "Estimate your body fat",
    link: { href: "/body-comp", sheet: "check-in" },
    ai: true,
  },
  // Coach
  { id: "coach", group: "Coach", kind: "signal", title: "Ask the Coach", link: { href: "/coach" }, ai: true },
  // Make it yours
  { id: "settings", group: "Make it yours", kind: "visit", title: "Set it up your way", link: { href: "/settings" } },
  {
    id: "android",
    group: "Make it yours",
    kind: "visit",
    title: "Get the Android app",
    androidTitle: "Add a home-screen widget",
    link: { href: ANDROID_RELEASES_URL, external: true, androidHref: "/widgets" },
  },
  {
    id: "ai-key",
    group: "Make it yours",
    kind: "data",
    title: "Add your own AI key",
    link: { href: "/settings", sheet: "ai-features" },
  },
];

const STEP_BY_ID = new Map<string, GuideStepDefinition>(GUIDE_STEPS.map((step) => [step.id, step]));

export function isGuideStepId(value: unknown): value is GuideStepId {
  return typeof value === "string" && STEP_BY_ID.has(value);
}

export function getGuideStep(id: GuideStepId): GuideStepDefinition {
  return STEP_BY_ID.get(id) as GuideStepDefinition;
}

export const GUIDE_VISIT_STEP_IDS: readonly GuideStepId[] = GUIDE_STEPS.filter((step) => step.kind === "visit").map(
  (step) => step.id
);

/** The steps the server detects from stored data (kind "data"). Tests check this matches GUIDE_STEPS. */
export type GuideDataStepId =
  | "targets"
  | "meal"
  | "water"
  | "steps"
  | "weight"
  | "scan"
  | "routine"
  | "week-plan"
  | "workout"
  | "habit"
  | "event"
  | "checkin"
  | "bodyfat"
  | "ai-key";

export const GUIDE_DATA_STEP_IDS = GUIDE_STEPS.filter((step) => step.kind === "data").map(
  (step) => step.id
) as readonly GuideDataStepId[];

/** Accounts at least this old get every visit step credited on their first evaluation. */
export const GUIDE_EXISTING_ACCOUNT_DAYS = 14;

// ---- State returned by GET/PATCH /api/guide ---------------------------------

export type GuideStepStatus = "open" | "done" | "skipped";

export interface GuideStepState {
  id: GuideStepId;
  group: GuideGroup;
  kind: GuideStepKind;
  status: GuideStepStatus;
  /** How it was completed (null while open). */
  via: GuideVia | null;
  /** ISO time it was completed or skipped (null while open). */
  at: string | null;
}

export interface GuideState {
  /** Every step in list order. */
  steps: GuideStepState[];
  /** Steps done or skipped. */
  done: number;
  total: number;
  /** First step that is neither done nor skipped; null when all are. */
  next: GuideStepId | null;
  hidden: boolean;
  complete: boolean;
}
