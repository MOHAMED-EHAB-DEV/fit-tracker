# FitTracker architecture

One Next.js 16 app on Vercel serves the landing page, the signed-in web app and
the Android WebView. Every API call goes through one wrapper that checks the
session against the database, validates input with zod and applies rate limits.
MongoDB (Mongoose 9) holds all data; Gemini, Cloudinary and optional Supabase and
Resend are the outside services.

```
Browser / PWA ─┐                         ┌─ MongoDB (all data)
Android WebView┼─ proxy.ts ─ pages + API ┼─ Google Gemini (AI)
  (JS bridge)  │   (Vercel, Next.js 16)  ├─ Cloudinary (photos)
GitHub ────────┘  deploys main           └─ Supabase cache, Resend email (optional)
  └─ Releases: signed APK, read by the Android updater
```

## Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16 App Router (Turbopack), React 19, TypeScript 5 |
| Styling | Tailwind CSS 4 (CSS-first, tokens in `app/globals.css`), lucide icons, visx charts |
| Data | MongoDB, Mongoose 9; zod 4 on every input |
| Auth | jose (JWT cookie), bcryptjs |
| AI | `@google/genai` (Gemini) |
| Files | Cloudinary; `fit-file-parser` and an own XML parser for FIT, TCX, GPX |
| Android | Kotlin, minSdk 24, targetSdk 34, WebView with a JavaScript bridge |
| Tooling | Bun 1.4, ESLint 9, Vitest 5 with `mongodb-memory-server-core` |

### This Next.js is not the one in older training data

Read the bundled docs in `node_modules/next/dist/docs/` before using a Next.js
API. Differences that matter here:

- `proxy.ts` replaces `middleware.ts` (sign-in redirects, `Origin` check on
  writes). It is only a pre-filter: pages and routes check the session again.
- `params` and `searchParams` are Promises.
- Error boundaries receive `retry`.
- `instrumentation.ts` logs server errors through `onRequestError`.
- Do not add `app/loading.tsx`: a root loading file moves the landing page's
  content into a hidden streamed segment and breaks `check:landing`.

## Folder map

```
app/
  (marketing)/page.tsx   public landing page at /
  (marketing)/privacy/, terms/   privacy notice and terms (components/marketing/LegalPage.tsx,
                         facts in lib/marketing/legal.ts)
  (app)/                 signed-in screens: dashboard (Today), workouts/**, nutrition/**,
                         planner, habits, body-comp, coach, settings, widgets, ui-kit (dev only)
  (auth)/                login, signup, forgot-password, reset-password
  (admin)/admin/         admin panel
  onboarding/            five-step onboarding after sign-up
  api/                   route handlers, all through lib/api/route.ts
  fit-tracker/images/    public, cached proxy for exercise images
components/              UI by area; components/ui/ holds the shared parts
hooks/, context/         client hooks (useSheetParam, ...) and providers
lib/
  api/                   route() / publicRoute(), HttpError helpers
  auth/                  session, cookies, JWT, passwords, admin checks
  validation/            zod schemas, one file per area
  db/models/             Mongoose models; db/mongoose.ts holds the connection
  workouts/              routines, sessions, records, exercises, calories (calc.ts),
                         activities, schedule, templates, migration
  training/              zones, effort, load, week rules, blocks, week builder
  tracks/                watch-file parsing, track reduction, binary packing, storage
  nutrition/             meals, photo upload and analysis, AI proposal tokens, totals
  assistant/             Coach: proposals, commit, context, Markdown rendering
  gemini/                client with fallback, model chains, prompts, schemas
  guide/                 getting-started steps, progress, links
  planner/, planner-reminders/, habits/, body-comp/, dashboard/, admin/, users/
  fitness/               units, BMR, targets, daily-log recompute, steps, streak
  security/              rate limits, secret encryption, file validation
  image-proxy/, cloudinary/, seo/, ui/, marketing/
  time.ts                time-zone helpers
services/webview-bridge.ts   web side of the Android bridge
FitTrackerAndroid/       Android app
scripts/                 dev-local, version bump, token and landing checks
tests/                   Vitest suites (gitignored, local only)
```

## API routes

Every handler is built with `route()` or `publicRoute()` from
`lib/api/route.ts`:

```ts
export const POST = route(
  { body: schema, query?: schema, auth?: "user" | "admin", rateLimit: RATE_LIMITS.writePerMinute, maxBodyBytes?: n },
  async ({ session, body, query, params }) => ok({ ... })
);
```

