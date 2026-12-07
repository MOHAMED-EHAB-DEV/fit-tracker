# Cardio and cycling

Released in 2.3.0 (2026-12-06). Cardio is part of training: a ride, run or walk
is logged from a form, imported from a watch file, recorded with the Android
app's GPS, or written into the week by the Coach. Code comments that cite
"Phase 1" to "Phase 6" refer to the sections below. Phase 7 (heart rate from
Health Connect) is not built: see [ROADMAP.md](ROADMAP.md).

## Decisions

1. **A cardio activity is a `WorkoutSession`.** No second collection, so history,
   streak, day energy, records, export, the guide and the Coach count it at once.
2. **Activities are catalog exercises** with tracking type `cardio` and a stable
   `activity` key: `ride_outdoor`, `ride_indoor`, `run`, `walk`, `row`,
   `elliptical`, `swim`, `other` (`lib/workouts/activities.ts`). A custom cardio
   exercise has no key and counts as `other`.
3. **One set is one continuous piece**: a whole ride, one interval or one lap. A
   recorded or imported ride is one set holding the totals.
4. **Five zones on one scale**, used for targets, time in zone and load.
5. **Load = minutes × effort (1-10)**, the session-RPE method.
6. **Tracks live apart from sessions** (`ActivityTrack`), small, never loaded in
   lists. The route is drawn as a line with no map tiles (no third-party map
   requests).
7. **The week plan repeats every week.** Progression across weeks is not modelled.
8. **Locations never go to the AI.** The Coach gets totals (time, distance,
   effort, zones), never coordinates.

## Phase 1 — Foundations

**Data** (all fields optional, no migration):

- `ExerciseCatalog.activity`; `ensureCardioCatalog()` makes sure one global entry
  exists per built-in activity (find by key, else adopt by name, else create).
  Idempotent and lazy.
- Session set: `avgHr`, `maxHr`, `avgPowerW`, `elevationGainM`, `targetZone`,
  `targetDistanceM`. Routine set: `targetZone`, `targetDistanceM`.
- Session: `effort` (1-10, halves), `source` (`live`, `form`, `gps`, `file`,
  `coach`), `trackId`, totals `distanceM`, `cardioSec`, `load`.
- `User.fitnessProfile.maxHr` and `ftpW`. Zones are computed on read.
- Limits: heart rate 30-240, power 0-2,500 W, elevation 0-20,000 m, max heart
  rate 100-240, FTP 50-600 (`lib/validation/workouts.ts`, `lib/users/limits.ts`).

**Zones** (`lib/training/zones.ts`):

| Zone | Name | % of max heart rate | % of FTP | Effort |
| --- | --- | --- | --- | --- |
| 1 | Recovery | below 60 | up to 55 | 1-2 |
| 2 | Endurance | 60-70 | 56-75 | 3-4 |
| 3 | Tempo | 70-80 | 76-90 | 5-6 |
| 4 | Threshold | 80-90 | 91-105 | 7-8 |
| 5 | Hard | 90 and above | above 105 | 9-10 |

Heart-rate bands are the common five-zone model; power bands are Coggan's levels
with 5-7 merged. Max heart rate is the user's own, or 208 − 0.7 × age shown as an
estimate. FTP is never estimated.

**Load** (`lib/training/load.ts`): minutes × effort. Effort is the user's; when
missing it comes from the cardio sets' rated effort, else their average heart
rate or power through the zone (1 → 2, 2 → 4, 3 → 6, 4 → 8, 5 → 9.5); otherwise
no load.

**Calories** (`lib/workouts/calc.ts`, shared with the browser). Continuous sets
(`cardio`, `duration`) are credited by their own time; per set, the first that
applies:

1. Average power: kcal = watts × seconds ÷ 1000, minus resting (1 kcal/kg/h).
2. Average speed for outdoor ride, run and walk: MET from the 2024 Adult
   Compendium (rides: below 16 km/h 4.0, 16-19.2 6.8, 19.3-22.4 8.0, 22.5-25.6
   10.0, 25.7-32.1 12.0, 32.2+ 16.8; run and walk interpolated between listed
   speeds).
3. Effort for rides without distance: easy 4.3, moderate 7.0, vigorous 9.0;
   indoor bike with no effort 6.8.
4. The catalog entry's MET.

Then kcal = (MET − 1) × body weight × hours. Strength sets keep their formula on
the remaining session time. A session with no continuous set gets exactly the
calories it got before 2.3.0 (covered by tests). Credited continuous time is
capped at 12 hours per session.

## Phase 2 — Cardio in the app

- **Add cardio** on Train: activity, when, duration, distance, effort; under
  "More" heart rate, climb, power, note. Saved in one call
  (`POST /api/sessions/cardio`), which runs the same steps as finishing a workout.
- Cardio effort is a 1-10 picker with words (`lib/training/effort.ts`); strength
  RPE stays 6-10.
- History, detail, week card, finish sheet and summary show time, distance and
  speed for cardio; "Volume" is hidden when zero.
- **Settings → Heart rate and power:** max heart rate (or estimate from age),
  FTP, the five zones worked out.
