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
  "cardio",
  "zones",
  "coach-week",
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
  {
    id: "targets",
    group: "Basics",
    kind: "data",
    title: "Set your goal and targets",
    link: { href: "/settings" },
    summary: "Your goal and body details set the calories and protein you aim for each day.",
    how: ["Open Settings.", "Check “About you” and “Goal”.", "“Daily targets” shows the result; change any value you like."],
    buttonLabel: "Open Settings",
  },
  {
    id: "meal",
    group: "Basics",
    kind: "data",
    title: "Log your first meal",
    link: { href: "/nutrition?add=manual" },
    summary: "Type what you ate and its calories. About a minute.",
    how: ["Name the meal, like “Chicken and rice”.", "Add calories and protein if you know them.", "Tap “Save meal”."],
    buttonLabel: "Log a meal",
  },
  {
    id: "water",
    group: "Basics",
    kind: "data",
    title: "Add water",
    link: { href: "/dashboard", sheet: "water" },
    summary: "Keep a running total of what you drink today.",
    how: ["Tap “+250 ml” on Today for a glass.", "Or tap Water to add another amount."],
    buttonLabel: "Add water",
  },
  {
    id: "steps",
    group: "Basics",
    kind: "data",
    title: "Log your steps",
    link: { href: "/dashboard", sheet: "steps" },
    summary: "Add today’s steps from your watch or phone.",
    how: ["Tap Steps on Today.", "Enter the total so far and tap “Save”.", "In the Android app, steps are counted for you."],
    buttonLabel: "Log steps",
  },
  {
    id: "weight",
    group: "Basics",
    kind: "data",
    title: "Log your weight",
    link: { href: "/body-comp", sheet: "log-weight" },
    summary: "One number is enough to start a trend you can follow.",
    how: ["Open Body.", "Tap “Log weight”, enter it and tap “Save”."],
    buttonLabel: "Log weight",
  },
  // Eat
  {
    id: "scan",
    group: "Eat",
    kind: "data",
    title: "Scan a meal with the camera",
    link: { href: "/nutrition?add=scan" },
    summary: "Take a photo of your plate and check the estimate before you save it.",
    how: ["Tap “Scan meal” on Eat.", "Add one or more photos, then tap “Estimate with AI”.", "Check the numbers and accept them."],
    buttonLabel: "Scan a meal",
    ai: true,
  },
  {
    id: "eat-week",
    group: "Eat",
    kind: "visit",
    title: "See your week",
    link: { href: "/nutrition/week" },
    summary: "Your daily averages and what you ate against what you burned, day by day.",
    how: ["Open Eat and tap “Week”.", "Tap a day to open it."],
    buttonLabel: "Open the week",
  },
  // Train
  {
    id: "routine",
    group: "Train",
    kind: "data",
    title: "Create your first routine",
    link: { href: "/workouts", sheet: "new-routine" },
    summary: "A routine is a workout you repeat, like “Push day”.",
    how: ["Tap “New routine” on Train.", "Name it and tap “Create and add exercises”, or pick a template.", "Add exercises and their sets."],
    buttonLabel: "New routine",
  },
  {
    id: "week-plan",
    group: "Train",
    kind: "data",
    title: "Plan your training week",
    link: { href: "/workouts" },
    summary: "Give each day a routine or a rest day, so Today knows what is next.",
    how: ["Open Train.", "In “Week plan”, tap a day.", "Choose a routine or “Rest day”."],
    buttonLabel: "Open Train",
  },
  {
    id: "workout",
    group: "Train",
    kind: "data",
    title: "Finish a workout",
    link: { href: "/workouts" },
    summary: "Log each set as you go; the app keeps your times and records.",
    how: ["Start a routine or an empty workout.", "Tap the tick or “Log set” after each set.", "Tap “Finish”, then “Complete workout”."],
    buttonLabel: "Open Train",
  },
  {
    id: "cardio",
    group: "Train",
    kind: "data",
    title: "Log a ride or other cardio",
    link: { href: "/workouts", sheet: "add-cardio" },
    summary: "A ride, run or walk counts like any workout: in your history, your week and the day’s calories.",
    how: ["Tap “Add cardio” on Train.", "Pick the activity.", "Enter the time, and the distance and effort if you know them, then tap “Save”."],
    buttonLabel: "Add cardio",
  },
  {
    id: "zones",
    group: "Train",
    kind: "data",
    title: "Set your heart-rate zones",
    link: { href: "/settings", sheet: "heart-rate" },
    summary: "Your maximum heart rate sets five training zones, used for cardio targets and effort.",
    how: ["Open “Heart rate and power” in Settings.", "Enter your maximum heart rate, or tap “Estimate from my age”.", "Tap “Save”."],
    buttonLabel: "Open heart rate",
  },
  {
    id: "coach-week",
    group: "Train",
    kind: "signal",
    title: "Let the Coach build your week",
    link: { href: "/workouts", sheet: "coach-week" },
    summary: "Say what matters most and which days are free. The Coach plans the week; nothing is saved until you apply it.",
    how: ["Tap “Build my week” on Train.", "Answer the questions, then tap “Build my week”.", "Swap or remove sessions, then tap “Apply week”."],
    buttonLabel: "Build my week",
  },
  {
    id: "history",
    group: "Train",
    kind: "visit",
    title: "See your records and history",
    link: { href: "/workouts/history" },
    summary: "Every finished workout, this week’s totals and your latest records.",
    how: ["Open Train and tap “History”.", "Tap a workout to see its sets."],
    buttonLabel: "Open History",
  },
  {
    id: "exercises",
    group: "Train",
    kind: "visit",
    title: "Look up an exercise",
    link: { href: "/workouts/exercises" },
    summary: "See how an exercise is done, your records and your progress on it.",
    how: ["Open Train and tap “Exercises”.", "Search, or filter by muscle or equipment.", "Tap an exercise to open it."],
    buttonLabel: "Open Exercises",
  },
  // Plan
  {
    id: "habit",
    group: "Plan",
    kind: "data",
    title: "Add a habit",
    link: { href: "/habits", sheet: "new-habit" },
    summary: "A small thing you want to do every day, ticked off on Today.",
    how: ["Tap “New habit” on Plan › Habits.", "Give it a name, an emoji and a colour.", "Tap “Create habit”."],
    buttonLabel: "New habit",
  },
  {
    id: "event",
    group: "Plan",
    kind: "data",
    title: "Plan your day",
    link: { href: "/planner" },
    summary: "Put training, meals and other plans on a timeline for the day.",
    how: ["Open Plan.", "Tap “Add event”, or “Plan my day” for suggestions you accept one by one."],
    buttonLabel: "Open Plan",
  },
  // Body
  {
    id: "checkin",
    group: "Body",
    kind: "data",
    title: "Do a full check-in",
    link: { href: "/body-comp", sheet: "check-in" },
    summary: "Weight, body fat, measurements and a private photo, all in one entry.",
    how: ["Tap “Check in” on Body.", "Fill in what you have; every field is optional.", "Tap “Save”."],
    buttonLabel: "Open Check in",
  },
  {
    id: "bodyfat",
    group: "Body",
    kind: "data",
    title: "Estimate your body fat",
    link: { href: "/body-comp", sheet: "check-in" },
    summary: "A photo gives a rough body-fat figure you can follow over time, next to your weight.",
    how: ["Open Check in on the Body tab.", "Add a clear photo. It stays private.", "Tap “Get an AI body-fat estimate”, then “Keep with check-in”."],
    buttonLabel: "Open Check in",
    ai: true,
  },
  // Coach
  {
    id: "coach",
    group: "Coach",
    kind: "signal",
    title: "Ask the Coach",
    link: { href: "/coach" },
    summary: "Ask about training or food, or just say what you ate.",
    how: ["Tap the chat icon at the top of any screen.", "Pick a suggestion or type a question.", "Anything the Coach prepares waits for you to confirm."],
    buttonLabel: "Open the Coach",
    ai: true,
  },
  // Make it yours
  {
    id: "settings",
    group: "Make it yours",
    kind: "visit",
    title: "Set it up your way",
    link: { href: "/settings" },
    summary: "Units, theme, time zone, the day your week starts and the rest timer.",
    how: ["Open Settings from your profile picture.", "Tap any row to change it."],
    buttonLabel: "Open Settings",
  },
  {
    id: "android",
    group: "Make it yours",
    kind: "visit",
    title: "Get the Android app",
    androidTitle: "Add a home-screen widget",
    link: { href: ANDROID_RELEASES_URL, external: true, androidHref: "/widgets" },
    summary: "The same app on your phone, with a step counter and home-screen widgets.",
    how: ["Download the app from the releases page.", "Install it and sign in with this account."],
    buttonLabel: "Get the Android app",
  },
  {
    id: "ai-key",
    group: "Make it yours",
    kind: "data",
    title: "Add your own AI key",
    link: { href: "/settings", sheet: "ai-features" },
    summary: "With your own free Gemini key, AI features no longer count against the shared daily limit.",
    how: ["Open “AI features” in Settings.", "Tap “Get a free key” and copy it.", "Paste it and tap “Save”."],
    buttonLabel: "Open AI features",
  },
];

/** Copy for the Android step inside the app, where it is about widgets. */
export const GUIDE_ANDROID_IN_APP = {
  summary: "Put today’s numbers on your phone’s home screen.",
  how: ["Open Widgets from your profile picture.", "Follow the steps there to add a widget."],
  buttonLabel: "Open Widgets",
} as const;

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
  | "cardio"
  | "zones"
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
