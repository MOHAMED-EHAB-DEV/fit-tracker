# Getting-started guide — build spec

Asked for by the owner on 2026-11-30: "add a guide, something like missions, add your first meal, learn how to estimate your fat and etc... but in a simple and professional way for users". Decisions the owner made the same day:

- "step list should guide the user across all the features of the app".
- "existing user should show the guide with their progress or hide it for existing users that already finished all the steps".

The look is drawn in section 4 of `mockup-simple.html` (boards "Guide: all steps" and "Guide: one step explained", and the "Getting started" card on the first-run Today board). `README.md` in this folder is the design system; `SIMPLIFY.md` is the UI simplification this sits on top of.

## What it is

- A **"Getting started" card** on Today showing overall progress and the next step with one button.
- A **sheet** listing every step in groups that mirror the app. One group is open at a time; the first group with an open step is the one that starts open.
- A **step sheet**: what the feature is, two or three plain lines on how, one button that opens the real screen, and "Skip this step".
- A **"Guide" entry** in the profile menu and a row in Settings to hide or show it.

No points, levels, badges, confetti or pop-up tour. Words: "Getting started", "step", "Skip this step", "Hide the guide". Sentence case, no exclamation marks.

## Steps

One data file holds the list (`lib/guide/steps.ts`): id, group, kind, title, summary, how-lines, button label, link. Order below is the order shown and the order "next" follows.

Kinds: **data** = done when the stored data exists; **visit** = done when the screen is opened; **signal** = marked by the server when the thing happens.

| # | id | Group | Step | Kind | Done when | Opens |
|---|---|---|---|---|---|---|
| 1 | `targets` | Basics | Set your goal and targets | data | `User.isProfileComplete` (true after onboarding) | `/settings` |
| 2 | `meal` | Basics | Log your first meal | data | a `Meal` exists | `/nutrition?add=manual` (exists) |
| 3 | `water` | Basics | Add water | data | a `DailyLog` with `waterMl > 0` | Today, Water sheet (link to add) |
| 4 | `steps` | Basics | Log your steps | data | a `DailyLog` with `steps > 0` | Today, Steps sheet on web (link to add) |
| 5 | `weight` | Basics | Log your weight | data | a `BodyComp` with `weight` | Body, Log weight sheet (link to add) |
| 6 | `scan` | Eat | Scan a meal with the camera | data | a `Meal` with `aiMacros` | `/nutrition?add=scan` (exists) |
| 7 | `eat-week` | Eat | See your week | visit | `/nutrition/week` opened | `/nutrition/week` |
| 8 | `routine` | Train | Create your first routine | data | a `Routine` exists | Train, New routine sheet (link to add) |
| 9 | `week-plan` | Train | Plan your training week | data | `User.weeklyRoutine` has a day with a routine or a rest day | `/workouts` |
| 10 | `workout` | Train | Finish a workout | data | a `WorkoutSession` with status `completed` | `/workouts` |
| 11 | `cardio` | Train | Log a ride or other cardio | data | a completed `WorkoutSession` with a cardio exercise | Train, Add cardio sheet |
| 12 | `zones` | Train | Set your heart-rate zones | data | `User.fitnessProfile.maxHr` is set | Settings, Heart rate and power sheet |
| 13 | `coach-week` | Train | Let the Coach build your week | signal | "Apply week" saved a week the Coach (or the rules, without AI) proposed | Train, Build my week sheet |
| 14 | `history` | Train | See your records and history | visit | `/workouts/history` opened | `/workouts/history` |
| 15 | `exercises` | Train | Look up an exercise | visit | `/workouts/exercises` opened | `/workouts/exercises` |
| 16 | `habit` | Plan | Add a habit | data | a `Habit` exists | Habits, New habit sheet (link to add) |
| 17 | `event` | Plan | Plan your day | data | a `PlannedEvent` exists | `/planner` |
| 18 | `checkin` | Body | Do a full check-in | data | a `BodyComp` with body fat, a measurement or a photo | Body, Check in sheet (link to add) |
| 19 | `bodyfat` | Body | Estimate your body fat | data | a `BodyComp` with `aiAnalysis` | Body, Check in sheet |
| 20 | `coach` | Coach | Ask the Coach | signal | the chat route marks it after the first successful reply (nothing about a chat is stored on the server) | `/coach` |
| 21 | `settings` | Make it yours | Set it up your way | visit | `/settings` opened | `/settings` |
| 22 | `android` | Make it yours | Get the Android app (web) · Add a home-screen widget (in the Android app) | visit | the link is opened | releases URL from `services/webview-bridge.ts` · `/widgets` |
| 23 | `ai-key` | Make it yours | Add your own AI key | data | the user has a personal Gemini key | Settings, AI features sheet (link to add) |