- Responses are `{ success: true, ...data }` or `{ success: false, error }`.
  Throw `badRequest`, `notFound`, `conflict`, `forbidden`, `unauthorized`
  (`HttpError`); anything else becomes a generic 500 and is logged.
- Bodies are size-limited and rejected when a key starts with `$` (no Mongo
  operators). zod errors become a 400 naming the field.
- Rate limits are stored in MongoDB (`lib/security/rate-limit.ts`).
- Server logic lives in `lib/<area>/`, not in the route file; routes stay thin.

## Auth and sessions

- JWT in an `httpOnly`, `SameSite=Lax`, `Secure` (production) cookie.
- `getServerSession()` (`lib/auth/session.ts`) verifies the token **and** loads
  the user on every request: banned users and tokens with an old `tokenVersion`
  are refused. Bumping `tokenVersion` (sign out everywhere else, password reset,
  ban, demotion) ends sessions at once.
- Pages use `requirePageUser()` / `requirePageSession()`; expired sessions go to
  `/login?expired=1`.
- Admin routes use `auth: "admin"`; the role is read from the database. Admins
  cannot demote, ban or delete themselves; the last admin cannot be removed.
- Password reset tokens are random, stored hashed, single use, valid 30 minutes.
  Without Resend configured an admin can create a one-time reset link.
  `APP_URL` is required in production (links are never built from request
  headers).

## Data model

Models in `lib/db/models/`. All new fields are optional, and migrations are lazy,
per user and non-destructive.

| Model | Holds |
| --- | --- |
| `User` | Account, role, `tokenVersion`, `fitnessProfile` (sex, age, weight, height, activity, goal, calorie and macro targets, `maxHr`, `ftpW`), `preferences` (step and water goals, week start, time zone, weight unit, rest timer, encrypted Gemini key), `weeklyRoutine`, `guide`, `migrations` |
| `ExerciseCatalog` | Exercise library and users' custom exercises; `activity` key for built-in cardio; archived entries stay in history |
| `Routine` | A plan: exercises with target sets; `lastPerformedAt`, `timesPerformed` rebuilt from history |
| `WorkoutSession` | One performed workout (gym or cardio), `in_progress` (at most one per user) or `completed`; `effort`, `source`, `trackId`, `load`, `distanceM`, `cardioSec` |
| `ActivityTrack` | A ride's packed route and series; kept apart from sessions, never loaded in lists |
| `PersonalRecord` | Bests per exercise, always rebuilt from history |
| `DailyLog` | Per user and local day: food totals, water, steps, habit ticks, calories burned; unique on user + day |
| `Meal` | A meal with macros, fibre, photos, AI confidence |
| `NutritionPlan` | Admin-made plans with `assignedTo` |
| `Habit` | Name, emoji, colour, description, order, archive state |
| `PlannedEvent` | Planner events with recurrence and per-day completion |
| `BodyComp` | Weight, measurements, private photos, AI body-fat analysis |
| `WorkoutTemplate` | Routine templates |
| `Workout` | Pre-2.1.0 workouts, kept; converted on first visit (`lib/workouts/migrate.ts`) |

Invariants:

- **Day totals are recomputed, never incremented.** After any change to meals,
  water, steps, habits or workouts, call `recomputeDay(userId, dateString)` /
  `recomputeDays` (`lib/fitness/daily-log.ts`).
- **Records and routine statistics are rebuilt from history** after a workout is
  finished, edited or deleted.
- **Weights are stored in kilograms**, converted only for input and display
  (`lib/fitness/units.ts`).
- **"Today" is the user's local day.** Use `lib/time.ts` (`localDateString`,
  `localDayRangeUtc`, `weekStartOf`, ...), never the server's clock. Default zone
  `Africa/Cairo`, default week start Saturday. A planner day runs 05:00 to 04:59.
- **The week plan** is `User.weeklyRoutine`: per weekday, `routineIds` (0-2) or a
  rest day. The older single `routineId` is still written as the first entry;
  readers use `routineIds` when present.
- **Deleting a user** removes all their data and photos in a transaction
  (`lib/admin/delete-user.ts`), so production needs a replica set.

## AI (Gemini)

- `lib/gemini/models.ts` chooses the model per task with fallback: `fast`
  (meal analysis, day planning), `bodyComp`, `chat`. A model that is paid-only,
  over quota or overloaded is skipped for the next; an invalid key stops at once.
  Users cannot pick a model.
- Users may save their own Gemini key (Settings → AI features); it is encrypted
  with AES-256-GCM (`lib/security/secrets.ts`, key from `DATA_ENCRYPTION_KEY`, else
  `JWT_SECRET`) and never sent back. Otherwise the shared `GEMINI_API_KEY` is used.
