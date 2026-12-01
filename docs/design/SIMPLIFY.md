# FitTracker UI simplification — build spec

Approved by the owner on 2026-11-30, with the changes under "Owner decisions". `README.md` in this folder (the "Calibrated Matte, glass chrome" design spec) still governs everything this file does not name. Where the two disagree on an item named here, this file wins.

## Why

A friend of the owner, after using the app: "the app is perfect, helpful and its idea is great but there is one problem, its ui doesn't help, not bad ux, ux is perfect but the user needs something that has simple ui to interact with". The owner's brief: "simple it as you can but make sure not to lose identity or a value of what we add".

So: flows, routes, sheets and navigation do not change. Colours, radii, glass, IBM Plex, the ink primary button and cobalt-for-live-only do not change. What changes is how much is shown at once and how large and plain it is.

## References

- `mockup-simple.html` (+ `mockup-simple-before.jpg`): the approved mockup, 11 phone screens. Its `<style>` block is the reference for exact sizes; class names there are the mockup's own, not the app's.
- The same screens as a canvas: https://claude.ai/artifact/WtfVibzhxgqnhMJvWWujar (`project/*.dc.html`, shared `project/ft.css`).
- Sections 1–3 of the mockup are this work. Section 4 (the guide) is a different piece of work, specified in `GUIDE.md`.

## Rules

1. **Rows, not a grid.** A metric is one row: label on the left, value on the right, an optional slim bar under it. No cells divided by vertical hairlines.
2. **One ink button per screen at most.** Everything else is a secondary button (elevated) or a quiet text link.
3. **Calm zero states.** A block with no data is one line or is not rendered. A row's bar appears with the first entry. The calorie hero keeps its (empty) bar.
4. **One step larger** (on the screens in Phase 1 only; see "Shared primitives"):

   | Role | Now | New |
   |---|---|---|
   | Row label, body | 14 / 20 | 15 / 20, weight 500 |
   | Meta line, labels | 12 / 16, ink-3 | 13 / 18, ink-2 (ink-3 only for hints) |
   | Section header | 13, 600, ink-2 | 15 / 20, 600, ink |
   | Card title | 18 / 24, 600 | unchanged |
   | Hero numeral | 30, mono 500 | 36 / 40, mono 500, -0.03em; unit 15, ink-2 |
   | Row height | 46 min | 52 min (64 for two-line rows with a trailing control) |
   | Primary button | 48 high, 14 / 600 | 52 high, 16 / 600 |
   | Secondary button | 44 high, 14 / 500 | 44 high, 15 / 500 (52 high beside a primary) |
   | Hero bar / row bar | 4 px with ticks | hero 6 px with ticks; row 4 px, no ticks |

   Card padding (16), gap between cards (12), radii and the tab bar stay as they are.
5. **Mono only for metric values**: hero numerals, the number in a value ("**92** of 164 g", "**620** kcal"), timers, the streak chip. Counts inside sentences and meta lines ("5 exercises · 17 sets", "3 of 4 left", "Lunch · 14:10 · 48 g protein") are Plex Sans.
6. **Plain values.** "92 of 164 g", not "92 / 164 g". Full numbers with separators ("8,000", not "8k"). The value's number is ink, 15 px, 500; the rest of the value is Plex Sans 14 px, ink-2.
7. **Fewer boxes.** No dashed outlines for empty cells or "add" rows. A control that sits directly under the page header (the date stepper) loses its card outline.

## Owner decisions (2026-11-30)

- "keep the streak badge in the header, its ok": the streak chip stays exactly as it is, also at 0 days.
- Eat › Day "includes a fiber counter" and "every one should show out of what grams of each": Protein, Carbs, Fat and Fibre, each as eaten of target with its own bar.

## Phase 1 — the drawn screens (build these, then stop for review)

### Today (`app/(app)/dashboard/page.tsx`, `components/dashboard/*`)

Order: workout card · ledger card · "Up next and habits" · (nothing else). The separate "Meals today" section goes away (see the Meals row).

**Header**: unchanged (date, streak chip, Coach, account).