- Routine editor: zone and optional km on cardio rows.
- Coach: cardio in its data context and a `cardio` log proposal.
- Guide steps `cardio` and `zones`.

## Phase 3 — Two sessions a day

- `weeklyRoutine[].routineIds` (0-2, ordered, unique); the old `routineId` is
  still written as the first entry. Readers use `routineIds` when present.
- Today shows the first planned session that is not done and names the second.
- Week hints (`lib/training/rules.ts`, pure, never blocking, "Usually better:
  ..."): hard cardio and heavy legs on one day; heavy legs the day before hard
  cardio; no rest day; three hard days in a row; this week's load above 1.3 × the
  last four weeks' average. Hard cardio = zone 4-5 target or 2 h+; heavy legs =
  6+ working leg sets.
- Plan my day receives today's planned sessions.

## Phase 4 — The Coach writes the week

- Blocks (`lib/training/blocks.ts`): cardio sessions by zone (recovery 30 min,
  endurance 60 / 90 / 120, tempo 3 × 10, threshold 4 × 8, hard 5 × 3, long ride)
  with warm-up, work and cool-down; gym sessions from the templates plus two
  "strength for riders".
- Form: priority, free days, one or two sessions a day, longest session, bike
  available, use my routines or let the Coach choose.
- `POST /api/training/week/generate`: Gemini returns seven days of routine ids or
  block keys with a one-line reason each. The server checks ids, keys, free days
  and the two-a-day limit, then attaches the hints. When the AI fails,
  `buildWeekByRules()` builds it ("Built without AI").
- The proposal waits in a Suggested card; the user swaps or removes sessions.
  `POST /api/training/week/apply` creates missing routines and saves the plan.
  Applying twice creates no duplicate routines. Guide step `coach-week`.

## Phase 5 — Watch files

- `.fit`, `.tcx`, `.gpx` are parsed **in the browser**
  (`components/workout/cardio/track-file.ts`, `lib/tracks/read-file.ts`,
  `fit-file-parser` loaded only on the import sheet). Only the reduced track is
  uploaded (`POST /api/sessions/import`, body limit 128 KB).
- Reduction (`lib/tracks/reduce.ts`, shared with GPS): totals, time in zone, a
  route of at most 1,000 points (Douglas-Peucker, 5 decimals), four series of at
  most 600 evenly spaced values (altitude, heart rate, speed, power). Rejects
  tracks under 60 s or over 12 h and speeds over 150 km/h.
- Storage (`lib/tracks/pack.ts`, `store.ts`): route and series packed as binary
  (delta, zigzag, varint). About 5-6.5 KB a ride; the limits make 16 KB the
  ceiling. Never stored: the original file, per-second samples, device details.
  Deleted with the session and the account; in the export; never read by admin.
- Two uses: "Import a file" creates a session (a ride starting within 2 minutes
  of an existing one with duration within 5% is flagged as a duplicate);
  "Add heart rate from a file" fills heart rate on an existing session from
  samples inside its time window (at least half covered), keeping its route.
- Detail page: route line and speed, heart-rate and elevation charts.

**Watch coverage** (checked 2026-12-05; re-check before promising a brand):
heart rate reaches the app by file for Garmin, Polar, COROS, Suunto and any
watch synced to Strava. Samsung and Xiaomi write workout heart rate to Health
Connect (Phase 7). Fitbit, Pixel Watch and Amazfit are likely but unproven. For
Huawei, Honor and Apple Watch only typed average and maximum heart rate are
certain; whether Strava's export of activities from those apps carries heart rate
is unchecked.

## Phase 6 — GPS recording (Android)

- `RideRecordingService`: foreground service of type `location` with a
  notification (time, distance). Permissions `ACCESS_FINE_LOCATION`,
  `ACCESS_COARSE_LOCATION`, `FOREGROUND_SERVICE_LOCATION`, `WAKE_LOCK`, asked after
  the app's own "Before your first recording" screen
  (`components/workout/ride/ride-intro.ts`).
- Platform `LocationManager` GPS (no Google Play Services). Fix filter (30 m
  accuracy, impossible jumps dropped), distance sum, auto-pause below walking
  speed, smoothed elevation; plain Kotlin with unit tests.
- Every accepted fix is written to app storage; after a kill the next start
  offers Resume, Finish or Discard. A battery-settings screen helps on phones
  that stop background apps.
- Bridge: `startRide`, `pauseRide`, `resumeRide`, `finishRide`, `discardRide`,
  `getRideState`, `getRideTrack` (chunks); progress arrives as a `CustomEvent`.
  The page reduces the track with Phase 5 code and saves it with
  `source: "gps"`; offline recordings are sent at the next opening.
- One thing at a time: with a workout open, Record asks to finish or discard it.
  Record shows only when the installed app exposes the bridge functions; on the
  plain web it says live recording needs the Android app.
- `.github/workflows/android-compile.yml` compiles and unit-tests the Android
  project on every branch that touches `FitTrackerAndroid/**`.
- Not yet proven on a device by anyone but the first users of 2.3.0.
