# FitTracker Release Notes

## v2.3.0 — Cardio and cycling (2026-12-06)

> Version code 14.

Cardio is now part of your training: log a ride, run or walk, plan it next to
your gym days, import it from a watch, or record it with your phone's GPS.

### What's new
- **Add cardio**: Train → "Add cardio" logs an outdoor or indoor ride, a run,
  a walk, rowing, the elliptical, a swim or other cardio with its time,
  distance and effort (heart rate, climb and power under "More"). Calories
  come from the time and the effort.
- **Heart rate and power**: Settings → "Heart rate and power" sets your
  maximum heart rate (or estimates it from your age) and your FTP. Workouts
  show the time spent in each zone.
- **Cardio in routines**: a routine can hold cardio exercises with time,
  distance and zone, and a cardio workout asks "How hard was it?" at the end.
- **Two sessions a day**: tap a day in Train's week strip → "Two sessions on
  this day". Today shows the first and names the second, and a hint appears
  when the week breaks a common training rule.
- **Build my week**: Train → "Build my week". Choose what matters most, your
  free days and your longest session, and the Coach writes a week of gym and
  cardio sessions. Swap any session, then "Apply week".
- **Import a watch file**: "Add cardio" → "Import a file" reads a FIT, TCX or
  GPX file exported from a watch or a sports app: the route, speed, heart
  rate, elevation and time in zones. A workout without heart rate can take it
  from a file.
- **Privacy**: a route stays in your account. It is never sent to the AI.
- **Getting started**: three new steps in the guide.

### Android
- **Record with GPS**: "Add cardio" → "Record with GPS" records a ride, run or
  walk with the screen off, with a notification while it runs. Pause, resume,
  finish or discard; a recording saved without a connection is sent the next
  time the app opens. Location is asked for the first time you record.
- If your phone stops apps in the background, the Record screen shows which
  battery setting to change.
- The file picker shows .fit and .tcx files.

---

## v2.2.0 — New design (2026-11-22)

> Version code 13.

The whole app has a new look, and most screens work in a simpler way.

### What's new
- **New look**: matte surfaces, one accent colour, and a light and a dark
  theme. Choose System, Light or Dark in Settings → Appearance.
- **Five tabs**: Today, Train, Eat, Plan and Body. Coach and your profile menu
  are in the header of every screen. The centre (+) button and the "More"
  menu are gone.
- **Today**: today's workout first, then calories and macros, steps, water,
  habits and today's meals.
- **Start any routine on any day**: "Start a different workout" on Today and
  Train lists every routine. Your week plan stays as you saved it.
- **Train**: a focused workout screen with the set table, the rest timer and
  "Log set" within reach of your thumb; History with weekly insights; a new
  Exercises library with a progress chart for each exercise.
- **Eat**: Day and Week views, and one sheet to log, scan or edit a meal.
- **Plan**: Schedule and Habits share one tab. "Plan my day" suggests events
  that you accept one at a time.
- **Body**: your weight with a 7-day average line, Log weight and Check in.
- **Undo**: a delete that can be undone happens at once, with 7 seconds to
  undo it.
- **Web**: `/` is now a public home page. The signed-in home is `/dashboard`.

### Android
- New app icon and notification icon. Widgets, reminders and the update
  dialog use the new colours.
- The status and navigation bars are light or dark with the phone's theme.
  They follow the phone, not the Appearance choice inside the app.
- The app's start page is `/dashboard`.

---

## v2.1.0 — Full rebuild (2026-11-20)

> Version code 12.

This release rebuilt the app's foundations and the workout system, and
reviewed every other module for security and correctness.

### Workouts (rebuilt)
- **Routines** (plans) and **workouts** (what was performed) are now separate.
  Every performed workout is its own history entry; repeating a routine never
  overwrites an earlier workout. Editing a routine never changes history.
- Live workout screen: one-tap set logging, "last time" numbers, set types
  (warm-up, working, drop, to failure), RPE, rest timer, per-exercise unit,
  rest time and notes, reorder / replace / remove with undo, empty workouts
  with a multi-select exercise picker, custom exercises.
- An open workout is saved on the device as you go and synced to the server,
  including after a reload or a lost connection, and is shown on every screen
  ("Workout in progress") until it is finished or discarded. Only one workout
  can be open at a time.
- Log a past workout with its date and duration; edit or delete finished
  workouts. Personal records, the day's calories and the routine's "last done"
  are rebuilt from history after every change.
- Week plan (routine, rest day or not planned per weekday), routine templates,
  "Save as routine", "Update routine targets" from a finished workout,
  exercise library with history and records per exercise.
- Old workouts are converted per user on their first visit after the deploy;
  the old records are kept. Workouts the old app overwrote cannot be recovered.

### Everywhere
- "Today" and week boundaries follow each user's own time zone; weights are
  stored in kilograms and converted for display.
- New navigation (phone: Today, Train, quick add, Eat, More), Today page,
  Quick log (food, water, weight, steps), sign-up with a five-step onboarding,
  forgot / reset password, settings with custom targets, time zone, week
  start, units and data export (JSON).
- Dialogs close with Escape and the Android Back button (one at a time).

### Security and reliability
- Sessions are verified against the database on every request; banning,
  demoting, a password reset or "Sign out everywhere else" ends sessions at once.
  The session cookie is now `SameSite=Lax`.
- Every API route validates its input, is rate limited and returns safe error
  messages. Server errors are logged without cookies or tokens.
- Password reset tokens are hashed, single use and valid for 30 minutes.
  Reset emails need `RESEND_API_KEY` and `EMAIL_FROM`; without them an admin can
  create a one-time reset link.
- Admin panel: self and last-admin protections, full data and photo removal
  when a user is deleted.
- Progress photos are private and shown only through short-lived signed links.
  Meal and progress photos no longer pass through the public image cache.
- Users' Gemini keys are stored encrypted. AI answers are validated before
  anything is saved; AI and photo failures show a clear message.
- Android: the JavaScript bridge answers only the app's own pages; releases are
  signed with a private release key (see `FitTrackerAndroid/RELEASE_SIGNING.md`);
  in-app updates are verified against the installed app's signature.

### Not included
- There is no offline mode. Without a connection the app shows an offline
  page; only a workout that is already open keeps working and syncs later.

---

## v2.0.0 — AI Day Planner and habits (2026-09-15)

> Version code 11. Corrected in the rebuild above where noted.

- **AI day planner** (`/planner`): Gemini suggests a schedule for a day; you
  review it and either add it to the day or replace the day's one-time events.
- **Planner timeline**: a planner day runs from 05:00 to 04:59 the next
  morning, so late-night blocks are listed after 23:59. A "Now" marker shows the
  current time on today's plan.
- **Repeating events**: once, daily, weekly or monthly, with per-day completion.
  Delete only one day, that day and the following ones, or the whole series.
- **Habits linked to events**: completing an event ticks its linked habits for
  that day.
- **Categories**: workout, nutrition, habit, recovery, deep focus, general.
- **Android reminders**: the Android app schedules notifications for upcoming
  planner events.
- **Today**: a plan widget with progress and quick completion.

## v1.2.2 — Android 13–15 compatibility
- Dark status and navigation bars with light icons; the WebView no longer draws
  under the status bar.
- Back handling through `OnBackPressedDispatcher` with predictive back enabled.
- Android 14 "selected photos" permission; camera intents grant URI access
  explicitly; widget broadcasts target the app's own package.
