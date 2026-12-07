# FitTracker design system

"Calibrated Matte, glass chrome": matte content on a warm neutral canvas, glass
only on floating chrome, IBM Plex type with mono numerals, and one cobalt accent
that marks only what is live. Adopted in 2.2.0 (2026-11-22) and simplified on
every screen in December 2026. This file describes the system as built; the code
(`app/globals.css`, `components/ui/`) is the source of truth for exact values.

Every new screen follows this file. A change to the system itself (a new token,
a new component look, a different rule) is a design decision for the owner:
mock it up first, then build.

## Principles

1. **Monochrome structure, earned colour.** Neutral surfaces, hairlines and ink.
   `accent` marks only what is live now: running timer, active set row, current
   tab, today's bar.
2. **Done is ink, never a green fill.** Status colours (`ok`, `warn`, `danger`)
   appear as text or icon only.
3. **One job per screen, one primary (ink) button per view.** Everything else is
   a secondary button or a quiet text link.
4. **Rows, not grids or nested cards.** A metric is one row: label left, value
   right, an optional slim bar under it. Hairlines divide rows.
5. **Calm zero states.** A block with no data is one line or is not rendered. A
   row's bar appears with its first entry.
6. **Three radii**, no arbitrary values.
7. **Matte content, glass chrome** (closed list below).
8. **Thumb ergonomics:** 48 px+ targets in the live workout, 44 px elsewhere,
   16 px inputs.

## Tokens

Defined in `app/globals.css` as CSS variables, exposed to Tailwind through
`@theme inline`. Screens use only these names (`bg-surface`, `text-ink-2`,
`border-line`, `rounded-card`, ...). `bun run lint:tokens` fails on Tailwind
palette classes (`bg-zinc-900`), hex colours and `rgb()` / `hsl()` literals in
`app/` and `components/`; CI runs it with `--strict`.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#F5F4F0` | `#0C0D0F` | Page background |
| `surface` | `#FFFFFF` | `#141619` | Cards |
| `elevated` | `#ECEAE2` | `#1C1F24` | Inputs, secondary buttons |
| `recessed` | `#E6E3DA` | `#090A0C` | Wells, tracks |
| `line` / `line-strong` | `#E1DED5` / `#C5C0B4` | `#242830` / `#373D48` | Hairlines, borders |
| `ink` | `#171715` | `#F2F4F7` | Primary text, primary button fill, done ticks |
| `ink-2` | `#57564F` | `#9CA3AF` | Secondary text, meta lines |
| `ink-3` | `#65635A` | `#7F8897` | Hints only |
| `ink-inverse` | `#FFFFFF` | `#0C0D0F` | Text on ink |
| `accent` / `accent-soft` | `#2563EB` / 10% | `#4C82FB` / 14% | Live state only |
| `ok` / `warn` / `danger` | `#1D7A4C` / `#985A0B` / `#C4322B` | `#3FB978` / `#E5A93C` / `#E85454` | Status text and icons |
| `scrim` | `rgb(23 23 21 / .34)` | `rgb(6 7 9 / .58)` | Behind sheets (not blurred) |

`--brand-*` colours are fixed (not themed) and belong to the brand mark only.

**Radii:** `rounded-card` 14 px, `rounded-control` 10 px, `rounded-chip` 6 px,
`rounded-full` for dots, avatars and switches.

**Spacing:** 4 px grid; 16 px screen padding; 12 px between cards; 16 px inside
cards; 1 px hairlines. No drop shadows on matte content: elevation is a tonal
step plus a hairline.

**Layout variables:** `--nav-height` (3.5 rem, 0 on desktop), `--header-height`
(3.25 rem), `--rail-width` (14 rem desktop rail).

## Themes

Light by default; dark follows the system; Settings → Appearance chooses System,
Light or Dark (stored on the device under `fittracker.theme`, outside the `ft:`
prefix that sign-out clears). `THEME_INIT_SCRIPT` (`lib/ui/theme.ts`) sets
`html[data-theme]` before the first paint. The Android status and navigation bars
follow the phone's theme, not the in-app choice.

## Type