**Workout card** (`WorkoutHero`). The week strip is shown when this week has any trained day or any planned day; otherwise it is not rendered.
- *Nothing planned*: compact card. Label "Workout" (13, ink-2) over "Nothing planned today" (16, 600), and one secondary button "Start a workout" (opens the existing picker sheet). The explanatory sentence and "Plan your week" are removed.
- *Rest day*: the same compact card with "Rest day" as the title and "Start a workout". The sentence and "Empty workout" are removed (the picker sheet already ends with "Empty workout").
- *Planned*: as drawn. Name + "Scheduled", "5 exercises · 17 sets", ink "Start workout" (52), quiet link "Start a different workout".
- *In progress*: live dot + "In progress · mm:ss" in accent (unchanged), name, "5 of 18 sets logged", ink "Resume" (52).
- *Done*: "Done today", name, "{duration} · {n} sets" (+ records in warn, as now), two secondary buttons "View summary" and "Start another". No ink button.

**Ledger card** (`FuelLedger` and its cells), one card, rows divided by hairlines:
- Hero block: `1,240` + "kcal left" (or "kcal over" in warn, as now); 6 px bar with ticks; caption "1,531 eaten of 2,771". With nothing logged the caption is "Nothing logged yet today". The no-target state ("{n} kcal eaten" + "Set a calorie target") stays.
- Protein row: "92 of 164 g" + bar. Without a protein target: "92 g", no bar.
- Water row: "1.5 of 2.8 L" + bar, and the "+250 ml" button (adds at once with the Undo toast, as now). Tapping the rest of the row opens the existing Water sheet.
- Steps row: "5,240 of 8,000" + bar + chevron. Web: opens the existing Steps sheet. Android app: refreshes the pedometer, as now.
- Meals row: "Meals" + "3 logged" (links to `/nutrition`) and a secondary button "+ Log meal" (opens the add-meal sheet in manual mode, as the old "Log meal" row did). With no meals the value is omitted.
- Carbs and fat are not on Today any more; they are on Eat.

**Up next and habits** (`RhythmList`): header 15 / 600 with "3 of 4 left"; rows 52 high; event rows (colour bar, title, "18:00 · 1 h", chevron); habit rows (colour bar, emoji, name, 28 px tick inside a 44 px target). The overflow link stays. Empty state: one row card "Plan and habits" / "Nothing planned, no habits yet" with a chevron, linking to `/planner` (replaces the card with "Plan your day" and "Add a habit").

**First run without the guide.** The mockup's first-run Today shows a "Getting started" card with the only ink button. That card is not part of this work (see `GUIDE.md`). Build first-run Today as the mockup minus that card: no ink button on the screen, "Start a workout" stays secondary. Keep the page composition simple enough that a card can be inserted above the workout card later.

### Eat › Day (`components/nutrition/EatDay.tsx`, `DayNavigator.tsx`, the ledger)

- Day | Week switch: unchanged.
- Date stepper: same behaviour (previous, date button with calendar, "Today" in accent, next), without the card outline.
- Ledger card: the same hero block as Today, then the four macros two by two (Protein, Carbs / Fat, Fibre): label left, "eaten of target g" right, 4 px bar under each. A macro without a target shows "{n} g" and no bar. Then the Water row as on Today (editable on today only, as now).
- The four targets come from what the app already computes (`lib/fitness/targets.ts`: protein, carbs, fat, fibre; custom values from Settings win). The day's fibre is already summed (`lib/fitness/daily-log.ts`). Today the ledger receives only the calorie and protein targets: pass the rest through the same path, for past days the same way the calorie target is handled now.
- Actions: "Log meal" (ink, 52) and "Scan meal" (secondary, 52), 1.25fr / 1fr as now.
- Meals list: header "Meals" + "3 logged"; rows 64 high: name (15 / 600) over one meta line "Lunch · 14:10 · 48 g protein"; "620 kcal" on the right; the "…" menu unchanged (Edit, Log again, Delete with Undo). The meal-type chip and the separate "{p} g P" value are folded into the meta line. Empty state unchanged.

### Train › Workouts (`components/workout/TrainHub.tsx`)