Steps 11 and 12 were added with cycling and cardio (`CYCLING.md`, Phase 2), and step 13 with the Coach's week (Phase 4), so the list grew from 20 to 23; an account that had finished the earlier steps sees the card again with the new steps open.

"Estimate your body fat" is the AI estimate from a photo inside Check in. This is how the owner's "learn how to estimate your fat" was read; the owner has not confirmed that reading.

Copy for each step sheet (summary, then the how-lines) is written with the UI, using the labels the screens really show (for example: "Tap “Get an AI body-fat estimate”, then “Keep with check-in”" and "An estimate, not a measurement. It uses the shared AI quota unless you add your own key in Settings.").

## Behaviour

- **Sticky.** Once a step is done it stays done, even if the data is deleted later.
- **Skip.** Any step can be skipped from its sheet. A skipped step counts as done for progress and for "all done", and shows as skipped in the list, where it can be opened again.
- **Next step** = the first step in list order that is neither done nor skipped.
- **The card** is on Today while the guide is neither hidden nor complete. When a workout is planned or in progress, the card is one row ("Getting started · 6 of 23 · Next: Add a habit") so the workout keeps the only ink button; otherwise it is the full card with the ink button. When the last step is done the card is gone; the "Guide" entry stays and shows the list.
- **Hide / show.** "Hide the guide" in the sheet removes the card. Settings has a row to show it again.
- **Existing accounts.** The guide is evaluated lazily, the first time an account asks for it; no migration and no backfill job. Data steps are read from the account's real data, so an active user starts with those already ticked. Visit steps have nothing stored to read: on the first evaluation of an account that is at least 14 days old, every visit step is credited as done. Such a user therefore sees only actions they have never taken, and sees no card at all if there are none.
- **AI steps** (`scan`, `bodyfat`, `coach`) depend on the shared quota. They never block anything: if the AI refuses, the step simply stays open and can be skipped. `coach-week` is not one of them: without the AI the week is built by rules, and applying it ticks the step.

## Data and server

- `User.guide` (new, optional): `steps: [{ id, at, via }]` with `via` one of `data | visit | signal | skipped | credited`; `hiddenAt: Date | null`; `firstEvaluatedAt: Date | null`. Unknown ids are rejected. `preferencesPatch` in `lib/validation/profile.ts` is strict and stays as it is: the guide has its own validation.
- `lib/guide/steps.ts`: the definitions. `lib/guide/progress.ts`: evaluate one user. It loads the stored steps, runs the detector of each data step that is still open (cheap existence queries, in parallel, using existing indexes), stores what became done, and returns `{ steps, done, total, next, hidden, complete }`. When the guide is hidden or complete it runs no detector.
- `GET /api/guide` returns that state. `PATCH /api/guide` accepts exactly one of `{ visit: id }` (visit steps only), `{ skip: id }`, `{ unskip: id }`, `{ hidden: boolean }`. Same session check, validation style and error shape as the other user routes.
- `app/api/assistant/chat/route.ts`: after the first successful reply, mark `coach`. Best effort: a failure here must never fail or slow the chat.
- Tests (local suite, `tests/`): every detector both ways, stickiness, skip and unskip, hide and show, the 14-day rule on both sides of the boundary, unknown ids, the route's auth and validation, and the Coach marker not affecting the chat response.

## UI (built after the UI simplification is merged)

- `GuideCard` on Today (full and one-row forms), placed above the workout card; on desktop in the left column.
- `GuideSheet` (groups with counts, one open at a time) and the step sheet, both using the existing `Sheet`.
- Entries in `ProfileMenu` ("Guide") and Settings.
- Links that do not exist yet, each opening the named sheet when the page loads: Water and Steps on Today, Log weight and Check in on Body, New routine on Train, New habit on Habits, AI features in Settings. `/nutrition?add=manual|scan` is the existing pattern to copy.
- Visit steps: the page reports the visit once (`PATCH { visit }`) when it is opened while that step is open.
- The card must fit the first-run Today so that the whole screen still fits one phone viewport (see the mockup).

## Constraints

- Lazy per user and non-destructive; never write to the database configured in `.env`; run only through `scripts/dev-local.mjs`.
- The three AI steps cannot be exercised locally (placeholder keys): cover their detectors with tests and say in the report that they were not run end to end.
- Checks: the same six as in `SIMPLIFY.md`.