IBM Plex Sans (400 / 500 / 600) for every word; IBM Plex Mono (400 / 500 / 600,
`tabular-nums`) only for metric values: hero numerals, the number inside a value,
timers, the set table, chart axes and the streak chip. Counts inside sentences
and meta lines ("5 exercises · 17 sets") stay Sans. Sentence case everywhere,
never forced uppercase, nothing under 12 px.

| Role | Family | Size / line | Weight |
| --- | --- | --- | --- |
| Hero numeral (simplified screens) | Mono | 36 / 40, -0.03em; unit 15 Sans ink-2 | 500 |
| Display (`text-display`) | Mono | 32 / 36, -0.03em | 500 |
| Screen title (`text-title`) | Sans | 20 / 28, -0.02em | 600 |
| Card title | Sans | 18 / 24 | 600 |
| Section header (`text-section`) | Sans | 15 / 20, ink | 600 |
| Row label, body | Sans | 15 / 20 | 500 |
| Meta line, labels | Sans | 13 / 18, ink-2 (ink-3 for hints) | 400-500 |
| Input | Sans, Mono for numerals | 16 / 22 | 400-600 |

**Plain values:** "92 of 164 g", not "92 / 164 g". Full numbers with separators
("8,000", not "8k"). The value's number is ink, 15 px, 500; the rest is Sans
14 px ink-2. `components/ui/Metric.tsx` implements this vocabulary.

## Controls

| Control | Size | Look |
| --- | --- | --- |
| Primary button | 52 px (`xl`) on simplified screens, 48 px (`lg`) elsewhere | Ink fill, inverse text, 600 |
| Secondary button | 44 px (`comfy` / `md`), 52 px beside a primary | Elevated fill, `line` border, 500 |
| Ghost | as above | Transparent, ink-2 |
| Danger | as above | Elevated fill, `danger` text; never a red fill |
| Icon button | 40 px visual, 44 px hit area | |
| Rows | 52 px min; 64 px for two-line rows with a trailing control | |

Sizes and variants live in `components/ui/button-styles.ts` (`sm`, `md`, `lg`,
`comfy`, `xl`; `primary`, `secondary`, `ghost`, `danger`). Disabled = 50%
opacity; pressed = `scale(0.98)`. One focus ring style across the app.

## Glass

Classes `glass-chrome`, `glass-chrome-top`, `glass-sheet`, `glass-float` in
`app/globals.css`: translucent background, blur and saturate, a thin border and a
specular top lip. A solid fallback applies when `backdrop-filter` is unsupported
or `prefers-reduced-transparency: reduce` is set.

Allowed on, and only on: the bottom tab bar; the live-workout dock; the
minimised-workout bar (with the live tint); sticky top bars once content scrolls
under them; sheets, dialogs, popovers and toasts. Never on cards.

## Colour rules

- Completed (ticked set, checked habit, met target): ink tick. In the set table a
  done row is a quiet tile with an ink check; the active row's tick is the only
  solid-ink control; pending rows are a hairline outline.
- Over-target calories and PR badges: `warn` text. Errors and destructive
  actions: `danger` text. Positive sync state and good trends: `ok` text.
- User-chosen colours (habits, planner categories): a 3 px leading bar only.
- AI output: a dashed hairline container labelled "Suggested" with Accept and
  Dismiss (`SuggestedCard`); never accent-filled; becomes "Applied" after accept.

## Data display

- Progress tracks: hero bar 6 px with ticks at 25 / 50 / 75%; row bars 4 px
  without ticks; ink fill. Accent fill only for the live rest timer and "today".
- Charts (visx, colours from `lib/ui/chart-theme.ts`): 1.5-1.75 px strokes,
  square-cap bars, dashed target line, mono 12 px axis labels. Past bars muted,
  today's bar accent. Weight: daily dots plus a 7-day average line.
- Hero numbers are plain mono numerals with a small unit, never rings.
- Heart-rate zones: five zones, shown as time in each zone.

## Navigation and layout

- **Phone tab bar** (glass): Today · Train · Eat · Plan · Body. Hidden on the
  live workout.
