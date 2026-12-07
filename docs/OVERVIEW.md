# FitTracker — project overview

FitTracker is a free personal fitness app: gym training and cardio, nutrition,
habits, a day planner, body composition and an AI coach in one account. It runs
as a web app (installable as a PWA) and inside an Android WebView app that adds
native features.

| Item | Value |
| --- | --- |
| Version | 2.3.0 (Android version code 14), `version.json` |
| Web | Vercel, deployed from `main`: https://fit-tracker-ai-prod.vercel.app/ |
| Android | `FitTrackerAndroid/`, released as a signed APK on GitHub Releases |
| Licence | All rights reserved (`LICENSE`); the repository is public |
| Owner | Mohammed Ehab |

Read next: [ARCHITECTURE.md](ARCHITECTURE.md) (how the code works),
[DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) (how screens look and behave),
[DEVELOPMENT.md](DEVELOPMENT.md) (run, test, release), [ROADMAP.md](ROADMAP.md)
(what is not built yet).

## Features by screen

The signed-in app has five tabs. The header of every screen holds the screen
title, the streak chip (Today), the Coach button and the profile menu.

| Tab | Routes | What the user does |
| --- | --- | --- |
| Today | `/dashboard` | Today's workout (start, resume, summary), calories left, protein, water (+250 ml), steps, meals count, next events and habits, Getting started card |
| Train | `/workouts`, `/workouts/history`, `/workouts/exercises`, `/workouts/routines/[id]`, `/workouts/session/[id]`, `/workouts/history/[id]`, `/workouts/gps` | Routines, week plan (up to two sessions a day), live workout, past workouts, records, exercise library, add cardio, import a watch file, Build my week, GPS recording (Android) |
| Eat | `/nutrition`, `/nutrition/week`, `/nutrition/analyze` | Day ledger (calories, protein, carbs, fat, fibre against targets), log / scan / edit meals, week averages and energy balance |
| Plan | `/planner`, `/habits` | Schedule of one-time and repeating events, Plan my day (AI), habits with a 7-day strip and consistency chart |
| Body | `/body-comp` | Weight with a 7-day average line, Log weight, Check in (measurements, private photos, AI body-fat estimate) |

Also: `/coach` (AI chat), `/settings`, `/widgets` (Android), `/onboarding`
(five steps after sign-up), `/login`, `/signup`, `/forgot-password`,
`/reset-password`, the admin panel under `/admin`, the public landing page
`/` (the only indexed page), and the public `/privacy` and `/terms` (readable
signed in or out, not indexed). `/ui-kit` is a development-only gallery of the
shared components.

### Training

- **Routines** are plans; **workouts** (`WorkoutSession`) are what was performed.
  Editing a routine never changes history. Every performed workout is its own
  document.
- **Live workout:** one-tap set logging with last time's values as ghosts, set
  types (warm-up, working, drop, failure), RPE, rest timer, reorder / replace /
  remove with Undo. Saved on the device and synced; survives reloads and lost
  connections. One open workout per user.
- **Records** (best weight, estimated 1RM, set volume, reps, duration) are
  rebuilt from history after every change.
- **Cardio:** outdoor / indoor ride, run, walk, row, elliptical, swim, other.
  Time, distance, effort (1-10), heart rate, climb, power. Five zones from
  maximum heart rate or FTP; load = minutes × effort. Cardio can sit inside
  routines.
- **Watch files:** FIT, TCX and GPX are parsed and reduced in the browser; only
  the reduced track (about 6 KB, at most 16 KB) is uploaded. Routes are never
  sent to the AI.
- **GPS recording** (Android): foreground service with the screen off, pause,
  resume, finish, discard; saved offline and sent later.
- **Build my week:** the Coach (or rules, without AI) proposes a week of gym and
  cardio sessions; the user swaps sessions and applies it. Week hints flag
  common training-rule breaks.

### Nutrition

- Meals with calories, protein, carbs, fat, fibre, meal type and time.
- **Scan meal:** a photo or text goes to Gemini; the estimate comes back with a
  high / medium / low confidence and waits in a Suggested card until accepted.
- Targets come from the profile (`lib/fitness/targets.ts`) unless the user set
  custom ones.
- Admins write nutrition plans and assign them to users.

### Plan and habits

- Events: once, daily, weekly or monthly, with per-day completion; categories
  (workout, nutrition, habit, recovery, deep focus, general). A planner day runs
  05:00 to 04:59. Completing an event can tick linked habits.
- Plan my day: the AI suggests events that the user accepts one at a time.
- Android schedules reminders from `/api/planner/upcoming`.

### Coach

- Chat with the user's recent data as context and image attachments. It can
  prepare log proposals (meal, water, steps, weight, cardio) that the user
  confirms before anything is saved. The conversation is kept on the device,
  not on the server.
- The server picks the Gemini model per task with fallback
  (`lib/gemini/models.ts`). Users may add their own Gemini key; otherwise AI runs
  on a shared, limited key.

### Getting started guide

23 steps in 7 groups (Basics, Eat, Train, Plan, Body, Coach, Make it yours),
defined in `lib/guide/steps.ts`. A card on Today shows progress and the next
step; a sheet lists every step. Steps can be skipped; the guide can be hidden
and shown again in Settings. Details in [ARCHITECTURE.md](ARCHITECTURE.md#getting-started-guide).

### Admin panel

Stats, users (ban, demote, delete with all data and photos, one-time password
reset link), the exercise library (edit, images, usage, archive / restore) and
nutrition plans. Admins cannot demote, ban or delete themselves; the last admin
cannot be removed.

### Android app

WebView around the web app (start page `/dashboard`) adding: step counter synced
to the server, three home-screen widgets (fitness, quick, steps), planner
reminders, GPS recording, photo capture, file saving, and in-app updates from
the latest GitHub release, verified against the installed app's signing key.

## History

| Date | Version | Main change |
| --- | --- | --- |
| 2026-12-06 | 2.3.0 | Cardio and cycling, zones, two sessions a day, Build my week, watch files, Android GPS |
| 2026-12-01 to 12-05 | web only | Simplified UI on every screen; getting-started guide |
| 2026-11-30 | web only | Landing page readable without JavaScript, structured data |
| 2026-11-22 | 2.2.0 | Redesign "Calibrated Matte, glass chrome", light and dark themes, five tabs, public landing page |
| 2026-11-20 | 2.1.0 | Full rebuild: routines vs workouts, time zones, security hardening, CI |
| 2026-09-15 | 2.0.0 | AI day planner, habits linked to events, AI meal photo analysis |
| 2026-08-23 to 09-08 | 1.0.2 to 1.2.2 | First app, widgets, habits, own Gemini key, PWA, Android fixes |

User-facing notes for every release are in `RELEASE_NOTES.md` (the Android app
shows that file in its update dialog).
