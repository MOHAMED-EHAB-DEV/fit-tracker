# Roadmap and known issues

What is planned but not built, and small issues known to exist. Each item needs
the owner's go-ahead before work starts. Last reviewed 2026-12-07 (main at
`2e73529`, app 2.3.0).

## Next

### Privacy notice and terms: owner approval

`/privacy` and `/terms` were published 2026-12-07, written from the code. They
are linked from the landing footer, the sign-up form and the Settings footer.
Still open, all the owner's to decide:

- A full review of the text of both pages.
- Governing law and a minimum age (the terms only say "old enough to agree where
  you live"). Whether local data-protection law requires more has not been
  checked.
- Whether the shared Gemini key is on a paid or unpaid tier: the privacy notice
  links to Google's terms instead of stating what Google does with the content.
- Account deletion is on request through the contact page; there is no
  self-service delete. A Delete account row in Settings would remove that step.
- Meal photos are public Cloudinary assets at unguessable addresses (the notice
  says so); making them private like progress photos would let the notice drop it.
- Terms: "where possible after a warning" before suspension (section 10) and the
  ban on using the FitTracker name and logo for other products (section 9).

### Phase 7 — Heart rate from Health Connect

Read the heart-rate samples a watch's own app writes to Health Connect for a
ride's time window, with no file.

- **Build:** `androidx.health.connect:connect-client` 1.1.0+ needs `compileSdk` 36
  and AGP 8.9.1+; the project is on 34 and 8.2.2. Keep the upgrade in its own
  change so GPS releases are not blocked if it breaks the build.
- **Availability:** built into Android 14+; Android 9-13 need the Health Connect
  app; none without Google Play services. Check
  `HealthConnectClient.getSdkStatus()` and hide the feature where it is missing.
- **Distribution:** Google documents Health Connect as tied to Google Play, and
  this app installs from GitHub. Other GitHub-distributed apps do read it, but
  test the permission on a real phone first.
- **Permission:** `android.permission.health.READ_HEART_RATE` only; read while the
  app is open; by default only 30 days before the first grant are readable.
- **Privacy activity:** Health Connect requires one (`ACTION_SHOW_PERMISSIONS_RATIONALE`
  before Android 14, `VIEW_PERMISSION_USAGE` with `HEALTH_PERMISSIONS` from 14),
  which opens `/privacy`; add a Health Connect section to that page first.
- **Use:** "Add heart rate" on a ride, beside "Add heart rate from a file", and
  offered after a GPS recording once the watch has synced. Same reduction and
  fields as the file path (`replaceTrackHeartRate` in `lib/tracks/store.ts`).
- **Bridge:** `getHealthConnectStatus`, `requestHeartRatePermission`,
  `readHeartRate(startMs, endMs)`, both sides in sync; hidden when the installed
  app lacks them.
- **Done when:** on a real phone, a ride recorded while a watch measured the pulse
  gets its heart-rate chart and time in zone from Health Connect, and a phone
  without Health Connect shows no dead button.

### Prove GPS recording on devices

2.3.0's recorder was compiled and unit-tested in CI only. Check on real phones: a
30-minute ride with the screen off records without gaps, a recording survives a
forced stop, distance is within 3% of a second device or a known route, and the
file picker shows `.fit` files.

## Later

- **Watch coverage:** check whether Strava's export of an activity that came from
  Huawei Health, Honor Health or Apple Health carries heart rate; that decides
  whether those watches are covered by file. Bluetooth heart-rate broadcast during
  a live recording is another option for Huawei on Android.
- **Supersets** in the live workout (linked exercises, one rest after the round).
- **Quick-repeat meals:** chips for the meals most often logged at that time.
- **Barbell plate maths.**
- **Landing page:** the Today vignette (`components/marketing/Vignettes.tsx`) is
  hand-drawn and still shows the pre-December ledger.

## Known small issues

- The streak chip sometimes goes missing on a full page reload (a race in the
  `HeaderSlot` portal, `components/shared/HeaderSlot.tsx`).
- First-run Train shows "Start empty workout" twice.
- The meal form says "Fiber" (`lib/nutrition/draft.ts`) while Eat and Settings say
  "Fibre".
- The custom exercise form defaults to Chest and Barbell even for a cardio
  exercise.
- `routineTag` gives the same initials to names like "Push Day" and "Pull Day"
  when the first-word rule cannot separate them.
- Flaky test `tests/guide.progress.test.ts` (see [DEVELOPMENT.md](DEVELOPMENT.md#tests)).
- The getting-started step 1 ("Set your goal and targets") is always done after
  onboarding.