- `AI_POWER_MODE` (`full`, `balanced`, `low`) sets output size.
- **Nothing the AI produces is saved without the user.** Meal estimates carry a
  signed proposal token (`lib/nutrition/proposal-token.ts`, 6-hour TTL) and wait
  in a Suggested card. The Coach's log proposals (meal, water, steps, weight,
  cardio; `lib/assistant/proposals.ts`) are normalised (missing values dropped,
  large values capped) and committed only on confirm (`/api/assistant/commit`).
- AI output is validated before use; the Coach's Markdown is rendered as text.
- The Coach's chat is not stored on the server; it stays on the device.
- Routes and coordinates are never sent to Gemini; the Coach gets totals.
- AI cannot run on `dev-local` (placeholder keys): test AI code with recorded
  outputs.

## Photos and files

- Meal photos and progress photos go to Cloudinary. Progress photos are private
  assets served through 15-minute signed URLs. Neither passes through the public
  image proxy.
- `/fit-tracker/images/[...src]` proxies allow-listed public exercise images, with
  an optional Supabase Storage cache, no redirects, size and type checks, and a
  rate limit.
- Uploads are checked by content, not extension (`lib/security/file-validator.ts`).

## Getting-started guide

- Steps are defined once in `lib/guide/steps.ts` (id, group, kind, title, how-to
  lines, button, link). Kinds: **data** (done when the stored data exists),
  **visit** (done when the screen is opened), **signal** (marked by the server,
  e.g. `coach` after the first successful chat reply, `coach-week` when a week is
  applied).
- `lib/guide/progress.ts` evaluates one user lazily: runs the detectors of open
  data steps, stores what became done in `User.guide.steps`, and returns
  `{ steps, done, total, next, hidden, complete }`.
- Done is sticky; skipped counts as done; on first evaluation an account at least
  14 days old gets visit steps credited.
- `GET /api/guide`; `PATCH /api/guide` with exactly one of `{ visit }`,
  `{ skip }`, `{ unskip }`, `{ hidden }`.
- UI: `components/guide/` (card on Today, list sheet, step sheet), "Guide" in the
  profile menu, a row in Settings. Step links open sheets with `?sheet=<name>`
  (`lib/guide/links.ts`). Today renders without the card if evaluation fails.
- Adding a feature usually means adding a step here, with its detector and tests.

## Cardio and tracks

See [CARDIO.md](CARDIO.md).

## Android app

- `MainActivity` hosts the WebView at `AppConfig.startUrl` (`/dashboard`).
- `JSBridge.kt` ↔ `services/webview-bridge.ts`: steps, widgets data, reminders,
  photo capture, file saving, update check, GPS recording. The bridge answers
  only pages from the app's own origin. Keep both sides in sync, and show a
  feature on the web only when the installed app exposes its bridge function
  (the web deploys before any new APK).
- Steps: sensor service plus WorkManager sync to `/api/steps/sync`.
- Widgets: `FitTrackerFitnessWidget`, `FitTrackerQuickWidget`,
  `FitTrackerStepWidget`.
- Reminders: scheduled from `/api/planner/upcoming`.
- GPS: `RideRecordingService` (foreground, type `location`), fix filter,
  auto-pause, elevation smoothing, on-disk log.
- Updates: `AppUpdateManager` downloads the latest GitHub release and verifies the
  APK against the installed app's signing key before installing.
- Back first asks the page to close an open dialog (`window.__ftHandleBack`).

## Security headers

`next.config.ts`: CSP with `frame-ancestors 'none'`, `frame-src 'self'`,
`object-src 'none'`; `X-Frame-Options: DENY`; `nosniff`; HSTS; Referrer-Policy;
Permissions-Policy.

## SEO

Only `/` is indexed; everything else is `noindex`. `app/robots.ts` and
`app/sitemap.ts` list only `/`. `/privacy` and `/terms` are `noindex, follow`
and open to everyone (`PUBLIC_PAGES` in `proxy.ts`). Their statements must
match the code: when a change alters what is collected, sent to a service or
kept, update `app/(marketing)/privacy/page.tsx` in the same change and bump
`LEGAL_LAST_UPDATED` (`lib/marketing/legal.ts`). JSON-LD (`lib/seo/jsonld.ts`) is built from the
visible FAQ and feature titles in `components/marketing/content.tsx`. When the
landing copy changes, bump `LANDING_LAST_MODIFIED` in `lib/seo/site.ts`.