- Today's workout card: the same states as now. Planned: label "Planned for today", name, "5 exercises", ink "Start workout" (52), quiet link "Start a different workout". The two-column footer ("Empty workout" | "Log a past workout") moves out of the card: both become quiet links, side by side, at the bottom of the page, with their handlers and busy labels unchanged.
- Week plan: header "Week plan" (15 / 600) + "Tap a day to assign". Seven cells, 56 high: weekday initial, tag, 3 px bar (ink when trained). Today keeps its accent outline. An unplanned day shows a plus icon and has no dashed outline. Tap opens the Day sheet, as now.
- Tag: today `routineTag` gives "PD" for both "Push Day" and "Pull Day". New rule: the first word of the name, at most 5 letters; if two routines in the user's list would get the same tag, both fall back to the current initials. Keep it in `routineTag` (it will need the list of names) and cover it with tests.
- My routines: header "My routines" with a quiet "+ New routine" action on the right (opens the New routine sheet); the dashed "+ New routine" row at the end is removed. Rows 64 high: name (15 / 600), "5 exercises · Last done Thursday", secondary "Start" (44), "…" menu unchanged. The "Build your first routine" empty state is unchanged.

### Train › History with no workouts (`WeekInsights.tsx`, `HistoryList.tsx`)

When the user has never finished a workout: only the existing "No workouts yet" empty state (icon tile, title, sentence, "Go to Workouts") and one hint line under it, "Weekly totals, sets per muscle group and records show up after your first workout." The "This week" card and "Latest records" are not rendered. As soon as one finished workout exists, History is as it is now.

### Coach, new chat (`components/coach/CoachClient.tsx`)

- Empty state: "Ask the Coach" (18 / 600), "Ask about training or food, or just say what you ate. Anything the Coach prepares waits for you to confirm.", then the suggestions as one list card (rows 52 high, chevron), then "This conversation stays on this device until you start a new chat."
- The suggestions are the same set, in the same screen-dependent order, as today's chips; tapping one does what tapping the chip does. While the chat is empty the chip row above the composer is hidden. Once there is a message, everything is as now.
- Slash commands, attachments and the composer are unchanged.

### Landing page

`components/marketing/Vignettes.tsx` renders real components, so the Today vignette changes with the ledger. Make it look right at phone and desktop widths in both themes, and keep `scripts/check-landing-html.mjs` passing. Do not change the landing layout or copy.

## Shared primitives

In Phase 1 do not change the default look of anything in `components/ui/` or `components/shared/`: add an opt-in size, variant or prop and use it on the Phase 1 screens. Undrawn screens and the live workout must look exactly as they do now until Phase 2 is reviewed.

## Phase 2 — after the owner reviews Phase 1 (do not start it)

Plan (Schedule, Habits), Body, Settings, Eat › Week, the routine editor, workout detail, Exercises, all sheets, onboarding, auth, and desktop refinements. They get the rules above (sizes, plain values, zero states) and nothing else, and they are where shared primitives switch their defaults. Known zero states for then: Habits hides the consistency chart until there is a habit.

## Out of scope

- The live workout: `components/workout/SessionScreen.tsx` and everything it renders (set table, dock, keypad bar, finish sheet, summary), the minimised workout bar. Not even the type sizes.
- Admin, the Android project, API routes and data models (the Eat targets need only data that is already loaded or already computed).
- The "Getting started" card and sheets (`GUIDE.md`).
- Anything in `README.md` under "Deliberately cut".

## Checks

Run from the worktree (`bun install --frozen-lockfile` first; `.env` is not needed):

1. `node_modules/.bin/next typegen` then `node_modules/.bin/tsc --noEmit --incremental false -p .`
2. `node_modules/.bin/eslint .`
3. `node scripts/check-design-tokens.mjs --strict` (tokens only; no raw palette classes or hex values)
4. `node_modules/.bin/vitest run` (the suite is local-only: `tests/` and `vitest.config.mts` are gitignored and must be copied in)
5. `node_modules/.bin/next build` with the dummy environment from `.github/workflows/ci.yml`
6. `node scripts/check-landing-html.mjs`

In the browser, against `node scripts/dev-local.mjs --port=<your port>` only (in-memory database, demo account in the script), at 390 × 844 in dark and light: each Phase 1 screen as a new account and again with data (a routine from a template, a week plan, three meals, water, steps, two habits, one event, one finished workout). Then the landing page at phone and desktop widths, and Today and Eat at 1280 wide (two-column layouts must not break).