- **Page header:** the title equals the tab label (Today shows the date), the
  streak chip (Today, also at 0 days; popover with current and best), Coach
  button, profile menu (Guide, Settings, Admin for admins, Widgets on Android,
  Sign out).
- **Segmented sub-navigation:** Train = Workouts | History | Exercises;
  Eat = Day | Week; Plan = Schedule | Habits.
- **Desktop (768 px+):** 224 px left rail (Today, Train, Eat, Planner, Habits,
  Body, then Coach, Settings and account pinned at the bottom). From 1024 px, two
  columns at max-width 1120 px on Today, Eat and Body. Live workout centred at
  max-width 680 px.
- **Sheets** for tasks (bottom sheet on phones, centred 480 px dialog from
  768 px); **popovers** for small choices. A sheet can be opened from a link with
  `?sheet=<name>` (`hooks/useSheetParam.ts`).
- **Minimised workout:** a glass bar above the tab bar on every other screen
  while a workout is open.

## Live workout

The live workout (`components/workout/SessionScreen.tsx` and everything it
renders) was deliberately left out of the simplification and keeps the 2.2.0
sizes. Change it only on purpose.

- Top bar: minimise, name, elapsed time (mono), sync state (Saved / Saving /
  Offline / Not saved), menu (note, reorder, discard with confirm).
- Set ledger columns by tracking type (`components/workout/session/ledger.ts`):
  weight × reps, bodyweight reps, duration, cardio (minutes, km).
- Empty fields show last session's value as a ghost; logging with empty fields
  saves the ghosts. A repeated set is one tap and never opens the keyboard.
- Dock (glass, replaces the tab bar): rest-timer strip (-15 s, time, +15 s,
  Skip) or the 7-second Undo strip, then Finish (secondary) and
  "Log set N · W × R" (primary).
- Set badge opens a popover: set type, RPE, Delete. Keypad accessory bar with
  steppers (±2.5 weight, ±1 reps) and Next.
- Finish sheet, then a summary with PRs and a Suggested update of the routine's
  targets. Cardio workouts ask "How hard was it?".

## Behaviour rules

- Reversible deletes happen at once with Undo in a toast (7 seconds).
  Irreversible ones ask first (`ConfirmDialog`).
- Anything the AI prepares waits in a Suggested card until accepted.
- Toasts sit above the tab bar or dock, never at the top.
- Dialogs and sheets close with Escape and the Android Back button, one at a
  time (`lib/ui/overlay-stack.ts`).
- No long-press gestures: every action is a visible tap.
- No points, badges, confetti or pop-up tours.

## Words

- Actions: Start workout, Resume, Log set, Finish workout, Log meal, Scan meal,
  Log weight, Check in, Plan my day, Add cardio, Build my week, Suggested,
  Accept, Dismiss, Applied, Undo.
- Sentence case, no exclamation marks, no hype words. No invented numbers,
  testimonials or ratings on the landing page.
- Spelling: the interface mixes "Fibre" (Eat, Settings) and "Fiber" (meal form);
  pick one when touching those screens.

## Shared components

`components/ui/`: Button, IconButton, Input, Textarea, NumberField, Select,
SegmentedControl, Chip, Checkbox, Tick, Sheet, ConfirmDialog, Popover, Calendar,
DateStepper, Surface, Stat, Metric, List, ProgressTrack, SectionHeader,
PageHeader, SuggestedCard, Toast, EmptyState, Skeleton. `/ui-kit` shows them in
development. Change a shared default only when every screen that uses it is meant
to change; otherwise add an opt-in prop.

## Brand

`components/shared/BrandMark.tsx` (mark and wordmark, fixed `--brand-*` colours).
The icons in `public/icons/`, `app/favicon.ico` and the Android launcher and
notification icons (`FitTrackerAndroid/app/src/main/res/`, light and
`values-night`) are drawn from the same geometry: a barbell with a calibrated
index, ink on carbon with a cobalt notch.

## Deliberately left out

Centre (+) button and "More" drawer; quick-log modal; standalone streak card;
water in several places; empty meal-type buckets; per-metric accent colours,
gradients, blur on cards, coloured shadows; long-press shortcuts. Considered for
later and not built: supersets, quick-repeat meal chips, barbell plate maths.
